/*
 * Copie d'un élément projeté en séance vers l'espace de séance, verrouillée (lockedAt), avec trace d'origine
 * (sourceItemId/sourceSpaceId), tags rendus visibles dans l'espace de séance (mapTagsToSpace, utils/tagScope.ts).
 * Une copie ne partage jamais un fichier de la source (utils/itemContentCopy.ts, images de la description dupliquées).
 * Composant par composant (refonte 2026-12-19, remplace share / extraContents / publishReserved) : la copie naît avec
 * le titre seul, puis reçoit ou perd des composants — DESCRIPTION_PART (description et contenu riche) ou l'id d'un
 * contenu de la source. « diffused » (LiveSessionAgendaItem.diffusedParts) = { composant : id du contenu dans la copie }.
 * - projectToSession : copie de la ligne (copyItemId), complétée des composants choisis par `choose`. Source modifiée
 *   depuis : nouvelle copie, l'ancienne reste dans l'espace de séance telle qu'elle a été montrée.
 *   latestFirst : composants ajoutés au-dessus de ceux déjà montrés (diffusion à la main).
 * - withdrawParts : retire des composants de la copie ; leurs fichiers partent à la corbeille du stockage.
 * - readSessionItem : élément de l'espace de séance et ses sous-éléments présentés.
 * Les sous-éléments ne sont jamais copiés avec leur parent : chacun est une ligne de la préparation ; sa copie se range
 * sous celle de son parent d'origine si celui-ci a déjà été présenté. L'appelant a vérifié l'accès à la source et le rôle.
 * cloneSessionCopies : recopie les copies verrouillées d'une séance vers sa « suite ».
 * Les éléments renvoyés portent leurs contenus (LIVE_ITEM_INCLUDE) : la fenêtre en direct les affiche.
 * Question (2026-11-08) : la copie reprend options, réglage et issue (pas les votes : ceux de la séance partent de
 * zéro) ; une question Reportée qui est présentée de nouveau repart « Ouverte ». La suite recopie aussi les votes.
 */
import { Prisma } from '@spok/database';
import { DESCRIPTION_PART, QUESTION_STATUS, sourceParts } from '@spok/shared';
import { isR2Configured, isR2Url, copyR2Object } from './r2.js';
import { copyQuestionData } from './question.js';
import { copyItemContents } from './itemContentCopy.js';
import { itemFileUrls, trashUnusedFiles } from './storageTrash.js';
import { mapTagsToSpace, type TagToMap } from './tagScope.js';

export class SessionCopyError extends Error {
  constructor(public code: 'NOT_FOUND', message: string) { super(message); }
}

/** Composants diffusés d'une ligne : { composant : id du contenu dans la copie }. */
export type DiffusedParts = Record<string, string>;

interface ProjectParams {
  sourceItemId: string; sourceSpaceId: string; sessionSpaceId: string; userId: string;
  /** Copie actuelle de la ligne et ce qu'elle montre déjà */
  copyItemId?: string | null; diffused?: DiffusedParts;
  /** Composants que la copie doit montrer, parmi ceux de la source */
  choose: (parts: string[]) => string[];
  latestFirst?: boolean;
}

const IMG_SRC = /<img[^>]+src="([^"]+)"/g;
/**
 * Élément de séance renvoyé au client (copie affichée, sous-éléments révélés — état et événements du flux) : tags ET
 * contenus (images, fichiers, liens, schémas, coordonnées), sans le xml des schémas — même forme que les listes
 * d'items (routes/items.ts). Sans les contenus, la fenêtre en direct ne pouvait rien en montrer (2026-12-04).
 */
export const LIVE_ITEM_INCLUDE = {
  tags: { include: { tag: true } },
  contents: {
    select: {
      id: true, itemId: true, kind: true, url: true, name: true, mimeType: true, size: true, previewUrl: true, excerpt: true,
      value: true, position: true, createdById: true, createdAt: true, updatedAt: true,
    },
    orderBy: [{ kind: 'asc' as const }, { position: 'asc' as const }, { createdAt: 'asc' as const }],
  },
} as const;
const TAGS_INCLUDE = LIVE_ITEM_INCLUDE;

async function copyImages(item: { description: string | null }, newItemId: string) {
  if (!isR2Configured()) return { description: item.description };
  let description = item.description;
  if (description) {
    const sources = [...description.matchAll(IMG_SRC)].map((m) => m[1]).filter((s) => isR2Url(s));
    for (const src of new Set(sources)) {
      description = description.split(src).join(await copyR2Object(src, newItemId));
    }
  }
  return { description };
}

