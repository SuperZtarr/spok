/* Tests de projectToSession / withdrawParts / cloneSessionCopies (refonte 2026-12-19) : copie verrouillée née avec le titre
 * seul, complétée ou allégée composant par composant (fichiers dupliqués, corbeille au retrait), source modifiée =
 * nouvelle copie ; recopie vers la « suite ». */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createMockPrisma, MockPrisma } from '../test/helpers.js'

vi.mock('./r2.js', () => ({
  isR2Configured: () => true,
  isR2Url: (u: string | null) => !!u && u.startsWith('https://cdn.test/'),
  copyR2Object: vi.fn(async (_url: string, id: string) => `https://cdn.test/items/${id}/copy.webp`),
}))
const trash = vi.hoisted(() => ({
  trashUnusedFiles: vi.fn(async () => 0),
  itemFileUrls: vi.fn((_items: any[], contents: any[]) => contents.map((c) => c.url)),
}))
vi.mock('./storageTrash.js', () => trash)

import { projectToSession, withdrawParts, cloneSessionCopies } from './sessionCopy.js'

const source = {
  id: 'src-1', spaceId: 'src-space', type: 'NOTE', title: 'Budget', status: 'todo', priority: null,
  description: '<p>x</p><img src="https://cdn.test/items/src-1/a.webp">', content: { blocks: 1 },
  dueDate: null, startDate: null, endDate: null,
  position: 3, updatedAt: new Date('2026-10-10T09:00:00Z'), tags: [],
  contents: [{ id: 'img-1' }, { id: 'img-2' }],
}
const contents = [
  { id: 'img-1', kind: 'IMAGE', url: 'https://cdn.test/items/src-1/1.webp', name: 'a', position: 0 },
  { id: 'img-2', kind: 'IMAGE', url: 'https://cdn.test/items/src-1/2.webp', name: 'b', position: 1 },
]
const none = () => [] as string[]

