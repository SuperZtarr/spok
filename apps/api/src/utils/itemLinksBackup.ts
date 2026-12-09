/*
 * Sauvegarde et restauration de tout ce qui s'attache à un élément hors de sa ligne `items` (bug
 * cmxax2ua500ngdrrwpyde9o2u, 2026-12-09) : tags, références externes, contributions, Question (options, votes), blocs
 * d'Article, places et couloirs de canevas (Process / Schéma), réactions (sur l'élément et ses contributions), plus les champs de l'élément que serializeItemForAudit
 * ne garde pas (url, assignation, verrou, origine). Avant : la suppression d'un espace les effaçait par cascade sans
 * trace, et « Restaurer le batch » ne recréait que l'élément, ses contenus et ses données sécurisées.
 *
 * - snapshotItemLinks(db, itemIds) : à appeler AVANT la suppression des éléments ; renvoie, par élément, l'objet à
 *   ranger dans before.links de son entrée d'audit DELETE. Un bloc / une place / un couloir est rangé chez son
 *   canevas (article, process) s'il est supprimé lui aussi, sinon chez l'élément référencé : chaque ligne n'est
 *   sauvegardée qu'une fois, même quand l'autre bout est hors de l'espace supprimé.
 * - restoreItemLinks(db, itemId, links) : à appeler APRÈS la recréation de TOUS les éléments du lot (un bloc ou une
 *   question peut renvoyer à un autre élément du lot). Ce qui pointe vers une chose disparue (tag, utilisateur,
 *   élément) est sauté et compté dans `skipped` ; un utilisateur disparu sur une trace facultative (addedById,
 *   decidedById) devient null.
 * - snapshotSpaceExtras / restoreSpaceExtras : membres et tags propres d'un espace (cascade à sa suppression).
 * Le client est `any` comme dans itemContentCopy.ts : appelé avec le client Prisma ou celui d'une transaction.
 */

type Db = any;
type Row = Record<string, any>;

export interface ItemLinksBackup {
  fields: Row;
  tagIds: string[];
  externalRefs: { value: string; position: number }[];
  contributions: Row[];
  reactions: Row[];
  question: Row | null;
  questionOptions: Row[];
  questionVotes: Row[];
  articleBlocks: Row[];
  processLanes: Row[];
  processNodes: Row[];
}

const ITEM_EXTRA_FIELDS = ['url', 'assignedToId', 'assignedToName', 'assignedAt', 'assignedById', 'updatedById', 'lockedAt', 'sourceItemId', 'sourceSpaceId'] as const;
const pick = (row: Row, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, row[k] ?? null]));

function emptyBackup(item: Row): ItemLinksBackup {
  return {
    fields: pick(item, ITEM_EXTRA_FIELDS), tagIds: [], externalRefs: [], contributions: [], reactions: [], question: null,
    questionOptions: [], questionVotes: [], articleBlocks: [], processLanes: [], processNodes: [],
  };
}

