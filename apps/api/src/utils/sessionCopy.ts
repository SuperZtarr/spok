/*
 * Copie d'un item affiché en séance vers l'espace de séance, verrouillée (lockedAt), avec trace d'origine
 * (sourceItemId/sourceSpaceId), tags rendus visibles dans l'espace de séance (mapTagsToSpace, utils/tagScope.ts :
 * global ou même communauté gardé, sinon tag de même nom de la communauté de séance), images R2 de la description et
 * contenus (fichiers dupliqués, utils/itemContentCopy.ts — lot 4) recopiés : une copie ne partage jamais un fichier
 * de la source. Les sous-items ne sont PAS copiés à l'affichage (« ne pas
 * spoiler ») : revealChildInSession les copie un par un sous la copie parente. Réaffichage / re-révélation :
 * si la source n'a pas changé depuis la dernière copie, on la réutilise. Un item déjà dans l'espace de séance
 * est réaffiché tel quel. Une nouvelle copie se range sous la copie de son parent d'origine s'il a déjà été
 * présenté. L'appelant a déjà vérifié que l'utilisateur a accès à l'espace source.
 * cloneSessionCopies : recopie les copies verrouillées d'une séance vers sa « suite ».
 * Les éléments renvoyés portent leurs contenus (LIVE_ITEM_INCLUDE, 2026-12-04) : la fenêtre en direct les affiche.
 * Toute nouvelle copie est relue avec LIVE_ITEM_INCLUDE, même sans tag ni image à réécrire (2026-12-05 : sinon ses
 * contenus manquaient au premier affichage).
 * Diffusion (share, 2026-12-05 — ligne de préparation) : description:false → la copie n'a ni description ni contenu
 * riche ; hiddenContentIds → ces contenus ne sont pas recopiés. Une copie partielle n'est jamais réutilisée et une
 * diffusion partielle refait toujours une copie (isFullShare / isCompleteCopy). Les sous-éléments révélés, eux,
 * sont toujours copiés en entier. extraContents (2026-12-05) : contenus choisis des notes du présentateur qui précèdent
 * la ligne, ajoutés à sa copie (jamais leur texte) — une telle copie n'est jamais réutilisée.
 * publishReserved (2026-12-06) : publie après coup, en direct, la description et/ou des contenus réservés dans la copie
 * affichée. hiddenContentIds peut valoir [ALL_CONTENTS_HIDDEN] (« Tout verrouiller ») : aucun contenu copié.
 * Question (2026-11-08) : la copie reprend options, réglage et issue (pas les votes : ceux de la séance partent de
 * zéro) ; une question Reportée qui est présentée de nouveau repart « Ouverte ». La suite recopie aussi les votes.
 */
import { QUESTION_STATUS } from '@spok/shared';
import { isR2Configured, isR2Url, copyR2Object } from './r2.js';
import { copyQuestionData } from './question.js';
import { copyItemContents } from './itemContentCopy.js';
import { mapTagsToSpace, type TagToMap } from './tagScope.js';

export class SessionCopyError extends Error {
  constructor(public code: 'NOT_FOUND', message: string) { super(message); }
}

/** Diffusion d'une ligne de préparation : description copiée ou non, contenus source non copiés ; extraContents =
 *  contenus des notes du présentateur qui la précèdent, montrés avec elle (ajoutés à la copie). */
export interface CopyShare {
  description: boolean;
  hiddenContentIds: string[];
  extraContents?: Array<{ itemId: string; contentIds: string[] }>;
}

interface CopyParams { sourceItemId: string; sourceSpaceId: string; sessionSpaceId: string; userId: string; share?: CopyShare }

const isFullShare = (share?: CopyShare) =>
  !share || (share.description && share.hiddenContentIds.length === 0 && !share.extraContents?.length);

/** Copie précédente complète (ni description ni contenu retirés) : seule une telle copie peut resservir pour une
 *  diffusion complète — une copie partielle ne doit jamais resservir, ni l'inverse. */
