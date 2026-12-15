/*
 * Création des entrées AuditLog + sérialiseurs par entité (item, espace, communauté, relation).
 * Écriture issue du MCP distant : changes.source = { via: 'mcp', tokenId, tokenName } (cf. utils/requestContext.ts).
 * Accepte le client Prisma ou un client de transaction ($transaction interactive).
 * createAuditLogs : écriture groupée (createMany) — à préférer en boucle sur N items dans une transaction.
 * L'audit sert aussi de sauvegarde : serialize*ForAudit doit capturer tout ce que *RestoreData recrée.
 * Restauration : restoredItemSpaceId (espace d'un élément quand l'entrée a perdu spaceId, FK SetNull) et
 * orderBatchForRestore (parents avant enfants dans un lot) — 2026-12-05.
 * Modification d'un élément (UPDATE Item avec before et after) : seuls les champs changés sont gardés
 * (compactItemUpdate, décision Thomas 2026-12-15 — une description de 225 Ko recopiée à chaque changement de statut
 * a pesé 96 Mo en prod). Le titre reste dans after seul, pour l'affichage ; la restauration ne relit que before,
 * donc ne touche que les champs réellement changés. CREATE / DELETE gardent la fiche entière (recréation).
 */
import type { PrismaClient, Prisma } from '@spok/database';
import type { AuditAction, AuditEntity } from '@spok/shared';
import { getRequestContext } from './requestContext.js';

type AuditDb = PrismaClient | Prisma.TransactionClient;

export interface AuditLogData {
  action: AuditAction;
  entity: AuditEntity;
  entityId: string;
  userId: string;
  spaceId: string | null;
  batchId?: string;
  changes: {
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
  };
}

/** Champs jamais gardés dans une modification compactée : changent à chaque écriture, sans valeur de restauration */
const COMPACT_IGNORED = new Set(['updatedAt']);

const sameAuditValue = (a: unknown, b: unknown) =>
  JSON.stringify(a instanceof Date ? a.toISOString() : a ?? null) === JSON.stringify(b instanceof Date ? b.toISOString() : b ?? null);

/**
 * Modification d'un élément réduite aux champs changés : before et after ne portent que ce qui diffère
 * (champ présent d'un seul côté = changé), after garde en plus le titre pour l'affichage. Pur, testé ;
 * réutilisé par le script d'allègement de l'historique existant.
 */
export function compactItemUpdate(changes: { before: Record<string, unknown>; after: Record<string, unknown> }) {
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(changes.before), ...Object.keys(changes.after)])) {
    if (COMPACT_IGNORED.has(key) || sameAuditValue(changes.before[key], changes.after[key])) continue;
    if (key in changes.before) before[key] = changes.before[key];
    if (key in changes.after) after[key] = changes.after[key];
  }
  if (!('title' in after) && 'title' in changes.after) after.title = changes.after.title;
  return { before, after };
}

function toAuditRow(data: AuditLogData) {
  const ctx = getRequestContext();
  const { before, after } = data.changes;
  const changes = data.action === 'UPDATE' && data.entity === 'Item' && before && after
    ? { ...data.changes, ...compactItemUpdate({ before, after }) }
    : data.changes;
  return {
    action: data.action,
    entity: data.entity,
    entityId: data.entityId,
    spaceId: data.spaceId,
    batchId: data.batchId || null,
    userId: data.userId,
    changes: (ctx ? { ...changes, source: { via: ctx.via, tokenId: ctx.tokenId, tokenName: ctx.tokenName } } : changes) as any,
  };
}

export async function createAuditLog(
  prisma: AuditDb,
  data: AuditLogData
): Promise<void> {
  await prisma.auditLog.create({ data: toAuditRow(data) });
}

export async function createAuditLogs(
  prisma: AuditDb,
  data: AuditLogData[]
): Promise<void> {
  if (data.length === 0) return;
  await prisma.auditLog.createMany({ data: data.map(toAuditRow) });
}

/**
 * Serialize an item for audit logging
 * Extracts the relevant fields to store in changes
 */