/** Sauvegarde des liens des éléments donnés (lignes `items` complètes), avant leur suppression. */
export async function snapshotItemLinks(db: Db, items: Row[]): Promise<Map<string, ItemLinksBackup>> {
  const byItem = new Map<string, ItemLinksBackup>(items.map((i) => [i.id as string, emptyBackup(i)]));
  const ids = [...byItem.keys()];
  if (ids.length === 0) return byItem;
  const inIds = { in: ids };
  const [tags, refs, contributions, questions, options, votes, blocks, lanes, nodes] = await Promise.all([
    db.itemTag.findMany({ where: { itemId: inIds } }),
    db.itemExternalRef.findMany({ where: { itemId: inIds }, orderBy: { position: 'asc' } }),
    db.contribution.findMany({ where: { itemId: inIds }, orderBy: { createdAt: 'asc' } }),
    db.question.findMany({ where: { itemId: inIds } }),
    db.questionOption.findMany({ where: { itemId: inIds }, orderBy: { position: 'asc' } }),
    db.questionVote.findMany({ where: { itemId: inIds } }),
    db.articleBlock.findMany({ where: { OR: [{ articleId: inIds }, { itemId: inIds }] } }),
    db.processLane.findMany({ where: { OR: [{ processId: inIds }, { itemId: inIds }] } }),
    db.processNode.findMany({ where: { OR: [{ processId: inIds }, { itemId: inIds }] } }),
  ]);
  // Réactions de l'élément et de ses contributions (cascade sur les deux)
  const contributionItem = new Map<string, string>(contributions.map((c: Row) => [c.id, c.itemId]));
  const reactions = await db.reaction.findMany({ where: { OR: [{ itemId: inIds }, { contributionId: { in: [...contributionItem.keys()] } }] } });
  const at = (id: string) => byItem.get(id)!;
  // Ligne d'un canevas : chez le canevas s'il est supprimé aussi, sinon chez l'élément référencé
  const owner = (canvasId: string, itemId: string) => (byItem.has(canvasId) ? canvasId : itemId);
  for (const t of tags) at(t.itemId).tagIds.push(t.tagId);
  for (const r of refs) at(r.itemId).externalRefs.push({ value: r.value, position: r.position });
  for (const c of contributions) at(c.itemId).contributions.push(pick(c, ['id', 'content', 'authorId', 'parentId', 'reactionType', 'createdAt']));
  for (const x of reactions) at(x.itemId ?? contributionItem.get(x.contributionId)!).reactions.push(pick(x, ['id', 'reactionType', 'userId', 'itemId', 'contributionId', 'createdAt']));
  for (const q of questions) at(q.itemId).question = pick(q, ['multiple', 'chosenOptionId', 'answerText', 'note', 'decidedById', 'decidedAt', 'invitedById', 'invitedAt']);
  for (const o of options) at(o.itemId).questionOptions.push(pick(o, ['id', 'label', 'position', 'refItemId', 'createdAt']));
  for (const v of votes) at(v.itemId).questionVotes.push(pick(v, ['id', 'optionId', 'userId', 'createdAt']));
  for (const b of blocks) at(owner(b.articleId, b.itemId)).articleBlocks.push(pick(b, ['id', 'articleId', 'itemId', 'position', 'width', 'align', 'beside', 'addedById', 'createdAt']));
  for (const l of lanes) at(owner(l.processId, l.itemId)).processLanes.push(pick(l, ['id', 'processId', 'itemId', 'position', 'x', 'y', 'width', 'height', 'addedById', 'createdAt']));
  for (const n of nodes) at(owner(n.processId, n.itemId)).processNodes.push(pick(n, ['id', 'processId', 'itemId', 'x', 'y', 'laneId', 'container', 'width', 'height', 'addedById']));
  return byItem;
}

const date = (v: unknown) => (v ? new Date(v as string) : null);
const arr = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);

async function existingIds(model: Db, ids: Iterable<unknown>): Promise<Set<string>> {
  const list = [...new Set([...ids].filter((v): v is string => typeof v === 'string'))];
  if (list.length === 0) return new Set();
  return new Set((await model.findMany({ where: { id: { in: list } }, select: { id: true } })).map((r: Row) => r.id));
}

/**
 * Recrée les liens sauvegardés d'un élément déjà recréé. Renvoie le nombre de lignes sautées (cible disparue).
 * Ancienne entrée d'audit sans `links` → rien à faire.
 */