describe('projectToSession', () => {
  let prisma: MockPrisma
  // Copies présentes dans l'espace de séance, par id
  let copies: Record<string, any>
  const call = (over: any = {}) => projectToSession(prisma as any, {
    sourceItemId: 'src-1', sourceSpaceId: 'src-space', sessionSpaceId: 'sess', userId: 'u1', choose: none, ...over,
  })
  const copiedNames = () => prisma.itemContent.create.mock.calls.map((c: any[]) => c[0].data.name)

  beforeEach(() => {
    prisma = createMockPrisma()
    copies = {}
    prisma.item.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === 'src-1' && where.spaceId === 'src-space' ? source : copies[where.id] ?? null)
    prisma.item.findMany.mockResolvedValue([])
    let n = 0
    prisma.item.create.mockImplementation(async ({ data }: any) => { const id = `copy-${++n}`; return (copies[id] = { id, ...data, tags: [], contents: [] }) })
    prisma.item.update.mockImplementation(async ({ where, data }: any) => Object.assign(copies[where.id], data))
    prisma.itemContent.findMany.mockResolvedValue(contents)
    prisma.itemContent.create.mockImplementation(async ({ data }: any) => ({ id: `new-${data.name}`, ...data }))
  })

  it('rien de choisi : titre seul, verrouillé, avec trace d\'origine ; ni description ni contenu riche ni contenu', async () => {
    const res = await call()
    const data = prisma.item.create.mock.calls[0][0].data
    expect(data).toMatchObject({ title: 'Budget', description: null, spaceId: 'sess', sourceItemId: 'src-1', sourceSpaceId: 'src-space', parentId: null })
    expect(data.content).toBeUndefined()
    expect(data.lockedAt).toBeInstanceOf(Date)
    expect(prisma.itemContent.create).not.toHaveBeenCalled()
    expect(res.diffused).toEqual({})
    expect(res.item.id).toBe('copy-1')
  })

  it('choose reçoit tous les composants de la source ; ceux choisis sont copiés, fichiers dupliqués', async () => {
    const choose = vi.fn((parts: string[]) => parts.filter((p) => p !== 'img-2'))
    const res = await call({ choose })
    expect(choose).toHaveBeenCalledWith(['description', 'img-1', 'img-2'])
    expect(copiedNames()).toEqual(['a'])
    expect(prisma.itemContent.create.mock.calls[0][0].data.url).toBe('https://cdn.test/items/copy-1/copy.webp')
    expect(copies['copy-1'].description).not.toContain('items/src-1/')
    expect(copies['copy-1'].content).toEqual({ blocks: 1 })
    expect(res.diffused).toEqual({ description: 'description', 'img-1': 'new-a' })
  })

  it('copie existante : complétée sans recopier ce qui est déjà diffusé ; la dernière diffusée passe au-dessus', async () => {
    copies['copy-9'] = { id: 'copy-9', lockedAt: new Date('2026-10-10T10:00:00Z'), description: null, contents: [{ id: 'c-a', position: 0 }], tags: [] }
    const res = await call({ copyItemId: 'copy-9', diffused: { 'img-1': 'c-a' }, choose: () => ['img-1', 'img-2'], latestFirst: true })
    expect(prisma.item.create).not.toHaveBeenCalled()
    expect(copiedNames()).toEqual(['b'])
    expect(prisma.itemContent.create.mock.calls[0][0].data.position).toBe(-1)
    expect(res.item.id).toBe('copy-9')
    expect(res.diffused).toEqual({ 'img-1': 'c-a', 'img-2': 'new-b' })
  })

  it('composant effacé de la copie entre-temps : plus compté comme diffusé, recopié s\'il est demandé', async () => {
    copies['copy-9'] = { id: 'copy-9', lockedAt: new Date('2026-10-10T10:00:00Z'), description: null, contents: [], tags: [] }
    expect((await call({ copyItemId: 'copy-9', diffused: { 'img-1': 'c-a' } })).diffused).toEqual({})
    await call({ copyItemId: 'copy-9', diffused: { 'img-1': 'c-a' }, choose: () => ['img-1'] })
    expect(copiedNames()).toEqual(['a'])
  })

  it('source modifiée depuis la copie : nouvelle copie, avec ce qui est choisi', async () => {
    copies['copy-9'] = { id: 'copy-9', lockedAt: new Date('2026-10-10T08:00:00Z'), contents: [{ id: 'c-a' }], tags: [] }
    const res = await call({ copyItemId: 'copy-9', diffused: { 'img-1': 'c-a' }, choose: () => ['img-1'] })
    expect(res.item.id).toBe('copy-1')
    expect(res.diffused).toEqual({ 'img-1': 'new-a' })
  })

  it("se range sous la copie de son parent d'origine déjà présenté", async () => {
    prisma.item.findFirst.mockImplementation(async ({ where }: any) => {
      if (where.id === 'src-1') return { ...source, parentId: 'src-0' }
      if (where.sourceItemId === 'src-0') return { id: 'copy-parent' }
      return copies[where.id] ?? null
    })
    await call()
    expect(prisma.item.create.mock.calls[0][0].data.parentId).toBe('copy-parent')
  })

  it('source introuvable → erreur NOT_FOUND', async () => {
    await expect(call({ sourceItemId: 'nope' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('withdrawParts : contenu effacé de la copie et fichier à la corbeille, le reste reste diffusé', async () => {
    copies['copy-9'] = { id: 'copy-9', title: 'Budget', description: '<p>x</p>', contents: [{ id: 'c-a', url: 'u-a' }, { id: 'c-b', url: 'u-b' }], tags: [] }
    const rest = await withdrawParts(prisma as any, { copyItemId: 'copy-9', sessionSpaceId: 'sess', diffused: { description: 'description', 'img-1': 'c-a', 'img-2': 'c-b' }, parts: ['img-1'] })
    expect(prisma.itemContent.deleteMany).toHaveBeenCalledWith({ where: { itemId: 'copy-9', id: { in: ['c-a'] } } })
    expect(trash.trashUnusedFiles).toHaveBeenCalledWith(expect.anything(), [expect.objectContaining({ urls: ['u-a'], reason: 'CONTENT_REMOVED' })])
    expect(prisma.item.update).not.toHaveBeenCalled()
    expect(rest).toEqual({ description: 'description', 'img-2': 'c-b' })
  })

  it('withdrawParts : la description part avec son contenu riche', async () => {
    copies['copy-9'] = { id: 'copy-9', title: 'Budget', description: '<p>x</p>', contents: [], tags: [] }
    const rest = await withdrawParts(prisma as any, { copyItemId: 'copy-9', sessionSpaceId: 'sess', diffused: { description: 'description' }, parts: ['description'] })
    expect(prisma.item.update.mock.calls[0][0].data).toEqual({ description: null, content: expect.anything() })
    expect(rest).toEqual({})
  })
})

describe('cloneSessionCopies', () => {
  let prisma: MockPrisma
  const presentedAt = new Date('2026-10-03T10:00:00Z')
  beforeEach(() => {
    prisma = createMockPrisma()
    let n = 0
    prisma.item.create.mockImplementation(async ({ data }: any) => ({ id: `new-${++n}`, ...data, tags: [] }))
    prisma.item.update.mockImplementation(async ({ where, data }: any) => ({ id: where.id, ...data, tags: [] }))
  })

  it("recopie les copies verrouillées (hiérarchie entre copies, date et origine conservées), pas l'organisation", async () => {
    prisma.item.findMany.mockResolvedValue([
      { id: 'c-child', parentId: 'c-parent', lockedAt: presentedAt, sourceItemId: 's-child', sourceSpaceId: 'src', createdById: 'p1', type: 'NOTE', title: 'Enfant', description: null, url: null, position: 0, tags: [] },
      { id: 'c-parent', parentId: 'theme-1', lockedAt: presentedAt, sourceItemId: 's-parent', sourceSpaceId: 'src', createdById: 'p1', type: 'NOTE', title: 'Parent', description: null, url: null, position: 1, tags: [] },
    ])
    const count = await cloneSessionCopies(prisma as any, { fromSpaceId: 'old', toSpaceId: 'new' })
    expect(count).toBe(2)
    expect(prisma.item.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { spaceId: 'old', lockedAt: { not: null } } }))
    const created = prisma.item.create.mock.calls.map((c: any[]) => c[0].data)
    const parent = created.find((d: any) => d.title === 'Parent')
    const child = created.find((d: any) => d.title === 'Enfant')
    expect(parent).toMatchObject({ spaceId: 'new', parentId: null, lockedAt: presentedAt, sourceItemId: 's-parent', sourceSpaceId: 'src', createdById: 'p1' })
    expect(child.parentId).toBe('new-1')
  })
})