// Tags de la copie : rendus visibles dans l'espace de séance (utils/tagScope.ts — plus de tag d'espace)
async function sessionTagIds(prisma: any, sessionSpaceId: string, tags: Array<{ tag: TagToMap }>) {
  return mapTagsToSpace(prisma, tags.map((t) => t.tag), sessionSpaceId);
}

/** Copie verrouillée avec le titre seul (tags et données de question compris), sans description ni contenu. */
async function createLockedCopy(prisma: any, src: any, p: ProjectParams, parentId: string | null): Promise<string> {
  const reopened = src.type === 'QUESTION' && src.status === QUESTION_STATUS.POSTPONED;
  const created = await prisma.item.create({
    data: {
      type: src.type, title: src.title, description: null,
      status: reopened ? QUESTION_STATUS.OPEN : src.status, priority: src.priority, position: src.position,
      dueDate: src.dueDate, startDate: src.startDate, endDate: src.endDate,
      spaceId: p.sessionSpaceId, createdById: p.userId, parentId,
      lockedAt: new Date(), sourceItemId: src.id, sourceSpaceId: src.spaceId ?? p.sourceSpaceId,
    },
  });
  if (src.type === 'QUESTION') await copyQuestionData(prisma, src.id, created.id, { withVotes: false, keepOutcome: !reopened });
  const tagIds = await sessionTagIds(prisma, p.sessionSpaceId, src.tags ?? []);
  if (tagIds.length > 0) await prisma.itemTag.createMany({ data: tagIds.map((tagId) => ({ itemId: created.id, tagId })) });
  return created.id;
}

const flattenTags = (item: any) => ({ ...item, tags: (item.tags ?? []).map((t: any) => t.tag ?? t) });

/** Élément de l'espace de séance avec ses contenus, et ses sous-éléments présentés ; null s'il n'y est plus. */
export async function readSessionItem(prisma: any, itemId: string, sessionSpaceId: string) {
  const item = await prisma.item.findFirst({ where: { id: itemId, spaceId: sessionSpaceId }, include: TAGS_INCLUDE });
  if (!item) return null;
  const children = await prisma.item.findMany({ where: { parentId: item.id, spaceId: sessionSpaceId }, include: TAGS_INCLUDE, orderBy: { position: 'asc' } });
  return { item: flattenTags(item), children: children.map(flattenTags) };
}

/** Ajoute des composants de la source à la copie ; renvoie ce qui a été ajouté. */
async function addParts(prisma: any, source: any, copyId: string, parts: string[], userId: string, startPosition?: number): Promise<DiffusedParts> {
  const added: DiffusedParts = {};
  const contentIds = parts.filter((p) => p !== DESCRIPTION_PART);
  if (contentIds.length) {
    await copyItemContents(prisma, source.id, copyId, {
      userId, copyFiles: true, onlyIds: contentIds, copied: added,
      ...(startPosition !== undefined && { startPosition: startPosition - contentIds.length }),
    });
  }
  if (parts.includes(DESCRIPTION_PART)) {
    const { description } = await copyImages({ description: source.description }, copyId);
    await prisma.item.update({ where: { id: copyId }, data: { description, ...(source.content != null && { content: source.content }) } });
    added[DESCRIPTION_PART] = DESCRIPTION_PART;
  }
  return added;
}

/** Projette une ligne : sa copie (créée au besoin), complétée des composants choisis. */
export async function projectToSession(prisma: any, p: ProjectParams) {
  const source = await prisma.item.findFirst({ where: { id: p.sourceItemId, spaceId: p.sourceSpaceId }, include: TAGS_INCLUDE });
  if (!source) throw new SessionCopyError('NOT_FOUND', 'Élément source introuvable');
  const wanted = p.choose(sourceParts(source));

  const copy = p.copyItemId
    ? await prisma.item.findFirst({ where: { id: p.copyItemId, spaceId: p.sessionSpaceId }, include: TAGS_INCLUDE })
    : null;
  let copyId: string;
  let kept: DiffusedParts = {};
  let startPosition: number | undefined;
  if (copy?.lockedAt && source.updatedAt <= copy.lockedAt) {
    copyId = copy.id;
    const contents: Array<{ id: string; position?: number }> = copy.contents ?? [];
    // Un composant effacé de la copie (mode admin) n'est plus diffusé : il sera recopié s'il est demandé
    kept = Object.fromEntries(Object.entries(p.diffused ?? {}).filter(([part, id]) =>
      part === DESCRIPTION_PART ? !!copy.description : contents.some((c) => c.id === id)));
    if (p.latestFirst && contents.length) startPosition = Math.min(...contents.map((c) => c.position ?? 0));
  } else {
    const parentCopy = source.parentId
      ? await prisma.item.findFirst({ where: { spaceId: p.sessionSpaceId, sourceItemId: source.parentId }, orderBy: { lockedAt: 'desc' }, select: { id: true } })
      : null;
    copyId = await createLockedCopy(prisma, source, p, parentCopy?.id ?? null);
  }
  const added = await addParts(prisma, source, copyId, wanted.filter((part) => !kept[part]), p.userId, startPosition);
  const displayed = await readSessionItem(prisma, copyId, p.sessionSpaceId);
  if (!displayed) throw new SessionCopyError('NOT_FOUND', 'Copie de séance introuvable');
  return { ...displayed, diffused: { ...kept, ...added } as DiffusedParts };
}