export async function restoreItemLinks(db: Db, itemId: string, links: unknown): Promise<{ restored: number; skipped: number }> {
  if (!links || typeof links !== 'object') return { restored: 0, skipped: 0 };
  const b = links as Partial<ItemLinksBackup>;
  const contributions = arr(b.contributions), reactions = arr(b.reactions), options = arr(b.questionOptions), votes = arr(b.questionVotes);
  const blocks = arr(b.articleBlocks), lanes = arr(b.processLanes), nodes = arr(b.processNodes);
  const users = await existingIds(db.user, [
    b.fields?.assignedToId, b.fields?.updatedById, b.question?.decidedById,
    ...contributions.map((c) => c.authorId), ...reactions.map((x) => x.userId), b.question?.invitedById, ...votes.map((v) => v.userId),
    ...blocks.map((x) => x.addedById), ...lanes.map((x) => x.addedById), ...nodes.map((x) => x.addedById),
  ]);
  const items = await existingIds(db.item, [
    ...options.map((o) => o.refItemId), ...blocks.flatMap((x) => [x.articleId, x.itemId]),
    ...lanes.flatMap((x) => [x.processId, x.itemId]), ...nodes.flatMap((x) => [x.processId, x.itemId]),
  ]);
  const tags = await existingIds(db.tag, arr(b.tagIds as unknown));
  let restored = 0, skipped = 0;
  const user = (id: unknown) => (typeof id === 'string' && users.has(id) ? id : null);

  // Champs de l'élément absents de serializeItemForAudit
  const f = b.fields ?? {};
  await db.item.update({
    where: { id: itemId },
    data: {
      url: f.url ?? null, assignedToId: user(f.assignedToId), assignedToName: f.assignedToName ?? null,
      assignedAt: date(f.assignedAt), assignedById: f.assignedById ?? null, updatedById: user(f.updatedById),
      lockedAt: date(f.lockedAt), sourceItemId: f.sourceItemId ?? null, sourceSpaceId: f.sourceSpaceId ?? null,
    },
  });

  const tagIds = arr(b.tagIds as unknown) as unknown as string[];
  const keptTags = tagIds.filter((t) => tags.has(t));
  skipped += tagIds.length - keptTags.length;
  if (keptTags.length) restored += (await db.itemTag.createMany({ data: keptTags.map((tagId) => ({ itemId, tagId })), skipDuplicates: true })).count;

  const refs = arr(b.externalRefs);
  if (refs.length) restored += (await db.itemExternalRef.createMany({ data: refs.map((r) => ({ itemId, value: r.value, position: r.position ?? 0 })) })).count;

  // Contributions dans l'ordre de création : un fil (parentId) suit sa contribution mère
  const kept = new Set<string>();
  for (const c of contributions) {
    if (!users.has(c.authorId) || (c.parentId && !kept.has(c.parentId))) { skipped += 1; continue; }
    await db.contribution.create({ data: { id: c.id, itemId, content: c.content, authorId: c.authorId, parentId: c.parentId ?? null, reactionType: c.reactionType ?? null, createdAt: date(c.createdAt) ?? undefined } });
    kept.add(c.id); restored += 1;
  }
  const keptReactions = reactions.filter((x) => users.has(x.userId) && (!x.contributionId || kept.has(x.contributionId)));
  skipped += reactions.length - keptReactions.length;
  if (keptReactions.length) {
    restored += (await db.reaction.createMany({
      data: keptReactions.map((x) => ({ id: x.id, reactionType: x.reactionType, userId: x.userId, itemId: x.contributionId ? null : itemId, contributionId: x.contributionId ?? null, createdAt: date(x.createdAt) ?? undefined })),
      skipDuplicates: true,
    })).count;
  }

  if (b.question) {
    const q = b.question;
    await db.question.create({ data: { itemId, multiple: !!q.multiple, chosenOptionId: q.chosenOptionId ?? null, answerText: q.answerText ?? null, note: q.note ?? null, decidedById: user(q.decidedById), decidedAt: date(q.decidedAt), invitedById: user(q.invitedById), invitedAt: date(q.invitedAt) } });
    restored += 1;
  }
  if (options.length) {
    restored += (await db.questionOption.createMany({
      data: options.map((o) => ({ id: o.id, itemId, label: o.label, position: o.position ?? 0, refItemId: items.has(o.refItemId) ? o.refItemId : null, createdAt: date(o.createdAt) ?? undefined })),
      skipDuplicates: true,
    })).count;
  }
  const keptVotes = votes.filter((v) => users.has(v.userId));
  skipped += votes.length - keptVotes.length;
  if (keptVotes.length) restored += (await db.questionVote.createMany({ data: keptVotes.map((v) => ({ id: v.id, itemId, optionId: v.optionId, userId: v.userId, createdAt: date(v.createdAt) ?? undefined })), skipDuplicates: true })).count;

  const keptBlocks = blocks.filter((x) => items.has(x.articleId) && items.has(x.itemId));
  skipped += blocks.length - keptBlocks.length;
  if (keptBlocks.length) {
    restored += (await db.articleBlock.createMany({
      data: keptBlocks.map((x) => ({ id: x.id, articleId: x.articleId, itemId: x.itemId, position: x.position ?? 0, width: x.width ?? 'full', align: x.align ?? 'center', beside: !!x.beside, addedById: user(x.addedById), createdAt: date(x.createdAt) ?? undefined })),
      skipDuplicates: true,
    })).count;
  }

  // Couloirs avant les places (laneId)
  const keptLanes = lanes.filter((x) => items.has(x.processId) && items.has(x.itemId));
  skipped += lanes.length - keptLanes.length;
  if (keptLanes.length) {
    restored += (await db.processLane.createMany({
      data: keptLanes.map((x) => ({ id: x.id, processId: x.processId, itemId: x.itemId, position: x.position ?? 0, x: x.x ?? null, y: x.y ?? null, width: x.width ?? null, height: x.height ?? null, addedById: user(x.addedById), createdAt: date(x.createdAt) ?? undefined })),
      skipDuplicates: true,
    })).count;
  }
  const keptNodes = nodes.filter((x) => items.has(x.processId) && items.has(x.itemId));
  skipped += nodes.length - keptNodes.length;
  if (keptNodes.length) {
    const laneIds = await existingIds(db.processLane, keptNodes.map((x) => x.laneId));
    restored += (await db.processNode.createMany({
      data: keptNodes.map((x) => ({ id: x.id, processId: x.processId, itemId: x.itemId, x: x.x ?? 0, y: x.y ?? 0, laneId: laneIds.has(x.laneId) ? x.laneId : null, container: !!x.container, width: x.width ?? null, height: x.height ?? null, addedById: user(x.addedById) })),
      skipDuplicates: true,
    })).count;
  }
  return { restored, skipped };
}

