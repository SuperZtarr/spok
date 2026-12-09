/* TNR du bug cmxax2ua500ngdrrwpyde9o2u (2026-12-09) : la suppression d'un espace sauvegarde les liens de ses éléments
 * (tags, réf. externes, contributions, Question, blocs d'Article, canevas, membres et tags d'espace) et la restauration
 * les recrée, en sautant ce qui renvoie à une chose disparue. */
import { describe, it, expect, vi } from 'vitest'
import { snapshotItemLinks, restoreItemLinks, snapshotSpaceExtras, restoreSpaceExtras } from './itemLinksBackup.js'

/** Client minimal : findMany renvoie les lignes fournies, createMany compte ce qu'on lui passe. */
function fakeDb(rows: Record<string, any[]> = {}) {
  const model = (name: string) => ({
    findMany: vi.fn(async (args?: any) => {
      const ids: string[] | undefined = args?.where?.id?.in
      const list = rows[name] ?? []
      return ids ? list.filter((r) => ids.includes(r.id)) : list
    }),
    createMany: vi.fn(async ({ data }: any) => ({ count: data.length })),
    create: vi.fn(async ({ data }: any) => data),
    update: vi.fn(async ({ data }: any) => data),
  })
  const names = ['itemTag', 'itemExternalRef', 'contribution', 'question', 'questionOption', 'questionVote', 'articleBlock',
    'processLane', 'processNode', 'reaction', 'user', 'item', 'tag', 'spaceMembership']
  return Object.fromEntries(names.map((n) => [n, model(n)])) as Record<string, ReturnType<typeof model>>
}

describe('snapshotItemLinks', () => {
  it('range chaque ligne une seule fois : chez le canevas supprimé, sinon chez l\'élément référencé', async () => {
    const db = fakeDb({
      itemTag: [{ itemId: 'a', tagId: 't1' }],
      itemExternalRef: [{ itemId: 'a', value: 'Jira : P-1', position: 0 }],
      articleBlock: [
        { id: 'b1', articleId: 'a', itemId: 'x' }, // article supprimé → chez a
        { id: 'b2', articleId: 'ext', itemId: 'a' }, // article hors espace → chez a (référencé)
      ],
      processNode: [{ id: 'n1', processId: 'ext', itemId: 'x', x: 1, y: 2 }], // x référencé, canevas hors espace
      processLane: [{ id: 'l1', processId: 'x', itemId: 'a', width: 300, height: 120 }],
      contribution: [{ id: 'c1', itemId: 'a' }],
      reaction: [{ id: 'r1', itemId: null, contributionId: 'c1', userId: 'u1' }, { id: 'r2', itemId: 'x', contributionId: null, userId: 'u1' }],
    })
    const links = await snapshotItemLinks(db, [{ id: 'a', url: 'https://u' }, { id: 'x' }])
    expect(links.get('a')!.tagIds).toEqual(['t1'])
    expect(links.get('a')!.externalRefs).toEqual([{ value: 'Jira : P-1', position: 0 }])
    expect(links.get('a')!.articleBlocks.map((b) => b.id)).toEqual(['b1', 'b2'])
    expect(links.get('a')!.fields.url).toBe('https://u')
    expect(links.get('x')!.processNodes.map((n) => n.id)).toEqual(['n1'])
    expect(links.get('x')!.processLanes[0]).toMatchObject({ width: 300, height: 120 })
    // Réaction sur une contribution → chez l'élément de la contribution
    expect(links.get('a')!.reactions.map((x) => x.id)).toEqual(['r1'])
    expect(links.get('x')!.reactions.map((x) => x.id)).toEqual(['r2'])
  })
})