/** Retire des composants de la copie (et leurs fichiers) ; renvoie ce qui reste diffusé. */
export async function withdrawParts(prisma: any, p: { copyItemId: string; sessionSpaceId: string; diffused: DiffusedParts; parts: string[] }): Promise<DiffusedParts> {
  const gone = p.parts.filter((part) => p.diffused[part]);
  const rest = Object.fromEntries(Object.entries(p.diffused).filter(([part]) => !gone.includes(part)));
  const copy = await prisma.item.findFirst({ where: { id: p.copyItemId, spaceId: p.sessionSpaceId }, include: TAGS_INCLUDE });
  if (!copy || gone.length === 0) return rest;
  const contentIds = gone.filter((part) => part !== DESCRIPTION_PART).map((part) => p.diffused[part]);
  const removed = (copy.contents ?? []).filter((c: any) => contentIds.includes(c.id));
  if (contentIds.length) await prisma.itemContent.deleteMany({ where: { itemId: copy.id, id: { in: contentIds } } });
  const withDescription = gone.includes(DESCRIPTION_PART);
  if (withDescription) await prisma.item.update({ where: { id: copy.id }, data: { description: null, content: Prisma.DbNull } });
  await trashUnusedFiles(prisma, [{
    urls: itemFileUrls(withDescription ? [{ description: copy.description }] : [], removed),
    reason: 'CONTENT_REMOVED', itemId: copy.id, itemTitle: copy.title, spaceId: p.sessionSpaceId,
  }]);
  return rest;
}

interface CloneParams { fromSpaceId: string; toSpaceId: string }

/**
 * Séance « suite » : recopie dans le nouvel espace toutes les copies verrouillées de la séance précédente
 * (date de présentation lockedAt, origine et auteur conservés ; images et tags dupliqués). La hiérarchie est
 * conservée entre copies ; une copie rangée sous un item d'organisation (non verrouillé, non repris) passe à la
 * racine. Les items d'organisation et les commentaires restent dans l'ancienne séance. Retourne le nombre recopié.
 */
export async function cloneSessionCopies(prisma: any, params: CloneParams): Promise<number> {
  const copies = await prisma.item.findMany({
    where: { spaceId: params.fromSpaceId, lockedAt: { not: null } },
    include: TAGS_INCLUDE,
    orderBy: { position: 'asc' },
  });
  const ids = new Set(copies.map((c: any) => c.id));
  const oldToNew = new Map<string, string>();
  let pending = [...copies];
  while (pending.length > 0) {
    // Parents d'abord : une copie est prête si son parent n'est pas une copie, ou est déjà recopié
    const ready = pending.filter((c: any) => !c.parentId || !ids.has(c.parentId) || oldToNew.has(c.parentId));
    if (ready.length === 0) break; // cycle impossible en pratique : garde-fou
    for (const c of ready) {
      const created = await prisma.item.create({
        data: {
          type: c.type, title: c.title, description: c.description, content: c.content ?? undefined,
          status: c.status, priority: c.priority, position: c.position,
          dueDate: c.dueDate, startDate: c.startDate, endDate: c.endDate,
          spaceId: params.toSpaceId, createdById: c.createdById,
          parentId: c.parentId ? oldToNew.get(c.parentId) ?? null : null,
          lockedAt: c.lockedAt, sourceItemId: c.sourceItemId, sourceSpaceId: c.sourceSpaceId,
        },
      });
      oldToNew.set(c.id, created.id);
      if (c.type === 'QUESTION') await copyQuestionData(prisma, c.id, created.id, { withVotes: true, keepOutcome: true });
      await copyItemContents(prisma, c.id, created.id, { userId: c.createdById, copyFiles: true });
      const images = await copyImages(c, created.id);
      const tagIds = await sessionTagIds(prisma, params.toSpaceId, c.tags ?? []);
      if (tagIds.length > 0) await prisma.itemTag.createMany({ data: tagIds.map((tagId) => ({ itemId: created.id, tagId })) });
      if (images.description !== c.description) {
        await prisma.item.update({ where: { id: created.id }, data: images });
      }
    }
    pending = pending.filter((c: any) => !oldToNew.has(c.id));
  }
  return oldToNew.size;
}
