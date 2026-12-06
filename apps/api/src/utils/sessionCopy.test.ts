/* Tests de copyItemToSession / revealChildInSession / cloneSessionCopies : copie verrouillée sans sous-items (révélés
 * un par un), réutilisation, images (description et contenus, fichiers dupliqués — lot 4), recopie vers la « suite ». */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createMockPrisma, MockPrisma } from '../test/helpers.js'

vi.mock('./r2.js', () => ({
  isR2Configured: () => true,
  isR2Url: (u: string | null) => !!u && u.startsWith('https://cdn.test/'),
  copyR2Object: vi.fn(async (_url: string, id: string) => `https://cdn.test/items/${id}/copy.webp`),
}))

import { copyItemToSession, revealChildInSession, cloneSessionCopies } from './sessionCopy.js'

const source = {
  id: 'src-1', spaceId: 'src-space', type: 'NOTE', title: 'Budget', status: 'todo', priority: null,
  description: '<p>x</p><img src="https://cdn.test/items/src-1/a.webp">', content: null,
  dueDate: null, startDate: null, endDate: null,
  position: 3, updatedAt: new Date('2026-10-10T09:00:00Z'), tags: [],
}

describe('copyItemToSession', () => {
  let prisma: MockPrisma
  beforeEach(() => {
    prisma = createMockPrisma()
    prisma.item.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === 'src-1' ? source : null)
    prisma.item.findMany.mockImplementation(async ({ where }: any) =>
      where.parentId === 'src-1' ? [{ ...source, id: 'child-1', title: 'Ligne', url: null, description: null, position: 0 }] : [])
    let n = 0
    prisma.item.create.mockImplementation(async ({ data }: any) => ({ id: `copy-${++n}`, ...data, tags: [] }))
    prisma.item.update.mockImplementation(async ({ where, data }: any) => ({ id: where.id, ...data, tags: [] }))
    prisma.item.findUnique.mockImplementation(async ({ where }: any) => ({ id: where.id, tags: [], contents: [{ id: 'ct-1', kind: 'IMAGE' }] }))
  })

  it("renvoie la nouvelle copie avec ses contenus, même sans tag ni image de description à réécrire", async () => {
    prisma.item.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === 'src-1' ? { ...source, description: null } : null)
    const res = await copyItemToSession(prisma as any, { sourceItemId: 'src-1', sourceSpaceId: 'src-space', sessionSpaceId: 'sess', userId: 'u1' })
    expect(prisma.item.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'copy-1' }, include: expect.objectContaining({ contents: expect.anything() }) }))
    expect(res.item.contents).toEqual([{ id: 'ct-1', kind: 'IMAGE' }])
  })

  it("copie la source seule (sous-items non révélés), verrouillée, avec trace d'origine", async () => {
    const res = await copyItemToSession(prisma as any, { sourceItemId: 'src-1', sourceSpaceId: 'src-space', sessionSpaceId: 'sess', userId: 'u1' })
    expect(res.reused).toBe(false)
    const created = prisma.item.create.mock.calls.map((c: any[]) => c[0].data)
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({ spaceId: 'sess', sourceItemId: 'src-1', sourceSpaceId: 'src-space', parentId: null })
    expect(created[0].lockedAt).toBeInstanceOf(Date)
  })

  it("se range sous la copie de son parent d'origine déjà présenté", async () => {
    prisma.item.findFirst.mockImplementation(async ({ where }: any) => {
      if (where.id === 'src-2') return { ...source, id: 'src-2', parentId: 'src-1', url: null, description: null }
      if (where.sourceItemId === 'src-1') return { id: 'copy-parent' }
      return null
    })
    await copyItemToSession(prisma as any, { sourceItemId: 'src-2', sourceSpaceId: 'src-space', sessionSpaceId: 'sess', userId: 'u1' })
    expect(prisma.item.create.mock.calls[0][0].data.parentId).toBe('copy-parent')
  })

  it("revealChildInSession copie l'enfant sous la copie parente, verrouillé", async () => {
    prisma.item.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === 'child-1' ? { ...source, id: 'child-1', title: 'Ligne', url: null, description: null, parentId: 'src-1' } : null)
    const child = await revealChildInSession(prisma as any, { parentCopyId: 'copy-p', sourceChildId: 'child-1', sourceSpaceId: 'src-space', sessionSpaceId: 'sess', userId: 'u1' })
    const data = prisma.item.create.mock.calls[0][0].data
    expect(data).toMatchObject({ parentId: 'copy-p', sourceItemId: 'child-1', spaceId: 'sess' })
    expect(data.lockedAt).toBeInstanceOf(Date)
    expect(child.id).toBe('copy-1')
  })

  it("revealChildInSession réutilise la copie existante si l'enfant est inchangé", async () => {
    prisma.item.findFirst.mockImplementation(async ({ where }: any) => {
      if (where.id === 'child-1') return { ...source, id: 'child-1', parentId: 'src-1' }
      if (where.parentId === 'copy-p' && where.sourceItemId === 'child-1') return { id: 'copy-c', lockedAt: new Date('2026-10-10T09:30:00Z'), tags: [] }
      return null
    })
    const child = await revealChildInSession(prisma as any, { parentCopyId: 'copy-p', sourceChildId: 'child-1', sourceSpaceId: 'src-space', sessionSpaceId: 'sess', userId: 'u1' })
    expect(child.id).toBe('copy-c')
    expect(prisma.item.create).not.toHaveBeenCalled()
  })

  it("item déjà dans l'espace de séance : réaffiché tel quel, pas de copie", async () => {
    prisma.item.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === 'copy-9' ? { id: 'copy-9', spaceId: 'sess', title: 'Copie', lockedAt: new Date(), tags: [] } : null)
    prisma.item.findMany.mockResolvedValue([])
    const res = await copyItemToSession(prisma as any, { sourceItemId: 'copy-9', sourceSpaceId: 'sess', sessionSpaceId: 'sess', userId: 'u1' })
    expect(res.reused).toBe(true)
    expect(res.item.id).toBe('copy-9')
    expect(prisma.item.create).not.toHaveBeenCalled()
  })

  it('duplique les images R2 de la description et les fichiers des contenus', async () => {
    prisma.itemContent.findMany.mockResolvedValue([
      { kind: 'IMAGE', url: 'https://cdn.test/items/src-1/main.webp', name: 'main.webp', mimeType: 'image/webp', size: 10, xml: null, position: 0 },
      { kind: 'LINK', url: 'https://site.fr', name: null, mimeType: null, size: null, xml: null, position: 0 },
    ])
    const res = await copyItemToSession(prisma as any, { sourceItemId: 'src-1', sourceSpaceId: 'src-space', sessionSpaceId: 'sess', userId: 'u1' })
    expect(res.item.description).not.toContain('items/src-1/')
    const copied = prisma.itemContent.create.mock.calls.map((c: any[]) => c[0].data)
    expect(copied).toEqual([
      expect.objectContaining({ itemId: 'copy-1', kind: 'IMAGE', url: expect.stringMatching(/^https:\/\/cdn\.test\/items\/copy-1\//) }),
      expect.objectContaining({ itemId: 'copy-1', kind: 'LINK', url: 'https://site.fr' }),
    ])
  })

  it('réutilise la dernière copie si la source n\'a pas changé', async () => {
    prisma.item.findFirst.mockImplementation(async ({ where }: any) => {
      if (where.sourceItemId === 'src-1') return { id: 'copy-old', description: '<p>x</p>', lockedAt: new Date('2026-10-10T09:30:00Z'), tags: [] }
      return where.id === 'src-1' ? source : null
    })
    prisma.item.findMany.mockResolvedValue([])
    const res = await copyItemToSession(prisma as any, { sourceItemId: 'src-1', sourceSpaceId: 'src-space', sessionSpaceId: 'sess', userId: 'u1' })
    expect(res.reused).toBe(true)
    expect(res.item.id).toBe('copy-old')
    expect(prisma.item.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { parentId: 'copy-old', spaceId: 'sess' } }))
    expect(prisma.item.create).not.toHaveBeenCalled()
  })

  describe('diffusion d\'une ligne (share)', () => {
    const contents = [
      { id: 'img-1', kind: 'IMAGE', url: 'https://site.fr/a.png', name: 'a', mimeType: null, size: null, xml: null, position: 0 },
      { id: 'img-2', kind: 'IMAGE', url: 'https://site.fr/b.png', name: 'b', mimeType: null, size: null, xml: null, position: 1 },
    ]
    const call = (share: any) => copyItemToSession(prisma as any, { sourceItemId: 'src-1', sourceSpaceId: 'src-space', sessionSpaceId: 'sess', userId: 'u1', share })

    it('description réservée : ni description ni contenu riche dans la copie', async () => {
      prisma.item.findFirst.mockImplementation(async ({ where }: any) => where.id === 'src-1' ? { ...source, content: { blocks: 1 } } : null)
      await call({ description: false, hiddenContentIds: [] })
      const data = prisma.item.create.mock.calls[0][0].data
      expect(data.description).toBeNull()
      expect(data.content).toBeUndefined()
    })

    it('contenus non diffusés : ni recopiés ni dupliqués', async () => {
      prisma.itemContent.findMany.mockResolvedValue(contents)
      await call({ description: true, hiddenContentIds: ['img-2'] })
      const copied = prisma.itemContent.create.mock.calls.map((c: any[]) => c[0].data.name)
      expect(copied).toEqual(['a'])
    })

    it('contenus d\'une note du présentateur montrés avec l\'élément : seuls ceux choisis, ajoutés à la copie', async () => {
      const noteContents = [
        { id: 'n-img', kind: 'IMAGE', url: 'https://site.fr/n.png', name: 'note-img', mimeType: null, size: null, xml: null, position: 0 },
        { id: 'n-file', kind: 'FILE', url: 'https://site.fr/n.pdf', name: 'note-file', mimeType: null, size: null, xml: null, position: 1 },
      ]
      prisma.itemContent.findMany.mockImplementation(async ({ where }: any) => (where.itemId === 'note-1' ? noteContents : contents))
      await call({ description: true, hiddenContentIds: [], extraContents: [{ itemId: 'note-1', contentIds: ['n-img'] }] })
      const copied = prisma.itemContent.create.mock.calls.map((c: any[]) => c[0].data.name)
      expect(copied).toEqual(['a', 'b', 'note-img'])
    })

    it('avec contenus d\'une note : jamais de réutilisation', async () => {
      prisma.item.findFirst.mockImplementation(async ({ where }: any) => {
        if (where.sourceItemId === 'src-1') return { id: 'copy-old', description: source.description, contents: [], lockedAt: new Date('2026-10-10T09:30:00Z'), tags: [] }
        return where.id === 'src-1' ? { ...source, contents: [] } : null
      })
      const res = await call({ description: true, hiddenContentIds: [], extraContents: [{ itemId: 'note-1', contentIds: ['n-img'] }] })
      expect(res.reused).toBe(false)
    })

    it('diffusion partielle : jamais de réutilisation, même source inchangée', async () => {
      prisma.item.findFirst.mockImplementation(async ({ where }: any) => {
        if (where.sourceItemId === 'src-1') return { id: 'copy-old', description: '<p>x</p>', lockedAt: new Date('2026-10-10T09:30:00Z'), tags: [] }
        return where.id === 'src-1' ? source : null
      })
      const res = await call({ description: false, hiddenContentIds: [] })
      expect(res.reused).toBe(false)
      expect(prisma.item.create).toHaveBeenCalledTimes(1)
    })

    it('diffusion complète : une copie partielle précédente ne resert pas', async () => {
      prisma.item.findFirst.mockImplementation(async ({ where }: any) => {
        if (where.sourceItemId === 'src-1') return { id: 'copy-partial', description: null, lockedAt: new Date('2026-10-10T09:30:00Z'), tags: [] }
        return where.id === 'src-1' ? source : null
      })
      const res = await call(undefined)
      expect(res.reused).toBe(false)
      expect(prisma.item.create).toHaveBeenCalledTimes(1)
    })
  })

  it('publishReserved : description (et contenu riche) et contenus choisis recopiés dans la copie, sous-éléments renvoyés', async () => {
    const { publishReserved } = await import('./sessionCopy')
    prisma.item.update.mockResolvedValue({ id: 'copy-1', description: '<p>x</p>', tags: [] })
    prisma.item.findMany.mockResolvedValue([])
    prisma.itemContent.findMany.mockResolvedValue([{ id: 'c1', kind: 'LINK', name: 'un', url: 'https://a' }, { id: 'c2', kind: 'LINK', name: 'deux', url: 'https://b' }])
    const res = await publishReserved(prisma as any, {
      copyId: 'copy-1', sessionSpaceId: 'sess', sourceItemId: 'src-1', userId: 'u1',
      description: { description: '<p>x</p>', content: { blocks: 1 } }, contentIds: ['c2'],
    })
    expect(prisma.item.update.mock.calls[0][0]).toMatchObject({ where: { id: 'copy-1' }, data: { description: '<p>x</p>', content: { blocks: 1 } } })
    expect(prisma.itemContent.create.mock.calls.map((c: any[]) => c[0].data.name)).toEqual(['deux'])
    expect(res).toEqual({ item: { id: 'copy-1', description: '<p>x</p>', tags: [] }, children: [] })
  })

  it('source introuvable → erreur NOT_FOUND', async () => {
    await expect(copyItemToSession(prisma as any, { sourceItemId: 'nope', sourceSpaceId: 'src-space', sessionSpaceId: 'sess', userId: 'u1' }))
      .rejects.toMatchObject({ code: 'NOT_FOUND' })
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