describe('restoreItemLinks', () => {
  it('recrée ce qui pointe vers des cibles présentes et saute le reste', async () => {
    const db = fakeDb({
      user: [{ id: 'u1' }],
      item: [{ id: 'a' }, { id: 'ext' }],
      tag: [{ id: 't1' }],
    })
    const result = await restoreItemLinks(db, 'a', {
      fields: { url: 'https://u', assignedToId: 'gone' },
      tagIds: ['t1', 't-gone'],
      externalRefs: [{ value: 'Jira : P-1', position: 0 }],
      contributions: [
        { id: 'c1', content: 'ok', authorId: 'u1', parentId: null },
        { id: 'c2', content: 'réponse', authorId: 'u1', parentId: 'c1' },
        { id: 'c3', content: 'auteur parti', authorId: 'gone', parentId: null },
      ],
      question: { multiple: false, decidedById: 'gone' },
      questionOptions: [{ id: 'o1', label: 'Oui', position: 0, refItemId: 'gone-item' }],
      reactions: [
        { id: 'r1', reactionType: 'like', userId: 'u1', contributionId: 'c1' },
        { id: 'r2', reactionType: 'like', userId: 'u1', contributionId: 'c3' }, // contribution non recréée
        { id: 'r3', reactionType: 'like', userId: 'u1', contributionId: null },
      ],
      questionVotes: [{ id: 'v1', optionId: 'o1', userId: 'u1' }, { id: 'v2', optionId: 'o1', userId: 'gone' }],
      articleBlocks: [{ id: 'b1', articleId: 'ext', itemId: 'a' }, { id: 'b2', articleId: 'a', itemId: 'gone-item' }],
      processLanes: [],
      processNodes: [],
    })
    expect(db.item.update.mock.calls[0][0].data).toMatchObject({ url: 'https://u', assignedToId: null })
    expect(db.itemTag.createMany.mock.calls[0][0].data).toEqual([{ itemId: 'a', tagId: 't1' }])
    expect(db.contribution.create.mock.calls.map((c) => c[0].data.id)).toEqual(['c1', 'c2'])
    expect(db.question.create.mock.calls[0][0].data.decidedById).toBeNull()
    expect(db.questionOption.createMany.mock.calls[0][0].data[0].refItemId).toBeNull()
    expect(db.questionVote.createMany.mock.calls[0][0].data.map((v: any) => v.id)).toEqual(['v1'])
    expect(db.articleBlock.createMany.mock.calls[0][0].data.map((b: any) => b.id)).toEqual(['b1'])
    expect(db.reaction.createMany.mock.calls[0][0].data).toEqual([
      expect.objectContaining({ id: 'r1', itemId: null, contributionId: 'c1' }),
      expect.objectContaining({ id: 'r3', itemId: 'a', contributionId: null }),
    ])
    // t-gone, c3, r2, v2, b2
    expect(result.skipped).toBe(5)
  })

  it('ancienne entrée sans liens : rien à faire', async () => {
    const db = fakeDb()
    expect(await restoreItemLinks(db, 'a', undefined)).toEqual({ restored: 0, skipped: 0 })
    expect(db.item.update).not.toHaveBeenCalled()
  })
})

describe('membres et tags d\'espace', () => {
  it('sauvegarde puis recrée les membres encore présents et les tags', async () => {
    const db = fakeDb({
      spaceMembership: [{ userId: 'u1', role: 'MEMBER' }, { userId: 'gone', role: 'OWNER' }],
      tag: [{ id: 't1', name: 'lore', color: null }],
    })
    const extras = await snapshotSpaceExtras(db, 's1')
    const restoreDb = fakeDb({ user: [{ id: 'u1' }] })
    const result = await restoreSpaceExtras(restoreDb, 's1', extras)
    expect(restoreDb.spaceMembership.createMany.mock.calls[0][0].data).toEqual([expect.objectContaining({ userId: 'u1', spaceId: 's1', role: 'MEMBER' })])
    expect(restoreDb.tag.createMany.mock.calls[0][0].data).toEqual([{ id: 't1', name: 'lore', color: null, spaceId: 's1' }])
    expect(result.skipped).toBe(1)
  })
})