export function serializeItemForAudit(item: Record<string, unknown>): Record<string, unknown> {
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    description: item.description,
    content: item.content,
    status: item.status,
    priority: item.priority,
    position: item.position,
    dueDate: item.dueDate,
    startDate: item.startDate,
    endDate: item.endDate,
    parentId: item.parentId,
    manualHorizon: item.manualHorizon,
    horizonSetAt: item.horizonSetAt,
    spaceId: item.spaceId,
    createdById: item.createdById,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

/**
 * Serialize a relation for audit logging
 */
export function serializeRelationForAudit(relation: Record<string, unknown>): Record<string, unknown> {
  return {
    id: relation.id,
    fromItemId: relation.fromItemId,
    toItemId: relation.toItemId,
    type: relation.type,
    label: relation.label ?? null,
  };
}

/**
 * Serialize a space for audit logging.
 * Tout champ nécessaire à la recréation (restauration depuis l'audit) doit figurer ici ET dans
 * spaceRestoreData — sinon il est perdu à la restauration.
 */
export function serializeSpaceForAudit(space: Record<string, unknown>): Record<string, unknown> {
  return {
    id: space.id,
    name: space.name,
    description: space.description,
    type: space.type,
    communityId: space.communityId,
    parentId: space.parentId,
    visibility: space.visibility,
    defaultRole: space.defaultRole,
    defaultView: space.defaultView,
    position: space.position,
    avatarUrl: space.avatarUrl,
    coverUrl: space.coverUrl,
    coverPosition: space.coverPosition,
    coverPositionX: space.coverPositionX,
    coverZoom: space.coverZoom,
    createdAt: space.createdAt,
    updatedAt: space.updatedAt,
  };
}

/**
 * Serialize a community for audit logging.
 * Même règle que serializeSpaceForAudit : tenir communityRestoreData aligné.
 */
export function serializeCommunityForAudit(community: Record<string, unknown>): Record<string, unknown> {
  return {
    id: community.id,
    name: community.name,
    description: community.description,
    visibility: community.visibility,
    pendingVisibility: community.pendingVisibility,
    context: community.context,
    referentiels: community.referentiels,
    avatarUrl: community.avatarUrl,
    coverUrl: community.coverUrl,
    coverPosition: community.coverPosition,
    coverPositionX: community.coverPositionX,
    coverZoom: community.coverZoom,
    createdAt: community.createdAt,
    updatedAt: community.updatedAt,
  };
}

/** Valeur présente dans un état d'audit (absente des anciennes entrées → laisser le défaut du schéma). */
function present<T>(before: Record<string, unknown>, key: string): T | undefined {
  const value = before[key];
  return value === undefined || value === null ? undefined : (value as T);
}

/**
 * Visibilité d'une communauté à recréer. Les entrées d'audit antérieures au 2026-10-16 ne portent que
 * l'ancien booléen isPublic : true → OPEN, sinon PRIVATE.
 */
export function restoredCommunityVisibility(before: Record<string, unknown>): 'OPEN' | 'READONLY' | 'PRIVATE' {
  const visibility = before.visibility;
  if (visibility === 'OPEN' || visibility === 'READONLY' || visibility === 'PRIVATE') return visibility;
  return before.isPublic === true ? 'OPEN' : 'PRIVATE';
}

/**
 * Données de recréation d'une communauté depuis son état « before » d'audit — source unique des
 * restaurations unitaire et par lot (routes/admin/auditLogs.ts).
 */
export function communityRestoreData(before: Record<string, unknown>) {
  return {
    id: before.id as string,
    name: before.name as string,
    description: (before.description as string | null) ?? null,
    visibility: restoredCommunityVisibility(before),
    pendingVisibility: present<string>(before, 'pendingVisibility'),
    context: present<string>(before, 'context'),
    referentiels: present<object>(before, 'referentiels'),
    avatarUrl: (before.avatarUrl as string | null) ?? null,
    coverUrl: (before.coverUrl as string | null) ?? null,
    coverPosition: present<number>(before, 'coverPosition'),
    coverPositionX: present<number>(before, 'coverPositionX'),
    coverZoom: present<number>(before, 'coverZoom'),
  };
}

/**
 * Données de recréation d'un espace depuis son état « before » d'audit. communityId et parentId sont
 * fournis par l'appelant (déjà vérifiés : null si la cible n'existe plus).
 */
export function spaceRestoreData(
  before: Record<string, unknown>,
  links: { communityId: string | null; parentId: string | null },
) {
  return {
    id: before.id as string,
    name: before.name as string,
    description: (before.description as string | null) ?? null,
    type: before.type as string,
    communityId: links.communityId,
    parentId: links.parentId,
    visibility: present<string>(before, 'visibility'),
    defaultRole: present<string>(before, 'defaultRole'),
    defaultView: present<string>(before, 'defaultView'),
    position: present<number>(before, 'position'),
    avatarUrl: (before.avatarUrl as string | null) ?? null,
    coverUrl: (before.coverUrl as string | null) ?? null,
    coverPosition: present<number>(before, 'coverPosition'),
    coverPositionX: present<number>(before, 'coverPositionX'),
    coverZoom: present<number>(before, 'coverZoom'),
  };
}

/**
 * Espace où recréer un élément supprimé. audit_logs.spaceId est une FK SetNull : quand l'espace a été supprimé
 * (avec ses éléments), l'entrée l'a perdu — l'espace d'origine reste dans before.spaceId (bug 2026-12-05 :
 * restauration du lot d'un espace supprimé → espace recréé, aucun élément).
 */
export function restoredItemSpaceId(logSpaceId: string | null, before: Record<string, unknown>): string | null {
  return logSpaceId ?? (before.spaceId as string | null | undefined) ?? null;
}

/**
 * Ordre de restauration d'un lot : communautés, espaces, éléments, relations ; à l'intérieur des espaces et des
 * éléments, un parent présent dans le lot passe avant ses enfants (sinon l'enfant, traité d'abord, voit son parent
 * absent et perd son parentId). Tri stable : l'ordre d'origine est gardé à profondeur égale.
 */
export function orderBatchForRestore<
  T extends { entity: string; entityId: string; changes: unknown },
>(logs: T[]): T[] {
  const entityOrder: Record<string, number> = { Community: 0, Space: 1, Item: 2, ItemRelation: 3 };
  const parentOf = new Map<string, string | null>();
  for (const log of logs) {
    const before = (log.changes as { before?: Record<string, unknown> } | null)?.before;
    parentOf.set(`${log.entity}:${log.entityId}`, (before?.parentId as string | null | undefined) ?? null);
  }
  const depth = (log: T): number => {
    let d = 0;
    const seen = new Set<string>();
    let parent = parentOf.get(`${log.entity}:${log.entityId}`) ?? null;
    while (parent && parentOf.has(`${log.entity}:${parent}`) && !seen.has(parent)) {
      seen.add(parent);
      d += 1;
      parent = parentOf.get(`${log.entity}:${parent}`) ?? null;
    }
    return d;
  };
  return logs
    .map((log, index) => ({ log, index, rank: entityOrder[log.entity] ?? 99, depth: depth(log) }))
    .sort((a, b) => a.rank - b.rank || a.depth - b.depth || a.index - b.index)
    .map((x) => x.log);
}