const isCompleteCopy = (copy: any, source: any) =>
  (copy.contents?.length ?? 0) === (source.contents?.length ?? 0) && !!copy.description === !!source.description;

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

async function createLockedCopy(prisma: any, source: any, params: CopyParams, parentId: string | null, lockedAt: Date) {
  // Description non diffusée : ni description ni contenu riche dans la copie (lisible par tous les participants)
  const src = params.share?.description === false ? { ...source, description: null, content: null } : source;
  const reopened = src.type === 'QUESTION' && src.status === QUESTION_STATUS.POSTPONED;
  const created = await prisma.item.create({
    data: {
      type: src.type, title: src.title, description: src.description, content: src.content ?? undefined,
      status: reopened ? QUESTION_STATUS.OPEN : src.status, priority: src.priority, position: src.position,
      dueDate: src.dueDate, startDate: src.startDate, endDate: src.endDate,
      spaceId: params.sessionSpaceId, createdById: params.userId, parentId,
      lockedAt, sourceItemId: src.id, sourceSpaceId: src.spaceId ?? params.sourceSpaceId,
    },
  });
  if (src.type === 'QUESTION') await copyQuestionData(prisma, src.id, created.id, { withVotes: false, keepOutcome: !reopened });
  await copyItemContents(prisma, src.id, created.id, { userId: params.userId, copyFiles: true, skipIds: params.share?.hiddenContentIds });
  // Contenus choisis des notes du présentateur qui précèdent la ligne : montrés avec elle (2026-12-05)
  for (const extra of params.share?.extraContents ?? []) {
    if (extra.contentIds.length) await copyItemContents(prisma, extra.itemId, created.id, { userId: params.userId, copyFiles: true, onlyIds: extra.contentIds });
  }
  const images = await copyImages(src, created.id);
  const tagIds = await sessionTagIds(prisma, params.sessionSpaceId, src.tags ?? []);
  if (tagIds.length > 0) await prisma.itemTag.createMany({ data: tagIds.map((tagId) => ({ itemId: created.id, tagId })) });
  // Rien à réécrire : relire la copie AVEC ses contenus (renvoyer `created` les perdait : images absentes au premier
  // affichage, visibles au second qui relit la copie — bug 2026-12-05)
  if (tagIds.length === 0 && images.description === src.description) {
    return prisma.item.findUnique({ where: { id: created.id }, include: TAGS_INCLUDE });
  }
  return prisma.item.update({ where: { id: created.id }, data: images, include: TAGS_INCLUDE });
}

const flattenTags = (item: any) => ({ ...item, tags: (item.tags ?? []).map((t: any) => t.tag ?? t) });

export async function copyItemToSession(prisma: any, params: CopyParams) {
  const source = await prisma.item.findFirst({
    where: { id: params.sourceItemId, spaceId: params.sourceSpaceId },
    include: TAGS_INCLUDE,
  });
  if (!source) throw new SessionCopyError('NOT_FOUND', 'Élément source introuvable');

  // Élément déjà dans l'espace de séance (copie) : on le réaffiche tel quel
  if (params.sourceSpaceId === params.sessionSpaceId) {
    const children = await prisma.item.findMany({ where: { parentId: source.id, spaceId: params.sessionSpaceId }, include: TAGS_INCLUDE, orderBy: { position: 'asc' } });
    return { item: flattenTags(source), children: children.map(flattenTags), reused: true };
  }

  const previous = await prisma.item.findFirst({
    where: { spaceId: params.sessionSpaceId, sourceItemId: source.id },
    orderBy: { lockedAt: 'desc' },
    include: TAGS_INCLUDE,
  });
  // Réutilisée seulement pour une diffusion complète, si elle-même est complète ; une diffusion partielle refait
  // toujours une copie (le réglage a pu changer entre deux affichages)
  if (previous?.lockedAt && source.updatedAt <= previous.lockedAt && isFullShare(params.share) && isCompleteCopy(previous, source)) {
    const children = await prisma.item.findMany({ where: { parentId: previous.id, spaceId: params.sessionSpaceId }, include: TAGS_INCLUDE, orderBy: { position: 'asc' } });
    return { item: flattenTags(previous), children: children.map(flattenTags), reused: true };
  }

  // Nouvelle copie : sans sous-items (révélés ensuite un par un). Rangée par défaut sous la copie de son
  // parent d'origine si celui-ci a déjà été présenté dans la séance (demande Thomas 2026-10-10).
  const parentCopy = source.parentId
    ? await prisma.item.findFirst({ where: { spaceId: params.sessionSpaceId, sourceItemId: source.parentId }, orderBy: { lockedAt: 'desc' }, select: { id: true } })
    : null;
  const copy = await createLockedCopy(prisma, source, params, parentCopy?.id ?? null, new Date());
  return { item: flattenTags(copy), children: [], reused: false };
}

