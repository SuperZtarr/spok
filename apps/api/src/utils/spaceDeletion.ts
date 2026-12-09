/*
 * Suppression d'un espace (avec ou sans ses sous-espaces) et d'une communauté — source unique pour
 * DELETE /spaces/:id, /admin/spaces/:id, /communities/:id, /admin/communities/:id.
 *
 * - Les contrôles de droits restent dans les routes ; ici, uniquement l'écriture.
 * - À appeler DANS une transaction (runDeletion) : tout ou rien. Avant 2026-10-13, chaque route
 *   enchaînait les écritures sans transaction → une erreur en cours laissait items supprimés et
 *   sous-espaces restants (incident prod : audit écrit après la suppression de l'espace, FK).
 * - Ordre imposé : l'audit d'un espace est écrit AVANT sa suppression (audit_logs.spaceId est une FK,
 *   passée à null par SetNull à la suppression).
 * - Audits des items en un seul createMany (une transaction longue risque le délai d'expiration).
 * - Sans cascade, les sous-espaces directs remontent d'un niveau : rattachés au parent de l'espace
 *   supprimé (racine s'il n'en a pas), communauté inchangée (décision Thomas 2026-10-16).
 * - Éléments supprimés (2026-11-26) : leurs contenus et données sécurisées sont sauvegardés dans l'audit (restauration
 *   complète, comme la suppression d'un élément seul) ; leurs fichiers sont relevés dans ctx.released et la route les
 *   confie à la corbeille du stockage APRÈS la transaction (releaseDeletedFiles, utils/storageTrash.ts).
 * - Liens sauvegardés aussi (bug cmxax2ua500ngdrrwpyde9o2u, 2026-12-09) : chaque relation a sa propre entrée DELETE
 *   dans le lot ; tags, réf. externes, contributions, Question, blocs d'Article et canevas dans before.links de
 *   l'élément ; membres et tags propres dans before de l'espace (utils/itemLinksBackup.ts). Recréés par
 *   « Restaurer le batch » (routes/admin/auditLogs.ts).
 */
import type { PrismaClient, Prisma } from '@spok/database';
import { createAuditLog, createAuditLogs, serializeItemForAudit, serializeRelationForAudit, serializeSpaceForAudit, serializeCommunityForAudit } from './audit.js';
import { snapshotItemLinks, snapshotSpaceExtras } from './itemLinksBackup.js';
import { snapshotItemContents } from './itemContentCopy.js';
import { snapshotItemSecrets } from './itemSecrets.js';
import { itemFileUrls, trashUnusedFiles, type ReleasedFiles } from './storageTrash.js';

type Db = PrismaClient | Prisma.TransactionClient;

interface DeletionContext {
  userId: string;
  batchId: string;
  /** Rempli pendant la suppression : fichiers des éléments supprimés, à confier à la corbeille du stockage APRÈS la
   *  transaction (releaseDeletedFiles) — le stockage n'est pas transactionnel. */
  released?: ReleasedFiles[];
}

/** Après la transaction : fichiers des éléments supprimés à la corbeille du stockage (ne lève jamais). */
export async function releaseDeletedFiles(prisma: PrismaClient, ctx: DeletionContext, log?: { warn?: (o: unknown, msg: string) => void }) {
  if (ctx.released?.length) await trashUnusedFiles(prisma, ctx.released, log);
}

/** Délai des transactions de suppression (défaut Prisma : 5 s, trop court pour un gros espace). */
export const DELETION_TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

/** Exécute une suppression en transaction interactive (tout ou rien). */
export function runDeletion<T>(prisma: PrismaClient, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(fn, DELETION_TX_OPTIONS);
}

/** Ids de tous les sous-espaces (profondeur quelconque), parents avant enfants. */
export async function collectDescendantSpaceIds(db: Db, rootId: string): Promise<string[]> {
  const ids: string[] = [];
  let frontier = [rootId];
  while (frontier.length > 0) {
    const children = await db.space.findMany({ where: { parentId: { in: frontier } }, select: { id: true } });
    frontier = children.map((c) => c.id).filter((id) => id !== rootId && !ids.includes(id));
    ids.push(...frontier);
  }
  return ids;
}

