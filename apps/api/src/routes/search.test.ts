/*
 * TNR de /search : résultats, pagination, périmètre par memberships, anonyme → vide.
 * /search/advanced : portée espace (sous-espaces inclus) / communauté sur items et utilisateurs ;
 * périmètre = espaces lisibles (visibilité effective, anonyme compris), filtres d'items, dès 1 caractère,
 * ou filtres seuls sans mot (items seulement ; ni mot ni filtre d'item = 400) ;
 * section utilisateurs : anonyme = rien, connecté = nom seul et voisinage ou portée lisible, mode admin = tout.
 * Catégorie Contenus et filtre Contenu (2026-12-17) : colonnes des contenus, périmètre et filtres via l'élément, xml jamais renvoyé.
 * /search/tags : anonyme = [], connecté = noms dédoublonnés des tags utilisés dans ses espaces lisibles (± communauté).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import Fastify, { FastifyInstance } from 'fastify'
import sensible from '@fastify/sensible'
import { createMockPrisma, getTestToken, MockPrisma } from '../test/helpers.js'
import { jwtPlugin } from '../plugins/jwt.js'
import { searchRoutes } from './search.js'

const USER_ID = 'test-user-id'

async function buildSearchApp() {
  const app = Fastify({ logger: false })
  const prisma = createMockPrisma()

  app.setErrorHandler((error, _request, reply) => {
    if ('statusCode' in error && typeof error.statusCode === 'number') {
      return reply.status(error.statusCode).send({ statusCode: error.statusCode, error: error.name || 'Error', message: error.message })
    }
    return reply.status(500).send({ statusCode: 500, message: error.message })
  })

  await app.register(sensible)
  app.decorate('prisma', prisma as any)
  await app.register(jwtPlugin)
  await app.register(searchRoutes, { prefix: '/search' })

  await app.ready()
  return { app, prisma }
}

describe('Search routes', () => {
  let app: FastifyInstance
  let prisma: MockPrisma
  let token: string

  beforeEach(async () => {
    const result = await buildSearchApp()
    app = result.app
    prisma = result.prisma
    token = getTestToken(app, { userId: USER_ID, email: 'test@test.com' })
  })

  describe('GET /search', () => {
    it('should return items and contributions for admin', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
      prisma.item.findMany.mockResolvedValue([
        { id: 'item-1', title: 'Test item', type: 'NOTE', status: null, spaceId: 's1', createdAt: new Date(), description: 'Some desc', space: { name: 'Space 1' } },
      ])
      prisma.item.count.mockResolvedValue(1)
      prisma.contribution.findMany.mockResolvedValue([
        { id: 'c1', content: '<p>Test content</p>', createdAt: new Date(), author: { name: 'Author' }, item: { id: 'item-1', title: 'Item', spaceId: 's1', space: { name: 'Space 1' } } },
      ])
      prisma.contribution.count.mockResolvedValue(1)

      const res = await app.inject({
        method: 'GET', url: '/search?q=test',
        headers: { authorization: `Bearer ${token}`, 'x-admin-mode': 'true' },
      })

      expect(res.statusCode).toBe(200)
      const body = res.json()
      expect(body.items).toHaveLength(1)
      expect(body.contributions).toHaveLength(1)
      expect(body.totalItems).toBe(1)
      expect(body.totalContributions).toBe(1)
    })

    it('should filter by space membership for regular user', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })
      prisma.spaceMembership.findMany.mockResolvedValue([{ spaceId: 's1' }])
      prisma.item.findMany.mockResolvedValue([])
      prisma.item.count.mockResolvedValue(0)
      prisma.contribution.findMany.mockResolvedValue([])
      prisma.contribution.count.mockResolvedValue(0)

      await app.inject({
        method: 'GET', url: '/search?q=test',
        headers: { authorization: `Bearer ${token}` },
      })

      // Check that item query includes space filter
      const itemWhere = prisma.item.findMany.mock.calls[0][0].where
      expect(itemWhere.spaceId).toEqual({ in: ['s1'] })
    })

    // Règle Thomas 2026-10-12 : hors mode admin, un admin global cherche comme un utilisateur normal
    it('should filter by space membership for an admin without admin mode', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
      prisma.spaceMembership.findMany.mockResolvedValue([{ spaceId: 's1' }])
      prisma.item.findMany.mockResolvedValue([])
      prisma.item.count.mockResolvedValue(0)
      prisma.contribution.findMany.mockResolvedValue([])
      prisma.contribution.count.mockResolvedValue(0)

      await app.inject({
        method: 'GET', url: '/search?q=test',
        headers: { authorization: `Bearer ${token}` },
      })

      expect(prisma.item.findMany.mock.calls[0][0].where.spaceId).toEqual({ in: ['s1'] })
    })

    it('should return empty for user with no spaces', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })
      prisma.spaceMembership.findMany.mockResolvedValue([])

      const res = await app.inject({
        method: 'GET', url: '/search?q=test',
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(200)
      const body = res.json()
      expect(body.items).toHaveLength(0)
      expect(body.contributions).toHaveLength(0)
    })

    it('should return 400 for query shorter than 2 chars', async () => {
      const res = await app.inject({
        method: 'GET', url: '/search?q=a',
        headers: { authorization: `Bearer ${token}` },
      })
      expect(res.statusCode).toBe(400)
    })

    it('should return 400 for empty query', async () => {
      const res = await app.inject({
        method: 'GET', url: '/search',
        headers: { authorization: `Bearer ${token}` },
      })
      expect(res.statusCode).toBe(400)
    })

    it('should strip HTML from contribution content', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
      prisma.item.findMany.mockResolvedValue([])
      prisma.item.count.mockResolvedValue(0)
      prisma.contribution.findMany.mockResolvedValue([
        { id: 'c1', content: '<p>Hello <b>world</b></p>', createdAt: new Date(), author: { name: 'A' }, item: { id: 'i1', title: 'I', spaceId: 's1', space: { name: 'S1' } } },
      ])
      prisma.contribution.count.mockResolvedValue(1)

      const res = await app.inject({
        method: 'GET', url: '/search?q=hello',
        headers: { authorization: `Bearer ${token}`, 'x-admin-mode': 'true' },
      })

      const body = res.json()
      expect(body.contributions[0].content).toBe('Hello world')
    })

    it('should support pagination', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
      prisma.item.findMany.mockResolvedValue([])
      prisma.item.count.mockResolvedValue(0)
      prisma.contribution.findMany.mockResolvedValue([])
      prisma.contribution.count.mockResolvedValue(0)

      await app.inject({
        method: 'GET', url: '/search?q=test&page=2&pageSize=5',
        headers: { authorization: `Bearer ${token}`, 'x-admin-mode': 'true' },
      })

      const itemArgs = prisma.item.findMany.mock.calls[0][0]
      expect(itemArgs.skip).toBe(5)  // (2-1) * 5
      expect(itemArgs.take).toBe(5)
    })

    // Route en optionalAuthenticate : un anonyme reçoit des résultats vides
    it('should return empty results for anonymous', async () => {
      const res = await app.inject({ method: 'GET', url: '/search?q=test' })
      expect(res.statusCode).toBe(200)
      expect(res.json().items).toHaveLength(0)
      expect(res.json().totalItems).toBe(0)
    })
  })

  // Portée : espace (+ sous-espaces) ou communauté, appliquée aux items ET aux utilisateurs
  describe('GET /search/advanced — portée', () => {
    beforeEach(() => {
      prisma.item.findMany.mockResolvedValue([])
      prisma.item.count.mockResolvedValue(0)
      prisma.user.findMany.mockResolvedValue([])
      prisma.user.count.mockResolvedValue(0)
    })

    it('spaceId inclut les sous-espaces, bornés aux espaces accessibles', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })
      prisma.spaceMembership.findMany.mockResolvedValue([{ spaceId: 's1' }, { spaceId: 's1a' }])
      // s1 → s1a, s1b (s1b non accessible) ; s1a → s1a1 (non accessible) ; fin
      prisma.space.findMany.mockImplementation(async ({ where }: any) => {
        if (where.parentId?.in) {
          if (where.parentId.in.includes('s1')) return [{ id: 's1a' }, { id: 's1b' }]
          if (where.parentId.in.includes('s1a')) return [{ id: 's1a1' }]
          return []
        }
        if (where.id?.in) return where.id.in.map((id: string) => ({ id, parentId: null, visibility: null, communityId: null }))
        return [] // espaces des communautés non privées : aucun
      })

      await app.inject({
        method: 'GET', url: '/search/advanced?q=test&types=items,users&spaceId=s1',
        headers: { authorization: `Bearer ${token}` },
      })

      expect(prisma.item.findMany.mock.calls[0][0].where.spaceId).toEqual({ in: ['s1', 's1a'] })
      expect(prisma.user.findMany.mock.calls[0][0].where.memberships).toEqual({ some: { spaceId: { in: ['s1', 's1a'] } } })
    })

    it('communityId restreint les utilisateurs aux membres de la communauté', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })

      await app.inject({
        method: 'GET', url: '/search/advanced?q=test&types=items,users&communityId=c1',
        headers: { authorization: `Bearer ${token}`, 'x-admin-mode': 'true' },
      })

      expect(prisma.item.findMany.mock.calls[0][0].where.space).toEqual({ communityId: 'c1' })
      expect(prisma.user.findMany.mock.calls[0][0].where.communityMemberships).toEqual({ some: { communityId: 'c1' } })
    })

    it("communauté privée dont on n'est pas membre : aucun membre révélé", async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })
      prisma.spaceMembership.findMany.mockResolvedValue([])
      prisma.communityMembership.findFirst.mockResolvedValue(null)
      prisma.community.findFirst.mockResolvedValue(null)

      const res = await app.inject({
        method: 'GET', url: '/search/advanced?q=test&types=users&communityId=c-private',
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.json().users).toEqual([])
      expect(res.json().totals.users).toBe(0)
      expect(prisma.user.findMany).not.toHaveBeenCalled()
    })

    it('sans portée : utilisateurs non filtrés', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })

      await app.inject({
        method: 'GET', url: '/search/advanced?q=test&types=users',
        headers: { authorization: `Bearer ${token}`, 'x-admin-mode': 'true' },
      })

      const where = prisma.user.findMany.mock.calls[0][0].where
      expect(where.memberships).toBeUndefined()
      expect(where.communityMemberships).toBeUndefined()
    })
  })

  // Spec SPOK « Recherche [SearchPage] » + fuite anonyme corrigée le 2026-10-14
  describe('GET /search/advanced — périmètre lisible, filtres, 1 caractère', () => {
    // Communauté c1 OUVERTE : « priv » est privé, « sub » hérite de « priv » (donc privé), « open » est ouvert
    function mockPublicCommunity() {
      prisma.community.findMany.mockResolvedValue([{ id: 'c1', visibility: 'OPEN' }])
      const rows: Record<string, any> = {
        priv: { id: 'priv', parentId: null, visibility: 'PRIVATE', communityId: 'c1' },
        sub: { id: 'sub', parentId: 'priv', visibility: null, communityId: 'c1' },
        open: { id: 'open', parentId: null, visibility: null, communityId: 'c1' },
      }
      prisma.space.findMany.mockImplementation(async ({ where }: any) => {
        if (where.id?.in) return where.id.in.map((id: string) => rows[id]).filter(Boolean)
        if (where.type === 'GROUP') return [{ id: 'priv' }, { id: 'sub' }, { id: 'open' }]
        return []
      })
    }

    it('anonyme : un sous-espace héritant d\'un parent privé n\'est pas cherché', async () => {
      mockPublicCommunity()
      const res = await app.inject({ method: 'GET', url: '/search/advanced?q=test&types=items' })
      expect(res.statusCode).toBe(200)
      expect(prisma.item.findMany.mock.calls[0][0].where.spaceId).toEqual({ in: ['open'] })
    })

    it('connecté : trouve un espace ouvert d\'une communauté publique dont il n\'est pas membre', async () => {
      mockPublicCommunity()
      prisma.spaceMembership.findMany.mockResolvedValue([])
      prisma.communityMembership.findMany.mockResolvedValue([])
      await app.inject({ method: 'GET', url: '/search/advanced?q=test&types=items', headers: { authorization: `Bearer ${token}` } })
      expect(prisma.item.findMany.mock.calls[0][0].where.spaceId).toEqual({ in: ['open'] })
    })

    it('filtres d\'items : contributions filtrées via leur item, sections communautés/espaces/utilisateurs omises', async () => {
      mockPublicCommunity()
      const res = await app.inject({
        method: 'GET', url: '/search/advanced?q=test&itemType=TASK&itemStatus=todo',
        headers: { authorization: `Bearer ${token}` },
      })
      expect(res.json().itemFiltersActive).toBe(true)
      expect(prisma.contribution.findMany.mock.calls[0][0].where.item).toMatchObject({ type: 'TASK', status: 'todo' })
      expect(prisma.community.count).not.toHaveBeenCalled()
      expect(prisma.space.count).not.toHaveBeenCalled()
      expect(prisma.user.findMany).not.toHaveBeenCalled()
    })

    it('sans mot ni filtre d\'item : 400', async () => {
      const res = await app.inject({ method: 'GET', url: '/search/advanced?spaceId=open', headers: { authorization: `Bearer ${token}` } })
      expect(res.statusCode).toBe(400)
      expect(prisma.item.findMany).not.toHaveBeenCalled()
    })

    it('filtres seuls (tag sans mot) : items filtrés sans condition de texte, contributions non cherchées', async () => {
      mockPublicCommunity()
      const res = await app.inject({
        method: 'GET', url: '/search/advanced?tagIds=bug',
        headers: { authorization: `Bearer ${token}` },
      })
      expect(res.statusCode).toBe(200)
      const where = prisma.item.findMany.mock.calls[0][0].where
      expect(where.AND).toEqual([])
      expect(where.tags).toEqual({ some: { tag: { OR: [{ id: { in: ['bug'] } }, { name: { in: ['bug'] } }] } } })
      expect(prisma.contribution.findMany).not.toHaveBeenCalled()
    })

    it('filtre Contenu : au moins un contenu de la sorte, ajouté aux mots sans les écraser, contributions via leur item', async () => {
      mockPublicCommunity()
      const res = await app.inject({
        method: 'GET', url: '/search/advanced?q=plan&contentKind=DIAGRAM',
        headers: { authorization: `Bearer ${token}` },
      })
      expect(res.json().itemFiltersActive).toBe(true)
      const where = prisma.item.findMany.mock.calls[0][0].where
      expect(where.AND).toHaveLength(2)
      expect(where.AND[1]).toEqual({ contents: { some: { kind: 'DIAGRAM' } } })
      expect(prisma.contribution.findMany.mock.calls[0][0].where.item).toMatchObject({ contents: { some: { kind: 'DIAGRAM' } } })
    })

    it('filtre Contenu seul : lance la recherche ; sorte inconnue ignorée (400 sans mot)', async () => {
      mockPublicCommunity()
      const ok = await app.inject({ method: 'GET', url: '/search/advanced?contentKind=FILE', headers: { authorization: `Bearer ${token}` } })
      expect(ok.statusCode).toBe(200)
      expect(prisma.item.findMany.mock.calls[0][0].where.AND).toEqual([{ contents: { some: { kind: 'FILE' } } }])
      const bad = await app.inject({ method: 'GET', url: '/search/advanced?contentKind=NOPE', headers: { authorization: `Bearer ${token}` } })
      expect(bad.statusCode).toBe(400)
    })

    it('catégorie Contenus : colonnes des contenus, périmètre et filtres via l\'élément, sorte du filtre Contenu, xml jamais renvoyé', async () => {
      mockPublicCommunity()
      prisma.itemContent.findMany.mockResolvedValue([{
        id: 'k1', kind: 'DIAGRAM', name: 'Flux', url: null, value: null, excerpt: null, xml: '<mxfile/>', createdAt: new Date(),
        item: { id: 'i1', title: 'Projet', type: 'TASK', spaceId: 'open', space: { name: 'Ouvert', community: { name: 'C1' } } },
      }])
      prisma.itemContent.count.mockResolvedValue(1)
      const res = await app.inject({
        method: 'GET', url: '/search/advanced?q=flux&types=contents&contentKind=DIAGRAM&itemType=TASK',
        headers: { authorization: `Bearer ${token}` },
      })
      expect(res.statusCode).toBe(200)
      const where = prisma.itemContent.findMany.mock.calls[0][0].where
      expect(where.kind).toBe('DIAGRAM')
      expect(where.item).toMatchObject({ spaceId: { in: ['open'] }, type: 'TASK' })
      expect(JSON.stringify(where.AND)).toContain('"xml"')
      const body = res.json()
      expect(body.totals.contents).toBe(1)
      expect(body.contents[0]).toMatchObject({ kind: 'DIAGRAM', name: 'Flux', itemId: 'i1', itemTitle: 'Projet', spaceName: 'Ouvert' })
      expect(body.contents[0]).not.toHaveProperty('xml')
    })

    it('filtre Contenu seul : contenus listés sans mot, sans condition de texte', async () => {
      mockPublicCommunity()
      await app.inject({ method: 'GET', url: '/search/advanced?contentKind=LINK', headers: { authorization: `Bearer ${token}` } })
      const where = prisma.itemContent.findMany.mock.calls[0][0].where
      expect(where.AND).toEqual([])
      expect(where.kind).toBe('LINK')
    })

    it('accepte 1 caractère, 10 résultats par page par défaut', async () => {
      mockPublicCommunity()
      const res = await app.inject({ method: 'GET', url: '/search/advanced?q=a&types=items', headers: { authorization: `Bearer ${token}` } })
      expect(res.statusCode).toBe(200)
      expect(res.json().pagination.pageSize).toBe(10)
      expect(prisma.item.findMany.mock.calls[0][0].take).toBe(10)
    })
  })

  // Filtre Tag sans espace choisi (2026-12-10)
  describe('GET /search/tags', () => {
    it('anonyme : liste vide, aucune requête de tags', async () => {
      const res = await app.inject({ method: 'GET', url: '/search/tags' })
      expect(res.json()).toEqual([])
      expect(prisma.tag.findMany).not.toHaveBeenCalled()
    })

    it('connecté : noms dédoublonnés des tags posés dans ses espaces lisibles, restreints à la communauté', async () => {
      prisma.spaceMembership.findMany.mockResolvedValue([{ spaceId: 's1' }])
      prisma.communityMembership.findMany.mockResolvedValue([])
      prisma.space.findMany.mockImplementation(async ({ where }: any) =>
        where.id?.in ? where.id.in.map((id: string) => ({ id, parentId: null, visibility: null, communityId: 'c1' })) : [])
      prisma.tag.findMany.mockResolvedValue([{ name: 'bug' }, { name: 'bug' }, { name: 'config' }])

      const res = await app.inject({ method: 'GET', url: '/search/tags?communityId=c1', headers: { authorization: `Bearer ${token}` } })

      expect(res.json()).toEqual(['bug', 'config'])
      expect(prisma.tag.findMany.mock.calls[0][0].where).toEqual({
        items: { some: { item: { spaceId: { in: ['s1'] }, space: { communityId: 'c1' } } } },
      })
    })
  })

  // Qui trouve qui, sur quelles colonnes (décision Thomas 2026-11-06)
  describe('GET /search/advanced — section utilisateurs', () => {
    const adminRow = {
      id: 'u2', name: 'Alice', email: 'alice@secret.fr', avatarUrl: null, globalRole: 'ADMIN',
      _count: { communityMemberships: 2, memberships: 3 },
    }
    const asUser = () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })
      prisma.spaceMembership.findMany.mockResolvedValue([{ spaceId: 's1' }])
      prisma.communityMembership.findMany.mockResolvedValue([{ communityId: 'c1' }])
      prisma.space.findMany.mockResolvedValue([])
      prisma.community.findMany.mockResolvedValue([])
      prisma.user.findMany.mockResolvedValue([{ id: 'u2', name: 'Alice', avatarUrl: null }])
      prisma.user.count.mockResolvedValue(1)
    }
    const auth = () => ({ authorization: `Bearer ${token}` })
    const lastUserWhere = () => prisma.user.findMany.mock.calls.at(-1)![0].where

    it.each(['', '&communityId=c1', '&spaceId=s1'])('anonyme : aucun utilisateur, aucune requête (portée « %s »)', async (scope) => {
      prisma.space.findMany.mockResolvedValue([])
      prisma.community.findFirst.mockResolvedValue({ id: 'c1' })

      const res = await app.inject({ method: 'GET', url: `/search/advanced?q=a&types=users${scope}` })

      expect(res.statusCode).toBe(200)
      expect(res.json().users).toEqual([])
      expect(res.json().totals.users).toBe(0)
      expect(prisma.user.findMany).not.toHaveBeenCalled()
      expect(prisma.user.count).not.toHaveBeenCalled()
    })

    it('connecté sans portée : soi-même et les personnes partageant un espace ou une communauté, comptes actifs', async () => {
      asUser()

      await app.inject({ method: 'GET', url: '/search/advanced?q=a&types=users', headers: auth() })

      const where = lastUserWhere()
      expect(where.OR).toEqual([
        { id: USER_ID },
        { memberships: { some: { spaceId: { in: ['s1'] } } } },
        { communityMemberships: { some: { communityId: { in: ['c1'] } } } },
      ])
      expect(where.disabledAt).toBeNull()
      expect(prisma.user.count.mock.calls.at(-1)![0].where).toEqual(where)
    })

    it('connecté : e-mail jamais cherché, mots exclus compris, jamais lu ni renvoyé', async () => {
      asUser()

      const res = await app.inject({ method: 'GET', url: '/search/advanced?q=alice%20gmail&not=gmail&types=users', headers: auth() })

      expect(JSON.stringify(lastUserWhere())).not.toContain('email')
      const { select } = prisma.user.findMany.mock.calls.at(-1)![0]
      expect(Object.keys(select).sort()).toEqual(['avatarUrl', 'id', 'name'])
      expect(res.json().users).toEqual([{ id: 'u2', name: 'Alice', avatarUrl: null }])
    })

    it('connecté, réponse réduite même si la base renvoie plus de champs', async () => {
      asUser()
      prisma.user.findMany.mockResolvedValue([adminRow])

      const res = await app.inject({ method: 'GET', url: '/search/advanced?q=a&types=users', headers: auth() })

      expect(res.json().users).toEqual([{ id: 'u2', name: 'Alice', avatarUrl: null }])
    })

    it('connecté, portée communauté lisible : ses membres, nom seul, sans filtre de voisinage', async () => {
      asUser()
      prisma.communityMembership.findFirst.mockResolvedValue(null)
      prisma.community.findFirst.mockResolvedValue({ id: 'c-public' })

      await app.inject({ method: 'GET', url: '/search/advanced?q=a&types=users&communityId=c-public', headers: auth() })

      const where = lastUserWhere()
      expect(where.communityMemberships).toEqual({ some: { communityId: 'c-public' } })
      expect(where.OR).toBeUndefined()
      expect(where.disabledAt).toBeNull()
      expect(JSON.stringify(where)).not.toContain('email')
    })

    it('admin hors mode admin : mêmes règles qu\'un connecté', async () => {
      asUser()
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })

      const res = await app.inject({ method: 'GET', url: '/search/advanced?q=a&types=users', headers: auth() })

      expect(lastUserWhere().OR).toBeDefined()
      expect(JSON.stringify(lastUserWhere())).not.toContain('email')
      expect(res.json().users[0].email).toBeUndefined()
    })

    it('admin en mode admin : tous, nom et e-mail, comptes désactivés compris, réponse complète', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
      prisma.user.findMany.mockResolvedValue([adminRow])
      prisma.user.count.mockResolvedValue(1)

      const res = await app.inject({
        method: 'GET', url: '/search/advanced?q=secret&types=users',
        headers: { ...auth(), 'x-admin-mode': 'true' },
      })

      const where = lastUserWhere()
      expect(where.AND[0].OR).toContainEqual({ email: { contains: 'secret', mode: 'insensitive' } })
      expect(where.OR).toBeUndefined()
      expect(where.disabledAt).toBeUndefined()
      expect(res.json().users).toEqual([{
        id: 'u2', name: 'Alice', email: 'alice@secret.fr', avatarUrl: null, globalRole: 'ADMIN', communityCount: 2, spaceCount: 3,
      }])
    })
  })

  describe('GET /search/advanced — présence des mots', () => {
    const contains = (text: string) => ({ contains: text, mode: 'insensitive' })

    it('applique les modes des mots à toutes les sections, any et not répétables', async () => {
      prisma.community.findMany.mockResolvedValue([])
      prisma.space.findMany.mockResolvedValue([])
      prisma.communityMembership.findMany.mockResolvedValue([])
      prisma.spaceMembership.findMany.mockResolvedValue([])
      const res = await app.inject({
        method: 'GET', url: '/search/advanced?q=plan%20projet%20budget%20taxe&any=projet&any=budget&not=taxe',
        headers: { authorization: `Bearer ${token}` },
      })
      expect(res.statusCode).toBe(200)

      const itemAnd = prisma.item.findMany.mock.calls[0][0].where.AND
      expect(itemAnd[0].OR).toContainEqual({ title: contains('plan') })
      expect(itemAnd[1].OR).toContainEqual({ title: contains('projet') })
      expect(itemAnd[1].OR).not.toContainEqual({ url: contains('budget') }) // plus de champ url (lot 4)
      expect(itemAnd).toContainEqual({ NOT: { title: contains('taxe') } })
      expect(itemAnd).toContainEqual({ OR: [{ description: null }, { NOT: { description: contains('taxe') } }] })

      expect(prisma.contribution.findMany.mock.calls[0][0].where.AND).toContainEqual({ NOT: { content: contains('taxe') } })
      expect(prisma.user.findMany.mock.calls[0][0].where.AND).toContainEqual({ NOT: { name: contains('taxe') } })
    })

    it('communautés : le filtre de texte reste en plus du périmètre d\'accès', async () => {
      prisma.community.findMany.mockResolvedValue([])
      prisma.space.findMany.mockResolvedValue([])
      prisma.communityMembership.findMany.mockResolvedValue([{ communityId: 'c1' }])
      prisma.spaceMembership.findMany.mockResolvedValue([])
      await app.inject({
        method: 'GET', url: '/search/advanced?q=plan&types=communities',
        headers: { authorization: `Bearer ${token}` },
      })
      const where = prisma.community.findMany.mock.calls.at(-1)![0].where
      expect(where.OR).toEqual([{ id: { in: ['c1'] } }, { visibility: { not: 'PRIVATE' } }])
      expect(where.AND[0].OR).toContainEqual({ name: contains('plan') })
    })
  })
})