interface PublishParams {
  copyId: string; sessionSpaceId: string; sourceItemId: string; userId: string;
  /** Description réservée à publier (avec son contenu riche) ; absent = description inchangée */
  description?: { description: string | null; content?: unknown };
  /** Contenus réservés de la source à publier */
  contentIds: string[];
}

/**
 * Diffuser en direct ce qui était réservé (demande Thomas 2026-12-06 : tout verrouiller, puis choisir en direct) :
 * la description (images R2 dupliquées, contenu riche compris) et/ou des contenus de la source sont recopiés dans la
 * copie affichée, qui reste verrouillée. Renvoie la copie et ses sous-éléments révélés, comme copyItemToSession
 * (événement display). L'appelant a vérifié le rôle, l'accès à l'espace source et que ces pièces étaient réservées.
 */
export async function publishReserved(prisma: any, p: PublishParams) {
  if (p.contentIds.length) {
    await copyItemContents(prisma, p.sourceItemId, p.copyId, { userId: p.userId, copyFiles: true, onlyIds: p.contentIds });
  }
  const data = p.description
    ? { description: (await copyImages({ description: p.description.description }, p.copyId)).description, ...(p.description.content != null && { content: p.description.content }) }
    : {};
  const item = await prisma.item.update({ where: { id: p.copyId }, data, include: TAGS_INCLUDE });
  const { sessionSpaceId, copyId } = p;
  const children = await prisma.item.findMany({ where: { parentId: copyId, spaceId: sessionSpaceId }, include: TAGS_INCLUDE, orderBy: { position: 'asc' } });
  return { item: flattenTags(item), children: children.map(flattenTags) };
}

interface RevealParams { parentCopyId: string; sourceChildId: string; sourceSpaceId: string; sessionSpaceId: string; userId: string }

/** Révèle un sous-item : copie verrouillée sous la copie parente (réutilisée si l'enfant source est inchangé). */
export async function revealChildInSession(prisma: any, params: RevealParams) {
  const child = await prisma.item.findFirst({
    where: { id: params.sourceChildId, spaceId: params.sourceSpaceId },
    include: TAGS_INCLUDE,
  });
  if (!child) throw new SessionCopyError('NOT_FOUND', 'Sous-élément source introuvable');
  const previous = await prisma.item.findFirst({
    where: { parentId: params.parentCopyId, sourceItemId: child.id },
    orderBy: { lockedAt: 'desc' },
    include: TAGS_INCLUDE,
  });
  if (previous?.lockedAt && child.updatedAt <= previous.lockedAt) return flattenTags(previous);
  const copy = await createLockedCopy(prisma, child, {
    sourceItemId: child.id, sourceSpaceId: params.sourceSpaceId, sessionSpaceId: params.sessionSpaceId, userId: params.userId,
  }, params.parentCopyId, new Date());
  return flattenTags(copy);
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