/** Supprime les items des espaces donnés (contributions, relations, items) et les audite. */
async function deleteItemsOfSpaces(db: Db, spaceIds: string[], ctx: DeletionContext): Promise<void> {
  const items = await db.item.findMany({ where: { spaceId: { in: spaceIds } } });
  if (items.length === 0) return;
  const itemIds = items.map((i) => i.id);
  // Contenus, données sécurisées et liens (tags, réf. externes, contributions, Question, blocs, canevas) sauvegardés
  // dans l'audit AVANT toute suppression : un élément restauré après la suppression de son espace revient complet
  // (2026-11-26 ; liens : bug cmxax2ua500ngdrrwpyde9o2u, 2026-12-09)
  const relations = await db.itemRelation.findMany({ where: { OR: [{ fromItemId: { in: itemIds } }, { toItemId: { in: itemIds } }] } });
  const [contents, secrets, links] = await Promise.all([
    snapshotItemContents(db, itemIds), snapshotItemSecrets(db, itemIds), snapshotItemLinks(db, items as unknown as Record<string, unknown>[]),
  ]);
  await db.contribution.deleteMany({ where: { itemId: { in: itemIds } } });
  await db.itemRelation.deleteMany({ where: { OR: [{ fromItemId: { in: itemIds } }, { toItemId: { in: itemIds } }] } });
  const spaceOfItem = new Map(items.map((i) => [i.id, i.spaceId]));
  await createAuditLogs(db, relations.map((rel) => ({
    action: 'DELETE' as const,
    entity: 'ItemRelation' as const,
    entityId: rel.id,
    userId: ctx.userId,
    spaceId: spaceOfItem.get(rel.fromItemId) ?? spaceOfItem.get(rel.toItemId) ?? null,
    batchId: ctx.batchId,
    changes: { before: serializeRelationForAudit(rel as unknown as Record<string, unknown>) },
  })));
  await createAuditLogs(db, items.map((item) => ({
    action: 'DELETE' as const,
    entity: 'Item' as const,
    entityId: item.id,
    userId: ctx.userId,
    spaceId: item.spaceId,
    batchId: ctx.batchId,
    changes: {
      before: {
        ...serializeItemForAudit(item as unknown as Record<string, unknown>),
        contents: contents.get(item.id) ?? [],
        secrets: secrets.get(item.id) ?? [],
        links: links.get(item.id),
      },
    },
  })));
  await db.item.deleteMany({ where: { spaceId: { in: spaceIds } } });
  ctx.released?.push(...items.map((item) => ({
    urls: itemFileUrls([item], (contents.get(item.id) ?? []) as { url?: string | null; previewUrl?: string | null }[]),
    reason: 'SPACE_DELETED' as const, itemId: item.id, itemTitle: item.title, spaceId: item.spaceId,
  })));
}

/** Membres, audit puis suppression d'un espace (ses items doivent déjà être supprimés). */
async function deleteSpaceRow(db: Db, space: { id: string } & Record<string, unknown>, ctx: DeletionContext): Promise<void> {
  // Membres et tags propres de l'espace sauvegardés avant la cascade (bug cmxax2ua500ngdrrwpyde9o2u)
  const extras = await snapshotSpaceExtras(db, space.id);
  await db.spaceMembership.deleteMany({ where: { spaceId: space.id } });
  await createAuditLog(db, {
    action: 'DELETE',
    entity: 'Space',
    entityId: space.id,
    userId: ctx.userId,
    spaceId: space.id,
    batchId: ctx.batchId,
    changes: { before: { ...serializeSpaceForAudit(space), ...extras } },
  });
  await db.space.delete({ where: { id: space.id } });
}

/**
 * Supprime un espace. deleteChildren = true : tous les sous-espaces et leurs items ;
 * false : les enfants directs sont rattachés au parent de l'espace (racine sinon), seuls les items
 * de l'espace partent. `space` doit porter son parentId (ligne complète). Renvoie les ids supprimés.
 */
export async function deleteSpaceTree(
  db: Db,
  space: { id: string; parentId?: string | null } & Record<string, unknown>,
  deleteChildren: boolean,
  ctx: DeletionContext,
): Promise<string[]> {
  const descendantIds = deleteChildren ? await collectDescendantSpaceIds(db, space.id) : [];

  if (deleteChildren) {
    await deleteItemsOfSpaces(db, [...descendantIds, space.id], ctx);
    // Feuilles d'abord (ordre inverse du parcours parents → enfants)
    for (const descendantId of [...descendantIds].reverse()) {
      const descendant = await db.space.findUnique({ where: { id: descendantId } });
      if (descendant) await deleteSpaceRow(db, descendant as unknown as { id: string } & Record<string, unknown>, ctx);
    }
  } else {
    await db.space.updateMany({ where: { parentId: space.id }, data: { parentId: space.parentId ?? null } });
    await deleteItemsOfSpaces(db, [space.id], ctx);
  }

  await deleteSpaceRow(db, space, ctx);
  return [...descendantIds, space.id];
}

/**
 * Supprime une communauté. deleteChildren = true : tous ses espaces (et sous-espaces) ;
 * false : ses espaces sont détachés (communityId null).
 */
export async function deleteCommunityTree(
  db: Db,
  community: { id: string } & Record<string, unknown>,
  deleteChildren: boolean,
  ctx: DeletionContext,
): Promise<void> {
  if (deleteChildren) {
    const spaces = await db.space.findMany({ where: { communityId: community.id } });
    const deleted = new Set<string>();
    // Un sous-espace de la communauté est supprimé avec son parent : on le saute ensuite
    for (const space of spaces) {
      if (deleted.has(space.id)) continue;
      const ids = await deleteSpaceTree(db, space as unknown as { id: string } & Record<string, unknown>, true, ctx);
      ids.forEach((id) => deleted.add(id));
    }
  } else {
    await db.space.updateMany({ where: { communityId: community.id }, data: { communityId: null } });
  }

  await db.communityMembership.deleteMany({ where: { communityId: community.id } });
  await createAuditLog(db, {
    action: 'DELETE',
    entity: 'Community',
    entityId: community.id,
    userId: ctx.userId,
    spaceId: null,
    batchId: ctx.batchId,
    changes: { before: serializeCommunityForAudit(community) },
  });
  await db.community.delete({ where: { id: community.id } });
}