/** Membres et tags propres d'un espace, à ranger dans before de son entrée d'audit DELETE (avant la cascade). */
export async function snapshotSpaceExtras(db: Db, spaceId: string): Promise<{ members: Row[]; tags: Row[] }> {
  const [members, tags] = await Promise.all([
    db.spaceMembership.findMany({ where: { spaceId } }),
    db.tag.findMany({ where: { spaceId } }),
  ]);
  return {
    members: members.map((m: Row) => pick(m, ['userId', 'role', 'joinedAt', 'preferences'])),
    tags: tags.map((t: Row) => pick(t, ['id', 'name', 'color'])),
  };
}

/** Recrée membres (utilisateurs encore présents) et tags d'un espace recréé. La personne qui restaure reste membre. */
export async function restoreSpaceExtras(db: Db, spaceId: string, before: Row): Promise<{ restored: number; skipped: number }> {
  const members = arr(before.members), tags = arr(before.tags);
  const users = await existingIds(db.user, members.map((m) => m.userId));
  const keptMembers = members.filter((m) => users.has(m.userId));
  let restored = 0;
  if (keptMembers.length) {
    restored += (await db.spaceMembership.createMany({
      data: keptMembers.map((m) => ({ userId: m.userId, spaceId, role: m.role, joinedAt: date(m.joinedAt) ?? undefined, preferences: m.preferences ?? undefined })),
      skipDuplicates: true,
    })).count;
  }
  if (tags.length) {
    restored += (await db.tag.createMany({ data: tags.map((t) => ({ id: t.id, name: t.name, color: t.color ?? null, spaceId })), skipDuplicates: true })).count;
  }
  return { restored, skipped: members.length - keptMembers.length };
}
