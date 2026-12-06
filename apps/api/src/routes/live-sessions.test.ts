/* TNR des routes /live-sessions : création (PREPARED, OWNER communauté), accès (membres du parent), démarrage,
 * préparation (ajout/retrait/ordre), affichage (direct ou depuis la préparation), révélation des sous-items, fin,
 * compte-rendu (/end le génère sans bloquer la clôture, /:id/report animateur + séance terminée ; liveReport mocké),
 * mode admin (tous les droits sur toutes les séances : une vérification par garde contournée). */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import Fastify, { FastifyInstance } from 'fastify'
import sensible from '@fastify/sensible'
import { createMockPrisma, getTestToken, MockPrisma } from '../test/helpers.js'
import { jwtPlugin } from '../plugins/jwt.js'

vi.mock('../utils/sessionCopy.js', () => ({
  SessionCopyError: class extends Error { code = 'NOT_FOUND' },
  copyItemToSession: vi.fn(async () => ({ item: { id: 'copy-1', title: 'Budget', tags: [] }, children: [], reused: false })),
  revealChildInSession: vi.fn(async () => ({ id: 'copy-c1', title: 'Ligne', parentId: 'copy-1', tags: [] })),
  publishReserved: vi.fn(async () => ({ item: { id: 'copy-1', title: 'Budget', description: '<p>publiée</p>', tags: [] }, children: [] })),
  cloneSessionCopies: vi.fn(async () => 0),
  LIVE_ITEM_INCLUDE: { tags: { include: { tag: true } }, contents: { select: { id: true } } },
}))

const invites = vi.hoisted(() => ({
  listInviteCandidates: vi.fn(async () => [{ userId: 'a', name: 'Alice', email: 'a@x' }]),
  assertInvitable: vi.fn(async () => null as string | null),
  addInvitees: vi.fn(async (_p: any, _s: any, ids: string[]) => ids),
  removeInvitee: vi.fn(async () => true),
  listInvitees: vi.fn(async () => []),
}))
vi.mock('../utils/liveInvites.js', () => invites)

const report = vi.hoisted(() => ({ generateLiveReport: vi.fn(async () => 'note-1') }))
vi.mock('../utils/liveReport.js', () => report)

import { liveSessionsRoutes } from './live-sessions.js'

const USER = 'test-user-id'
const session = { id: 'ls-1', spaceId: 'sess-space', parentSpaceId: 'parent', hostId: USER, status: 'LIVE',
  controllerId: null, currentEntryId: null, startedAt: new Date(), endedAt: null,
  space: { name: '2026-10-10' } }

async function build() {
  const app = Fastify({ logger: false })
  const prisma = createMockPrisma()
  app.setErrorHandler((error, _r, reply) => reply.status((error as any).statusCode ?? 500).send({ message: error.message }))
  await app.register(sensible)
  app.decorate('prisma', prisma as any)
  await app.register(jwtPlugin)
  await app.register(liveSessionsRoutes, { prefix: '/live-sessions' })
  await app.ready()
  return { app, prisma }
}

describe('/live-sessions', () => {
  let app: FastifyInstance; let prisma: MockPrisma
  const auth = () => ({ authorization: `Bearer ${getTestToken(app)}` })
  beforeEach(async () => {
    ({ app, prisma } = await build())
    prisma.user.findUnique.mockResolvedValue({ id: USER, name: 'Thomas', avatarUrl: null, globalRole: 'USER' })
    prisma.space.findUnique.mockResolvedValue({ id: 'parent', name: 'Comité', type: 'GROUP', communityId: 'c1', parentId: null, visibility: null })
  })

  it('création refusée si pas OWNER de la communauté', async () => {
    prisma.communityMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
    const res = await app.inject({ method: 'POST', url: '/live-sessions', headers: auth(), payload: { parentSpaceId: 'parent' } })
    expect(res.statusCode).toBe(403)
  })

  it('création refusée hors communauté', async () => {
    prisma.space.findUnique.mockResolvedValue({ id: 'parent', type: 'PERSONAL', communityId: null })
    const res = await app.inject({ method: 'POST', url: '/live-sessions', headers: auth(), payload: { parentSpaceId: 'parent' } })
    expect(res.statusCode).toBe(400)
  })

  it('création par OWNER : sous-espace PRIVATE daté + rôle HOST', async () => {
    prisma.communityMembership.findUnique.mockResolvedValue({ role: 'OWNER' })
    prisma.space.create.mockResolvedValue({ id: 'sess-space', name: '2026-10-10' })
    prisma.liveSession.create.mockResolvedValue(session)
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, roles: [{ userId: USER, role: 'HOST', user: { id: USER, name: 'Thomas', avatarUrl: null } }], entries: [] })
    const res = await app.inject({ method: 'POST', url: '/live-sessions', headers: auth(), payload: { parentSpaceId: 'parent' } })
    expect(res.statusCode).toBe(201)
    const data = prisma.space.create.mock.calls[0][0].data
    expect(data).toMatchObject({ type: 'GROUP', parentId: 'parent', communityId: 'c1', visibility: 'PRIVATE' })
    expect(data.name).toMatch(/^Séance \d{4}-\d{2}-\d{2}$/)
    expect(prisma.liveSession.create.mock.calls[0][0].data.roles.create).toEqual({ userId: USER, role: 'HOST' })
    expect(prisma.liveSession.create.mock.calls[0][0].data.status ?? 'PREPARED').toBe('PREPARED')
    expect(res.json().myRole).toBe('HOST')
    expect(prisma.liveSessionAgendaItem.createMany).not.toHaveBeenCalled()
  })

  describe('création avec préparation initiale (éléments de l\'espace parent)', () => {
    beforeEach(() => {
      prisma.communityMembership.findUnique.mockResolvedValue({ role: 'OWNER' })
      prisma.space.create.mockResolvedValue({ id: 'sess-space', name: '2026-10-11' })
      prisma.liveSession.create.mockResolvedValue({ ...session, status: 'PREPARED' })
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'PREPARED', roles: [{ userId: USER, role: 'HOST', user: { id: USER, name: 'Thomas', avatarUrl: null } }], entries: [] })
      // Accès à l'espace parent (membre direct) : requis pour une préparation initiale
      prisma.spaceMembership.findUnique.mockResolvedValue({ userId: USER, spaceId: 'parent', role: 'OWNER' })
    })

    it("remplit la préparation dans l'ordre demandé, sous-éléments juste après leur parent", async () => {
      prisma.item.findMany.mockImplementation(async (args: any) => {
        if (args.where.id) return [{ id: 'B', title: 'Bilan' }, { id: 'A', title: 'Accueil' }]
        return [{ id: 'A2', title: 'A deux', parentId: 'A' }, { id: 'A1', title: 'A un', parentId: 'A' }].sort(() => 0)
      })
      const res = await app.inject({
        method: 'POST', url: '/live-sessions', headers: auth(),
        payload: { parentSpaceId: 'parent', agenda: [{ sourceItemId: 'A', includeChildren: true }, { sourceItemId: 'B' }] },
      })
      expect(res.statusCode).toBe(201)
      // Seuls les éléments de l'espace parent sont recherchés
      expect(prisma.item.findMany.mock.calls[0][0].where).toMatchObject({ id: { in: ['A', 'B'] }, spaceId: 'parent' })
      const rows = prisma.liveSessionAgendaItem.createMany.mock.calls[0][0].data
      expect(rows.map((r: any) => [r.sourceItemId, r.position])).toEqual([['A', 0], ['A2', 1], ['A1', 2], ['B', 3]])
      expect(rows[0]).toMatchObject({ sessionId: 'ls-1', presenterId: USER, sourceSpaceId: 'parent', title: 'Accueil' })
      expect(rows[0].hiddenContentIds).toBeUndefined()
    })

    it('« Tout verrouiller » à la création : lignes créées sans description ni contenu diffusés', async () => {
      prisma.item.findMany.mockImplementation(async (args: any) => (args.where.id ? [{ id: 'B', title: 'Bilan' }] : []))
      await app.inject({
        method: 'POST', url: '/live-sessions', headers: auth(),
        payload: { parentSpaceId: 'parent', agenda: [{ sourceItemId: 'B' }], lockAll: true },
      })
      expect(prisma.liveSessionAgendaItem.createMany.mock.calls[0][0].data[0]).toMatchObject({ sourceItemId: 'B', shareDescription: false, hiddenContentIds: ['*'] })
    })

    it("refuse un élément qui n'appartient pas à l'espace parent, sans rien créer", async () => {
      prisma.item.findMany.mockResolvedValue([{ id: 'A', title: 'Accueil' }])
      const res = await app.inject({
        method: 'POST', url: '/live-sessions', headers: auth(),
        payload: { parentSpaceId: 'parent', agenda: [{ sourceItemId: 'A' }, { sourceItemId: 'ailleurs' }] },
      })
      expect(res.statusCode).toBe(400)
      expect(prisma.space.create).not.toHaveBeenCalled()
      expect(prisma.liveSessionAgendaItem.createMany).not.toHaveBeenCalled()
    })

    // Règle 2026-10-12 : le propriétaire de la communauté est OWNER dans tous ses espaces, privés compris
    it("autorise une préparation initiale à un OWNER de communauté non membre de l'espace parent (privé)", async () => {
      prisma.spaceMembership.findUnique.mockResolvedValue(null)
      prisma.space.findUnique.mockResolvedValue({ id: 'parent', name: 'Comité', type: 'GROUP', communityId: 'c1', parentId: null, visibility: 'PRIVATE', community: { visibility: 'PRIVATE', isPublic: false } })
      prisma.item.findMany.mockResolvedValue([{ id: 'A', title: 'Secret' }])
      const res = await app.inject({
        method: 'POST', url: '/live-sessions', headers: auth(),
        payload: { parentSpaceId: 'parent', agenda: [{ sourceItemId: 'A' }] },
      })
      expect(res.statusCode).toBe(201)
      expect(prisma.item.findMany).toHaveBeenCalled()
    })

    it('liste vide : séance créée sans préparation', async () => {
      const res = await app.inject({ method: 'POST', url: '/live-sessions', headers: auth(), payload: { parentSpaceId: 'parent', agenda: [] } })
      expect(res.statusCode).toBe(201)
      expect(prisma.liveSessionAgendaItem.createMany).not.toHaveBeenCalled()
    })
  })

  it('join refusé à un non-membre du parent', async () => {
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other' })
    prisma.spaceMembership.findUnique.mockResolvedValue(null)
    prisma.space.findUnique.mockResolvedValue({ id: 'parent', communityId: 'c1', community: { visibility: 'PRIVATE', isPublic: false } })
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/join', headers: auth() })
    expect(res.statusCode).toBe(403)
  })

  it('join par un membre du parent : membership MEMBER dans l\'espace de séance + entrée JOIN', async () => {
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other', roles: [], entries: [] })
    prisma.spaceMembership.findUnique.mockImplementation(async ({ where }: any) =>
      where.userId_spaceId.spaceId === 'parent' ? { role: 'MEMBER' } : null)
    prisma.liveSessionEntry.create.mockResolvedValue({ id: 'e1', kind: 'JOIN', createdAt: new Date(), userId: USER, itemId: null, itemTitle: null, user: { id: USER, name: 'Thomas', avatarUrl: null } })
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/join', headers: auth() })
    expect(res.statusCode).toBe(200)
    expect(prisma.spaceMembership.create).toHaveBeenCalledWith({ data: { userId: USER, spaceId: 'sess-space', role: 'MEMBER' } })
  })

  it('display refusé à un simple participant', async () => {
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other' })
    prisma.liveSessionRole.findUnique.mockResolvedValue(null)
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/display', headers: auth(), payload: { sourceSpaceId: 'src', sourceItemId: 'i1' } })
    expect(res.statusCode).toBe(403)
  })

  it('display refusé si le présentateur n\'a pas accès à la source', async () => {
    prisma.liveSession.findUnique.mockResolvedValue(session)
    prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
    prisma.spaceMembership.findUnique.mockResolvedValue(null)
    prisma.space.findUnique.mockResolvedValue({ id: 'src', communityId: null })
    prisma.item.findUnique.mockResolvedValue({ id: 'i1', spaceId: 'src', title: 'Budget' })
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/display', headers: auth(), payload: { sourceSpaceId: 'src', sourceItemId: 'i1' } })
    expect(res.statusCode).toBe(404)
  })

  it('display : entrée DISPLAY + currentEntryId = dernier affichage', async () => {
    prisma.liveSession.findUnique.mockResolvedValue(session)
    prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
    prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
    prisma.item.findUnique.mockResolvedValue({ id: 'i1', spaceId: 'src', title: 'Budget' })
    prisma.liveSessionEntry.create.mockResolvedValue({ id: 'e2', kind: 'DISPLAY', createdAt: new Date(), userId: USER, itemId: 'copy-1', itemTitle: 'Budget', user: { id: USER, name: 'Thomas', avatarUrl: null } })
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/display', headers: auth(), payload: { sourceSpaceId: 'src', sourceItemId: 'i1' } })
    expect(res.statusCode).toBe(200)
    expect(prisma.liveSession.update).toHaveBeenCalledWith({ where: { id: 'ls-1' }, data: { currentEntryId: 'e2' } })
  })

  it('display sur séance ENDED → 409', async () => {
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'ENDED' })
    prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/display', headers: auth(), payload: { sourceSpaceId: 'src', sourceItemId: 'i1' } })
    expect(res.statusCode).toBe(409)
  })

  it('end réservé au host', async () => {
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other' })
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/end', headers: auth() })
    expect(res.statusCode).toBe(403)
  })

  it('end : génère le compte-rendu et renvoie son id', async () => {
    prisma.liveSession.findUnique.mockResolvedValue(session)
    report.generateLiveReport.mockResolvedValueOnce('note-1')
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/end', headers: auth() })
    expect(res.statusCode).toBe(200)
    expect(prisma.liveSession.update.mock.calls[0][0].data.status).toBe('ENDED')
    expect(report.generateLiveReport).toHaveBeenCalledWith(prisma, 'ls-1', USER)
    expect(res.json().reportItemId).toBe('note-1')
  })

  it('end : un échec du compte-rendu n\'empêche pas la clôture', async () => {
    prisma.liveSession.findUnique.mockResolvedValue(session)
    report.generateLiveReport.mockRejectedValueOnce(new Error('boom'))
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/end', headers: auth() })
    expect(res.statusCode).toBe(200)
    expect(res.json().reportItemId).toBeNull()
  })

  it('report : animateur seul, séance terminée seulement', async () => {
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other', status: 'ENDED' })
    expect((await app.inject({ method: 'POST', url: '/live-sessions/ls-1/report', headers: auth() })).statusCode).toBe(403)
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'LIVE' })
    expect((await app.inject({ method: 'POST', url: '/live-sessions/ls-1/report', headers: auth() })).statusCode).toBe(409)
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'ENDED' })
    report.generateLiveReport.mockResolvedValueOnce('note-2')
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/report', headers: auth() })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ reportItemId: 'note-2' })
  })

  it('presenters : refuse un utilisateur non membre du parent', async () => {
    prisma.liveSession.findUnique.mockResolvedValue(session)
    prisma.spaceMembership.findUnique.mockResolvedValue(null)
    prisma.space.findUnique.mockResolvedValue({ id: 'parent', communityId: 'c1', community: { visibility: 'PRIVATE', isPublic: false } })
    const res = await app.inject({ method: 'PUT', url: '/live-sessions/ls-1/presenters', headers: auth(), payload: { userIds: ['stranger'] } })
    expect(res.statusCode).toBe(400)
  })

  it('by-space : 200 null quand l\'espace n\'est pas une séance', async () => {
    prisma.liveSession.findUnique.mockResolvedValue(null)
    const res = await app.inject({ method: 'GET', url: '/live-sessions/by-space/plain-space', headers: auth() })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toBeNull()
  })

  it('by-space : refusé à qui n\'est pas membre de l\'espace de séance', async () => {
    prisma.liveSession.findUnique.mockResolvedValue(session)
    prisma.spaceMembership.findUnique.mockResolvedValue(null)
    const res = await app.inject({ method: 'GET', url: '/live-sessions/by-space/sess-space', headers: auth() })
    expect(res.statusCode).toBe(403)
  })

  it('start : réservé au host, PREPARED → LIVE', async () => {
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'PREPARED' })
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/start', headers: auth() })
    expect(res.statusCode).toBe(200)
    expect(prisma.liveSession.update.mock.calls[0][0].data.status).toBe('LIVE')
  })

  it('start sur séance déjà LIVE → 409', async () => {
    prisma.liveSession.findUnique.mockResolvedValue(session)
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/start', headers: auth() })
    expect(res.statusCode).toBe(409)
  })

  it("agenda : ajout en PREPARED par le host, espace source résolu depuis l'item", async () => {
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'PREPARED' })
    prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
    prisma.item.findUnique.mockResolvedValue({ id: 'i1', spaceId: 'src', title: 'Budget' })
    prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
    prisma.liveSessionAgendaItem.aggregate.mockResolvedValue({ _max: { position: 2 } })
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda', headers: auth(), payload: { sourceItemId: 'i1' } })
    expect(res.statusCode).toBe(200)
    expect(prisma.liveSessionAgendaItem.create.mock.calls[0][0].data).toMatchObject({ sourceItemId: 'i1', sourceSpaceId: 'src', title: 'Budget', position: 3, presenterId: USER })
  })

  it("agenda : item d'un espace inaccessible → 404, rien créé", async () => {
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'PREPARED' })
    prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'PRESENTER' })
    prisma.item.findUnique.mockResolvedValue({ id: 'i1', spaceId: 'secret', title: 'X' })
    prisma.spaceMembership.findUnique.mockResolvedValue(null)
    prisma.space.findUnique.mockResolvedValue({ id: 'secret', communityId: null })
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda', headers: auth(), payload: { sourceItemId: 'i1' } })
    expect(res.statusCode).toBe(404)
    expect(prisma.liveSessionAgendaItem.create).not.toHaveBeenCalled()
  })

  it('order : un presenter ne déplace pas les lignes des autres', async () => {
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other' })
    prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'PRESENTER' })
    prisma.liveSessionAgendaItem.findMany.mockResolvedValue([
      { id: 'a', presenterId: 'other', position: 0 }, { id: 'b', presenterId: USER, position: 1 }, { id: 'c', presenterId: USER, position: 2 },
    ])
    const bad = await app.inject({ method: 'PUT', url: '/live-sessions/ls-1/agenda/order', headers: auth(), payload: { ids: ['b', 'a', 'c'] } })
    expect(bad.statusCode).toBe(403)
    const ok = await app.inject({ method: 'PUT', url: '/live-sessions/ls-1/agenda/order', headers: auth(), payload: { ids: ['a', 'c', 'b'] } })
    expect(ok.statusCode).toBe(200)
  })

  it('order : ids incomplets → 400', async () => {
    prisma.liveSession.findUnique.mockResolvedValue(session)
    prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
    prisma.liveSessionAgendaItem.findMany.mockResolvedValue([{ id: 'a', presenterId: USER, position: 0 }, { id: 'b', presenterId: USER, position: 1 }])
    const res = await app.inject({ method: 'PUT', url: '/live-sessions/ls-1/agenda/order', headers: auth(), payload: { ids: ['a'] } })
    expect(res.statusCode).toBe(400)
  })

  it("delete agenda : refusé sur la ligne d'un autre pour un presenter", async () => {
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other' })
    prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'PRESENTER' })
    prisma.liveSessionAgendaItem.findFirst.mockResolvedValue({ id: 'a', presenterId: 'other', sessionId: 'ls-1' })
    const res = await app.inject({ method: 'DELETE', url: '/live-sessions/ls-1/agenda/a', headers: auth() })
    expect(res.statusCode).toBe(403)
  })

  it('display depuis la préparation : marque presentedAt', async () => {
    prisma.liveSession.findUnique.mockResolvedValue(session)
    prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
    prisma.liveSessionAgendaItem.findFirst.mockResolvedValue({ id: 'a', sessionId: 'ls-1', sourceItemId: 'i1', sourceSpaceId: 'src' })
    prisma.item.findUnique.mockResolvedValue({ id: 'i1', spaceId: 'src', title: 'Budget' })
    prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
    prisma.liveSessionEntry.create.mockResolvedValue({ id: 'e3', kind: 'DISPLAY', createdAt: new Date(), userId: USER, itemId: 'copy-1', itemTitle: 'Budget', user: { id: USER, name: 'Thomas', avatarUrl: null } })
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/display', headers: auth(), payload: { agendaItemId: 'a' } })
    expect(res.statusCode).toBe(200)
    expect(prisma.liveSessionAgendaItem.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'a' }, data: { presentedAt: expect.any(Date) } }))
  })

  describe('diffusion d\'une ligne et indentation (2026-12-05)', () => {
    it('display depuis la préparation : la copie suit la diffusion de la ligne', async () => {
      const { copyItemToSession } = await import('../utils/sessionCopy.js')
      prisma.liveSession.findUnique.mockResolvedValue(session)
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.liveSessionAgendaItem.findFirst.mockResolvedValue({ id: 'a', sessionId: 'ls-1', sourceItemId: 'i1', sourceSpaceId: 'src', shareDescription: false, hiddenContentIds: ['c2'] })
      prisma.item.findUnique.mockResolvedValue({ id: 'i1', spaceId: 'src', title: 'Budget' })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.liveSessionEntry.create.mockResolvedValue({ id: 'e3', kind: 'DISPLAY', createdAt: new Date(), userId: USER, itemId: 'copy-1', itemTitle: 'Budget', user: { id: USER, name: 'Thomas', avatarUrl: null } })
      await app.inject({ method: 'POST', url: '/live-sessions/ls-1/display', headers: auth(), payload: { agendaItemId: 'a' } })
      expect(copyItemToSession).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ share: { description: false, hiddenContentIds: ['c2'] } }))
    })

    it('display : contenus choisis des notes du présentateur juste avant la ligne, montrés avec elle', async () => {
      const { copyItemToSession } = await import('../utils/sessionCopy.js')
      prisma.liveSession.findUnique.mockResolvedValue(session)
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.liveSessionAgendaItem.findFirst.mockResolvedValue({ id: 'a', sessionId: 'ls-1', sourceItemId: 'i1', sourceSpaceId: 'src', shareDescription: true, hiddenContentIds: [] })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([
        { id: 'n0', presenterNote: true, sourceItemId: 'note0', noteSharedContentIds: ['x'] },
        { id: 'b', presenterNote: false, sourceItemId: 'autre' },
        { id: 'n1', presenterNote: true, sourceItemId: 'note1', noteSharedContentIds: ['img1'] },
        { id: 'n2', presenterNote: true, sourceItemId: 'note2', noteSharedContentIds: [] },
        { id: 'a', presenterNote: false, sourceItemId: 'i1' },
      ])
      prisma.item.findUnique.mockImplementation(async ({ where }: any) => ({ id: where.id, spaceId: 'src', title: 'Budget' }))
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.liveSessionEntry.create.mockResolvedValue({ id: 'e3', kind: 'DISPLAY', createdAt: new Date(), userId: USER, itemId: 'copy-1', itemTitle: 'Budget', user: { id: USER, name: 'Thomas', avatarUrl: null } })
      await app.inject({ method: 'POST', url: '/live-sessions/ls-1/display', headers: auth(), payload: { agendaItemId: 'a' } })
      expect(copyItemToSession).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({
        share: { description: true, hiddenContentIds: [], extraContents: [{ itemId: 'note1', contentIds: ['img1'] }] },
      }))
    })

    it('display : note dont la source n\'est plus lisible → ses contenus ne sont pas montrés', async () => {
      const { copyItemToSession } = await import('../utils/sessionCopy.js')
      prisma.liveSession.findUnique.mockResolvedValue(session)
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.liveSessionAgendaItem.findFirst.mockResolvedValue({ id: 'a', sessionId: 'ls-1', sourceItemId: 'i1', sourceSpaceId: 'src', shareDescription: true, hiddenContentIds: [] })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([
        { id: 'n1', presenterNote: true, sourceItemId: 'secret', sourceSpaceId: 'src', presenterId: 'u2', noteSharedContentIds: ['img1'] },
        { id: 'a', presenterNote: false, sourceItemId: 'i1' },
      ])
      prisma.item.findUnique.mockImplementation(async ({ where }: any) => (where.id === 'secret' ? null : { id: where.id, spaceId: 'src', title: 'Budget' }))
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.liveSessionEntry.create.mockResolvedValue({ id: 'e4', kind: 'DISPLAY', createdAt: new Date(), userId: USER, itemId: 'copy-1', itemTitle: 'Budget', user: { id: USER, name: 'Thomas', avatarUrl: null } })
      await app.inject({ method: 'POST', url: '/live-sessions/ls-1/display', headers: auth(), payload: { agendaItemId: 'a' } })
      expect(copyItemToSession).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({
        share: { description: true, hiddenContentIds: [] },
      }))
    })

    it('display libre (Rechercher) : tout diffusé (pas de share)', async () => {
      const { copyItemToSession } = await import('../utils/sessionCopy.js')
      prisma.liveSession.findUnique.mockResolvedValue(session)
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.item.findUnique.mockResolvedValue({ id: 'i1', spaceId: 'src', title: 'Budget' })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.liveSessionEntry.create.mockResolvedValue({ id: 'e4', kind: 'DISPLAY', createdAt: new Date(), userId: USER, itemId: 'copy-1', itemTitle: 'Budget', user: { id: USER, name: 'Thomas', avatarUrl: null } })
      await app.inject({ method: 'POST', url: '/live-sessions/ls-1/display', headers: auth(), payload: { sourceItemId: 'i1' } })
      expect(copyItemToSession).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ share: undefined }))
    })

    it('PUT share : refusé au présentateur sur la ligne d\'un autre', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other' })
      prisma.liveSessionAgendaItem.findFirst.mockResolvedValue({ id: 'a', presenterId: 'other', sessionId: 'ls-1' })
      const res = await app.inject({ method: 'PUT', url: '/live-sessions/ls-1/agenda/a/share', headers: auth(), payload: { shareDescription: false, hiddenContentIds: [] } })
      expect(res.statusCode).toBe(403)
      expect(prisma.liveSessionAgendaItem.update).not.toHaveBeenCalled()
    })

    it('PUT share : l\'auteur de la ligne enregistre la diffusion (doublons retirés)', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other' })
      prisma.liveSessionAgendaItem.findFirst.mockResolvedValue({ id: 'a', presenterId: USER, sessionId: 'ls-1' })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([])
      const res = await app.inject({ method: 'PUT', url: '/live-sessions/ls-1/agenda/a/share', headers: auth(), payload: { shareDescription: false, hiddenContentIds: ['c1', 'c1'] } })
      expect(res.statusCode).toBe(200)
      expect(prisma.liveSessionAgendaItem.update).toHaveBeenCalledWith({ where: { id: 'a' }, data: { shareDescription: false, hiddenContentIds: ['c1'] } })
    })

    it('GET source : description et contenus de l\'élément source', async () => {
      prisma.liveSession.findUnique.mockResolvedValue(session)
      prisma.liveSessionAgendaItem.findFirst.mockResolvedValue({ id: 'a', presenterId: USER, sessionId: 'ls-1', sourceItemId: 'i1', sourceSpaceId: 'src' })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.item.findUnique.mockImplementation(async ({ select }: any) => (select?.contents
        ? { description: '<p>secret</p>', contents: [{ id: 'c1', kind: 'IMAGE', name: 'a', url: 'https://cdn/a.webp', previewUrl: null, value: null }] }
        : { id: 'i1', spaceId: 'src', title: 'Budget' }))
      const res = await app.inject({ method: 'GET', url: '/live-sessions/ls-1/agenda/a/source', headers: auth() })
      expect(res.statusCode).toBe(200)
      expect(res.json()).toEqual({ description: '<p>secret</p>', contents: [expect.objectContaining({ id: 'c1' })] })
    })

    it('private-notes : refusé au participant', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other' })
      prisma.liveSessionRole.findUnique.mockResolvedValue(null)
      const res = await app.inject({ method: 'GET', url: '/live-sessions/ls-1/private-notes', headers: auth() })
      expect(res.statusCode).toBe(403)
    })

    it('private-notes : description de la source quand la copie affichée n\'en a pas', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, currentEntryId: 'e1' })
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.liveSessionEntry.findUnique.mockResolvedValue({ id: 'e1', itemId: 'copy-1' })
      prisma.item.findFirst.mockResolvedValue({ id: 'copy-1', description: null, sourceItemId: 'i1', sourceSpaceId: 'src' })
      prisma.item.findUnique.mockResolvedValue({ description: '<p>notes</p>', spaceId: 'src' })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      const res = await app.inject({ method: 'GET', url: '/live-sessions/ls-1/private-notes', headers: auth() })
      expect(res.json()).toEqual({ description: '<p>notes</p>', contents: [], notes: [] })
    })

    it('private-notes : contenus réservés de la ligne affichée (« * » = tous)', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, currentEntryId: 'e1' })
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.liveSessionEntry.findUnique.mockResolvedValue({ id: 'e1', itemId: 'copy-1' })
      prisma.item.findFirst.mockResolvedValue({ id: 'copy-1', description: null, sourceItemId: 'i1', sourceSpaceId: 'src' })
      prisma.item.findUnique.mockResolvedValue({ description: '<p>d</p>', spaceId: 'src', contents: [{ id: 'c1', kind: 'IMAGE' }, { id: 'c2', kind: 'FILE' }] })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([{ id: 'a', sourceItemId: 'i1', presenterNote: false, hiddenContentIds: ['*'], shareDescription: false }])
      const res = await app.inject({ method: 'GET', url: '/live-sessions/ls-1/private-notes', headers: auth() })
      expect(res.json().contents.map((c: any) => c.id)).toEqual(['c1', 'c2'])
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([{ id: 'a', sourceItemId: 'i1', presenterNote: false, hiddenContentIds: ['c2'], shareDescription: false }])
      const res2 = await app.inject({ method: 'GET', url: '/live-sessions/ls-1/private-notes', headers: auth() })
      expect(res2.json().contents.map((c: any) => c.id)).toEqual(['c2'])
    })

    it('note du présentateur : jamais affichée (409), rien n\'est copié', async () => {
      const { copyItemToSession } = await import('../utils/sessionCopy.js')
      const before = (copyItemToSession as any).mock.calls.length
      prisma.liveSession.findUnique.mockResolvedValue(session)
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.liveSessionAgendaItem.findFirst.mockResolvedValue({ id: 'n', sessionId: 'ls-1', sourceItemId: 'i1', sourceSpaceId: 'src', presenterNote: true })
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/display', headers: auth(), payload: { agendaItemId: 'n' } })
      expect(res.statusCode).toBe(409)
      expect((copyItemToSession as any).mock.calls.length).toBe(before)
    })

    it('ajout comme note du présentateur (unitaire et groupé)', async () => {
      prisma.liveSession.findUnique.mockResolvedValue(session)
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.item.findUnique.mockResolvedValue({ id: 'i1', spaceId: 'src', title: 'Intro' })
      prisma.liveSessionAgendaItem.aggregate.mockResolvedValue({ _max: { position: 2 } })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([])
      await app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda', headers: auth(), payload: { sourceItemId: 'i1', presenterNote: true } })
      expect(prisma.liveSessionAgendaItem.create.mock.calls[0][0].data).toMatchObject({ sourceItemId: 'i1', presenterNote: true })
    })

    it('publish : participant refusé ; rien de réservé → 409 ; sinon pièces publiées, ligne mise à jour, réaffichée', async () => {
      const { publishReserved } = await import('../utils/sessionCopy.js')
      const { liveHub } = await import('../utils/liveHub.js')
      const broadcast = vi.spyOn(liveHub, 'broadcast')
      const live = { ...session, status: 'LIVE', currentEntryId: 'e1' }
      prisma.liveSession.findUnique.mockResolvedValue(live)
      prisma.liveSessionRole.findUnique.mockResolvedValue(null)
      expect((await app.inject({ method: 'POST', url: '/live-sessions/ls-1/publish', headers: auth(), payload: { description: true } })).statusCode).toBe(403)

      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'PRESENTER' })
      prisma.liveSessionEntry.findUnique.mockResolvedValue({ id: 'e1', itemId: 'copy-1', kind: 'DISPLAY', createdAt: new Date(), userId: USER, itemTitle: 'Budget', user: { id: USER, name: 'Thomas', avatarUrl: null } })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.item.findFirst.mockResolvedValue({ id: 'copy-1', description: '<p>déjà</p>', sourceItemId: 'i1' })
      prisma.item.findUnique.mockResolvedValue({ description: '<p>déjà</p>', content: null, spaceId: 'src', contents: [{ id: 'c1' }, { id: 'c2' }] })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([{ id: 'a', sourceItemId: 'i1', presenterNote: false, hiddenContentIds: [], shareDescription: true }])
      expect((await app.inject({ method: 'POST', url: '/live-sessions/ls-1/publish', headers: auth(), payload: { description: true, contentIds: ['c1'] } })).statusCode).toBe(409)

      prisma.item.findFirst.mockResolvedValue({ id: 'copy-1', description: null, sourceItemId: 'i1' })
      prisma.item.findUnique.mockResolvedValue({ description: '<p>réservée</p>', content: null, spaceId: 'src', contents: [{ id: 'c1' }, { id: 'c2' }] })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([{ id: 'a', sourceItemId: 'i1', presenterNote: false, hiddenContentIds: ['*'], shareDescription: false }])
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/publish', headers: auth(), payload: { description: true, contentIds: ['c1', 'autre'] } })
      expect(res.statusCode).toBe(200)
      expect(publishReserved).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({
        copyId: 'copy-1', sourceItemId: 'i1', contentIds: ['c1'], description: { description: '<p>réservée</p>', content: null },
      }))
      expect(prisma.liveSessionAgendaItem.update).toHaveBeenCalledWith({ where: { id: 'a' }, data: { hiddenContentIds: ['c2'], shareDescription: true } })
      expect(broadcast).toHaveBeenCalledWith('ls-1', expect.objectContaining({ type: 'display' }))
      broadcast.mockRestore()
    })

    it('« Tout verrouiller » dès l\'ajout ; absent = tout diffusé', async () => {
      prisma.liveSession.findUnique.mockResolvedValue(session)
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.item.findUnique.mockResolvedValue({ id: 'i1', spaceId: 'src', title: 'Photo' })
      prisma.liveSessionAgendaItem.findFirst.mockResolvedValue(null)
      prisma.liveSessionAgendaItem.aggregate.mockResolvedValue({ _max: { position: 0 } })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([])
      await app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda', headers: auth(), payload: { sourceItemId: 'i1', lockAll: true } })
      expect(prisma.liveSessionAgendaItem.create.mock.calls[0][0].data).toMatchObject({ sourceItemId: 'i1', shareDescription: false, hiddenContentIds: ['*'] })
      await app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda', headers: auth(), payload: { sourceItemId: 'i1' } })
      expect(prisma.liveSessionAgendaItem.create.mock.calls[1][0].data.hiddenContentIds).toBeUndefined()
    })

    it('nouvelle version d\'un item déjà présent : insérée juste après sa dernière ligne, suivantes décalées', async () => {
      prisma.liveSession.findUnique.mockResolvedValue(session)
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.item.findUnique.mockResolvedValue({ id: 'i1', spaceId: 'src', title: 'Photo' })
      prisma.liveSessionAgendaItem.findFirst.mockResolvedValue({ position: 1 })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([])
      await app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda', headers: auth(), payload: { sourceItemId: 'i1' } })
      expect(prisma.liveSessionAgendaItem.updateMany).toHaveBeenCalledWith({
        where: { sessionId: 'ls-1', position: { gte: 2 } }, data: { position: { increment: 1 } },
      })
      expect(prisma.liveSessionAgendaItem.create.mock.calls[0][0].data).toMatchObject({ sourceItemId: 'i1', position: 2 })
    })

    it('résumé de diffusion : sortes des contenus diffusés seulement', async () => {
      prisma.liveSession.findUnique.mockResolvedValue(session)
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.item.findUnique.mockResolvedValue({ id: 'i1', spaceId: 'src', title: 'Photo' })
      prisma.liveSessionAgendaItem.findFirst.mockResolvedValue(null)
      prisma.liveSessionAgendaItem.aggregate.mockResolvedValue({ _max: { position: 0 } })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([
        { id: 'a', sessionId: 'ls-1', presenterId: USER, presenter: { id: USER, name: 'Moi' }, sourceItemId: 'i1', sourceSpaceId: 'src', title: 'Photo', position: 0, hiddenContentIds: ['c1'] },
      ])
      prisma.item.findMany.mockResolvedValue([{ id: 'i1', parentId: null, contents: [{ id: 'c1', kind: 'IMAGE', url: 'u1' }, { id: 'c2', kind: 'IMAGE', url: 'u2' }, { id: 'c3', kind: 'FILE', url: 'u3' }] }])
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda', headers: auth(), payload: { sourceItemId: 'i1' } })
      expect(res.json()[0].sharedContentKinds).toEqual(['IMAGE', 'FILE'])
      expect(res.json()[0].thumbnailUrl).toBe('u2')
    })

    it('private-notes : notes du présentateur juste avant la ligne affichée (les siennes ; pas celles d\'avant un autre élément)', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other', currentEntryId: 'e1' })
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'PRESENTER' })
      prisma.liveSessionEntry.findUnique.mockResolvedValue({ id: 'e1', itemId: 'copy-1' })
      prisma.item.findFirst.mockResolvedValue({ id: 'copy-1', description: '<p>diffusée</p>', sourceItemId: 'x', sourceSpaceId: 'src' })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([
        { id: 'n0', presenterNote: true, presenterId: USER, sourceItemId: 'note0', sourceSpaceId: 'src', title: 'Avant autre' },
        { id: 'a', presenterNote: false, presenterId: USER, sourceItemId: 'y', sourceSpaceId: 'src', title: 'Autre' },
        { id: 'n1', presenterNote: true, presenterId: USER, sourceItemId: 'note1', sourceSpaceId: 'src', title: 'Intro 1' },
        { id: 'n2', presenterNote: true, presenterId: 'someone', sourceItemId: 'note2', sourceSpaceId: 'src', title: 'Intro d\'un autre' },
        { id: 'b', presenterNote: false, presenterId: USER, sourceItemId: 'x', sourceSpaceId: 'src', title: 'Affiché', presentedAt: new Date() },
      ])
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.item.findUnique.mockImplementation(async ({ where, select }: any) => (select?.contents
        ? { description: `<p>${where.id}</p>`, contents: [] }
        : { id: where.id, spaceId: 'src', title: where.id }))
      const res = await app.inject({ method: 'GET', url: '/live-sessions/ls-1/private-notes', headers: auth() })
      expect(res.json()).toEqual({ description: null, contents: [], notes: [{ agendaId: 'n1', title: 'Intro 1', description: '<p>note1</p>', contents: [] }] })
    })

    it('private-notes : rien quand la description est diffusée', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, currentEntryId: 'e1' })
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.liveSessionEntry.findUnique.mockResolvedValue({ id: 'e1', itemId: 'copy-1' })
      prisma.item.findFirst.mockResolvedValue({ id: 'copy-1', description: '<p>diffusée</p>', sourceItemId: 'i1', sourceSpaceId: 'src' })
      const res = await app.inject({ method: 'GET', url: '/live-sessions/ls-1/private-notes', headers: auth() })
      expect(res.json()).toEqual({ description: null, contents: [], notes: [] })
    })

    it('préparation : niveau (depth) selon les ancêtres présents, vignette parmi les contenus diffusés', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, roles: [{ userId: USER, role: 'HOST', user: { id: USER, name: 'T' } }], entries: [] })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'OWNER' })
      const row = (id: string, item: string, position: number, extra: any = {}) =>
        ({ id, presenterId: USER, sourceItemId: item, sourceSpaceId: 'src', title: id, position, presentedAt: null, presenter: { id: USER, name: 'T' }, ...extra })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([
        row('r1', 'p', 0), row('r2', 'c', 1, { hiddenContentIds: ['img-c'] }), row('r3', 'g', 2), row('r4', 'x', 3),
      ])
      prisma.item.findMany.mockImplementation(async ({ where }: any) => (where?.id?.in
        ? [
            { id: 'p', parentId: null, contents: [] },
            { id: 'c', parentId: 'p', contents: [{ id: 'img-c', kind: 'IMAGE', url: 'https://cdn/c.webp' }] },
            { id: 'g', parentId: 'c', contents: [] },
            { id: 'x', parentId: 'absent', contents: [] },
          ]
        : []))
      const res = await app.inject({ method: 'GET', url: '/live-sessions/by-space/sess-space', headers: auth() })
      const agenda = res.json().agenda
      expect(agenda.map((a: any) => a.depth)).toEqual([0, 1, 2, 0])
      expect(agenda[1]).toMatchObject({ thumbnailUrl: null, shareDescription: true, hiddenContentIds: ['img-c'] })
    })
  })

  it('display sur séance PREPARED → 409', async () => {
    prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'PREPARED' })
    prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
    const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/display', headers: auth(), payload: { sourceItemId: 'i1' } })
    expect(res.statusCode).toBe(409)
  })

  describe('révélation des sous-items', () => {
    const current = { ...session, currentEntryId: 'e2' }
    beforeEach(() => {
      prisma.liveSession.findUnique.mockResolvedValue(current)
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.liveSessionEntry.findUnique.mockResolvedValue({ id: 'e2', itemId: 'copy-1' })
      prisma.item.findFirst.mockResolvedValue({ id: 'copy-1', spaceId: 'sess-space', sourceItemId: 'src-1', sourceSpaceId: 'src' })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
    })

    it("reveal et pending-children réservés à l'animateur (présentateur → 403)", async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...current, hostId: 'other' })
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'PRESENTER' })
      const reveal = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/reveal', headers: auth(), payload: { sourceItemId: 'c1' } })
      expect(reveal.statusCode).toBe(403)
      const pending = await app.inject({ method: 'GET', url: '/live-sessions/ls-1/pending-children', headers: auth() })
      expect(pending.statusCode).toBe(403)
    })

    it('reveal par un participant → 403', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...current, hostId: 'other' })
      prisma.liveSessionRole.findUnique.mockResolvedValue(null)
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/reveal', headers: auth(), payload: { sourceItemId: 'c1' } })
      expect(res.statusCode).toBe(403)
    })

    it("reveal d'un item qui n'est pas enfant de l'élément courant → 400", async () => {
      prisma.item.findUnique.mockResolvedValue({ id: 'x', parentId: 'other', spaceId: 'src' })
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/reveal', headers: auth(), payload: { sourceItemId: 'x' } })
      expect(res.statusCode).toBe(400)
    })

    it('reveal : copie sous la copie courante', async () => {
      prisma.item.findUnique.mockResolvedValue({ id: 'c1', parentId: 'src-1', spaceId: 'src' })
      const { revealChildInSession } = await import('../utils/sessionCopy.js')
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/reveal', headers: auth(), payload: { sourceItemId: 'c1' } })
      expect(res.statusCode).toBe(200)
      expect(revealChildInSession).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ parentCopyId: 'copy-1', sourceChildId: 'c1' }))
    })

    it('pending-children exclut les enfants déjà révélés', async () => {
      prisma.item.findMany.mockImplementation(async ({ where }: any) => {
        if (where.parentId === 'copy-1') return [{ sourceItemId: 'c1' }]
        if (where.parentId === 'src-1') return [{ id: 'c1', title: 'Un' }, { id: 'c2', title: 'Deux' }]
        return []
      })
      const res = await app.inject({ method: 'GET', url: '/live-sessions/ls-1/pending-children', headers: auth() })
      expect(res.statusCode).toBe(200)
      expect(res.json()).toEqual([{ sourceItemId: 'c2', title: 'Deux' }])
    })
  })

  describe('préparation avec sous-éléments', () => {
    beforeEach(() => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'PREPARED' })
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'PRESENTER' })
      prisma.item.findUnique.mockResolvedValue({ id: 'i1', spaceId: 'src', title: 'Budget' })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
    })

    // Arbre source sur 3 niveaux : i1 → k1 (→ k11 → k111), k2 — lu niveau par niveau (where.parentId.in)
    const tree: Record<string, Array<{ id: string; title: string }>> = {
      i1: [{ id: 'k1', title: 'Un' }, { id: 'k2', title: '' }],
      k1: [{ id: 'k11', title: 'Un.un' }],
      k11: [{ id: 'k111', title: 'Un.un.un' }],
    }
    const mockTree = () => prisma.item.findMany.mockImplementation(async (args: any) =>
      (args?.where?.parentId?.in ?? []).flatMap((p: string) => (tree[p] ?? []).map((c) => ({ ...c, parentId: p }))))

    it('source-children : nombre de sous-éléments, tous niveaux', async () => {
      mockTree()
      const res = await app.inject({ method: 'GET', url: '/live-sessions/ls-1/source-children?sourceItemId=i1', headers: auth() })
      expect(res.statusCode).toBe(200)
      expect(res.json()).toEqual({ count: 4 })
    })

    it('source-children : refusé à qui n\'a pas rejoint la séance', async () => {
      prisma.liveSessionRole.findUnique.mockResolvedValue(null)
      prisma.spaceMembership.findUnique.mockResolvedValue(null)
      const res = await app.inject({ method: 'GET', url: '/live-sessions/ls-1/source-children?sourceItemId=i1', headers: auth() })
      expect(res.statusCode).toBe(403)
    })

    it('agenda : un invité membre de l\'espace de séance ajoute un élément qu\'il peut lire', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other' })
      prisma.liveSessionRole.findUnique.mockResolvedValue(null)
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.liveSessionAgendaItem.aggregate.mockResolvedValue({ _max: { position: 0 } })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([])
      prisma.liveSessionRole.findMany.mockResolvedValue([])
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda', headers: auth(), payload: { sourceItemId: 'i1' } })
      expect(res.statusCode).toBe(200)
      expect(prisma.liveSessionAgendaItem.create).toHaveBeenCalledWith({ data: expect.objectContaining({ presenterId: USER, sourceItemId: 'i1' }) })
    })

    it('agenda : refusé à qui n\'a pas rejoint la séance', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other' })
      prisma.liveSessionRole.findUnique.mockResolvedValue(null)
      prisma.spaceMembership.findUnique.mockResolvedValue(null)
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda', headers: auth(), payload: { sourceItemId: 'i1' } })
      expect(res.statusCode).toBe(403)
    })

    it('agenda includeChildren : élément puis toute sa descendance dans l\'ordre de l\'arbre, positions consécutives', async () => {
      prisma.liveSessionAgendaItem.aggregate.mockResolvedValue({ _max: { position: 0 } })
      mockTree()
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([])
      prisma.liveSessionRole.findMany.mockResolvedValue([])
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda', headers: auth(), payload: { sourceItemId: 'i1', includeChildren: true } })
      expect(res.statusCode).toBe(200)
      const rows = prisma.liveSessionAgendaItem.create.mock.calls.map((c: any[]) => c[0].data)
      expect(rows.map((r: any) => [r.sourceItemId, r.position, r.title])).toEqual([
        ['i1', 1, 'Budget'], ['k1', 2, 'Un'], ['k11', 3, 'Un.un'], ['k111', 4, 'Un.un.un'], ['k2', 5, 'Sans titre'],
      ])
      expect(prisma.item.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { parentId: { in: ['i1'] }, spaceId: 'src' }, orderBy: { position: 'asc' } }))
    })

    it('agenda sans includeChildren : élément seul', async () => {
      prisma.liveSessionAgendaItem.aggregate.mockResolvedValue({ _max: { position: null } })
      await app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda', headers: auth(), payload: { sourceItemId: 'i1' } })
      expect(prisma.liveSessionAgendaItem.create).toHaveBeenCalledTimes(1)
    })
  })

  describe('ajout groupé à la préparation (/:id/agenda/bulk)', () => {
    const bulk = (items: unknown[]) => app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda/bulk', headers: auth(), payload: { items } })
    beforeEach(() => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'PREPARED' })
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'PRESENTER' })
      prisma.spaceMembership.findUnique.mockResolvedValue({ userId: USER, spaceId: 'parent', role: 'MEMBER' })
    })

    it("ajoute en fin de préparation, dans l'ordre demandé, sous-éléments juste après leur parent", async () => {
      prisma.liveSessionAgendaItem.aggregate.mockResolvedValue({ _max: { position: 4 } })
      prisma.item.findMany.mockImplementation(async (args: any) => {
        if (args.where.id) return [{ id: 'B', title: 'Bilan' }, { id: 'A', title: 'Accueil' }]
        return [{ id: 'A1', title: 'A un', parentId: 'A' }]
      })
      const res = await bulk([{ sourceItemId: 'A', includeChildren: true }, { sourceItemId: 'B' }])
      expect(res.statusCode).toBe(200)
      expect(prisma.item.findMany.mock.calls[0][0].where).toMatchObject({ id: { in: ['A', 'B'] }, spaceId: 'parent' })
      const rows = prisma.liveSessionAgendaItem.createMany.mock.calls[0][0].data
      expect(rows.map((r: any) => [r.sourceItemId, r.position])).toEqual([['A', 5], ['A1', 6], ['B', 7]])
      expect(rows[0]).toMatchObject({ sessionId: 'ls-1', presenterId: USER, sourceSpaceId: 'parent', title: 'Accueil' })
    })

    it("refuse un élément hors de l'espace parent, sans rien écrire", async () => {
      prisma.item.findMany.mockResolvedValue([{ id: 'A', title: 'Accueil' }])
      const res = await bulk([{ sourceItemId: 'A' }, { sourceItemId: 'ailleurs' }])
      expect(res.statusCode).toBe(400)
      expect(prisma.liveSessionAgendaItem.createMany).not.toHaveBeenCalled()
    })

    it('refusé à un participant et sur une séance terminée', async () => {
      prisma.liveSessionRole.findUnique.mockResolvedValue(null)
      expect((await bulk([{ sourceItemId: 'A' }])).statusCode).toBe(403)
      prisma.liveSessionRole.findUnique.mockResolvedValue({ role: 'HOST' })
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'ENDED' })
      expect((await bulk([{ sourceItemId: 'A' }])).statusCode).toBe(409)
      expect(prisma.liveSessionAgendaItem.createMany).not.toHaveBeenCalled()
    })

    // Ajout groupé depuis un autre espace (2026-12-04)
    const bulkFrom = (sourceSpaceId: string, items: unknown[]) =>
      app.inject({ method: 'POST', url: '/live-sessions/ls-1/agenda/bulk', headers: auth(), payload: { items, sourceSpaceId } })

    it('autre espace lisible : éléments pris dans cet espace, lignes notées avec lui', async () => {
      prisma.liveSessionAgendaItem.aggregate.mockResolvedValue({ _max: { position: 0 } })
      prisma.item.findMany.mockResolvedValue([{ id: 'X', title: 'Ailleurs' }])
      const res = await bulkFrom('autre', [{ sourceItemId: 'X' }])
      expect(res.statusCode).toBe(200)
      expect(prisma.item.findMany.mock.calls[0][0].where).toMatchObject({ id: { in: ['X'] }, spaceId: 'autre' })
      expect(prisma.liveSessionAgendaItem.createMany.mock.calls[0][0].data[0]).toMatchObject({ sourceItemId: 'X', sourceSpaceId: 'autre' })
    })

    it('autre espace sans droit de lecture : 403, rien écrit', async () => {
      prisma.spaceMembership.findUnique.mockResolvedValue(null)
      prisma.item.findMany.mockResolvedValue([{ id: 'X', title: 'Ailleurs' }])
      expect((await bulkFrom('ferme', [{ sourceItemId: 'X' }])).statusCode).toBe(403)
      expect(prisma.liveSessionAgendaItem.createMany).not.toHaveBeenCalled()
    })

    it("l'espace de séance lui-même est refusé (pas de copie de copie)", async () => {
      expect((await bulkFrom(session.spaceId, [{ sourceItemId: 'X' }])).statusCode).toBe(400)
      expect(prisma.liveSessionAgendaItem.createMany).not.toHaveBeenCalled()
    })

    // Erreur de validation zod (400 dans l'API réelle, index.ts) : ce banc de test n'a pas ce gestionnaire
    it('liste vide refusée, rien écrit', async () => {
      expect((await bulk([])).statusCode).toBeGreaterThanOrEqual(400)
      expect(prisma.liveSessionAgendaItem.createMany).not.toHaveBeenCalled()
    })
  })

  describe('création de séance (plusieurs séances en cours possibles par espace)', () => {
    beforeEach(() => {
      prisma.communityMembership.findUnique.mockResolvedValue({ role: 'OWNER' })
      prisma.space.create.mockResolvedValue({ id: 'sess-space', name: '2026-10-10' })
      prisma.liveSession.create.mockResolvedValue(session)
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, roles: [], entries: [] })
    })

    // Règle « une seule séance en cours par espace » retirée (décision Thomas 2026-12-04)
    it('création acceptée même si une séance de l\'espace est préparée ou en direct', async () => {
      prisma.liveSession.findFirst.mockResolvedValue({ id: 'ls-0', spaceId: 'sp-0', status: 'LIVE' })
      prisma.liveSession.findMany.mockResolvedValue([])
      const res = await app.inject({ method: 'POST', url: '/live-sessions', headers: auth(), payload: { parentSpaceId: 'parent', name: '2026-10-10' } })
      expect(res.statusCode).not.toBe(409)
      expect(prisma.space.create).toHaveBeenCalled()
    })

    it('nom déjà pris le même jour → suffixe (2), (3)…', async () => {
      prisma.liveSession.findFirst.mockResolvedValue(null)
      prisma.liveSession.findMany.mockResolvedValue([{ space: { name: '2026-10-10' } }, { space: { name: '2026-10-10 (2)' } }])
      await app.inject({ method: 'POST', url: '/live-sessions', headers: auth(), payload: { parentSpaceId: 'parent', name: '2026-10-10' } })
      expect(prisma.space.create.mock.calls[0][0].data.name).toBe('2026-10-10 (3)')
    })

    it('sans nom → « Séance » + date du jour', async () => {
      prisma.liveSession.findFirst.mockResolvedValue(null)
      prisma.liveSession.findMany.mockResolvedValue([])
      await app.inject({ method: 'POST', url: '/live-sessions', headers: auth(), payload: { parentSpaceId: 'parent' } })
      expect(prisma.space.create.mock.calls[0][0].data.name).toMatch(/^Séance \d{4}-\d{2}-\d{2}$/)
    })

    it('nom préfixé déjà pris → « Séance 2026-10-10 (2) »', async () => {
      prisma.liveSession.findFirst.mockResolvedValue(null)
      prisma.liveSession.findMany.mockResolvedValue([{ space: { name: 'Séance 2026-10-10' } }])
      await app.inject({ method: 'POST', url: '/live-sessions', headers: auth(), payload: { parentSpaceId: 'parent', name: 'Séance 2026-10-10' } })
      expect(prisma.space.create.mock.calls[0][0].data.name).toBe('Séance 2026-10-10 (2)')
    })

    it('nom libre → inchangé', async () => {
      prisma.liveSession.findFirst.mockResolvedValue(null)
      prisma.liveSession.findMany.mockResolvedValue([{ space: { name: '2026-10-09' } }])
      await app.inject({ method: 'POST', url: '/live-sessions', headers: auth(), payload: { parentSpaceId: 'parent', name: '2026-10-10' } })
      expect(prisma.space.create.mock.calls[0][0].data.name).toBe('2026-10-10')
    })
  })

  describe('suite de séance', () => {
    const ended = { ...session, status: 'ENDED', endedAt: new Date() }
    beforeEach(() => {
      prisma.liveSession.findUnique.mockImplementation(async ({ where }: any) => {
        if (where.id === 'ls-1') return ended
        if (where.previousSessionId === 'ls-1') return null
        return { ...session, id: 'ls-2', spaceId: 'sp-2', status: 'PREPARED', roles: [], entries: [] }
      })
      prisma.liveSession.findFirst.mockResolvedValue(null)
      prisma.liveSession.findMany.mockResolvedValue([{ space: { name: '2026-10-10' } }])
      prisma.space.findUnique.mockResolvedValue({ id: 'parent', communityId: 'c1', type: 'GROUP' })
      prisma.space.create.mockResolvedValue({ id: 'sp-2', name: '2026-10-10 (2)' })
      prisma.liveSession.create.mockResolvedValue({ id: 'ls-2', spaceId: 'sp-2' })
      prisma.liveSessionRole.findMany.mockResolvedValue([{ userId: USER, role: 'HOST' }, { userId: 'pres-1', role: 'PRESENTER' }])
      prisma.spaceMembership.findUnique.mockImplementation(async ({ where }: any) =>
        (where.userId_spaceId.spaceId === 'parent' ? { role: 'MEMBER' } : null))
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([
        { id: 'a1', presenterId: USER, sourceItemId: 'i1', sourceSpaceId: 'src', title: 'Fait', position: 0, presentedAt: new Date() },
        { id: 'a2', presenterId: 'pres-1', sourceItemId: 'i2', sourceSpaceId: 'src', title: 'Reste', position: 1, presentedAt: null },
      ])
    })

    it('suite : réservée au host', async () => {
      prisma.liveSession.findUnique.mockImplementation(async ({ where }: any) => (where.id === 'ls-1' ? { ...ended, hostId: 'other' } : null))
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/suite', headers: auth(), payload: { name: '2026-10-10' } })
      expect(res.statusCode).toBe(403)
    })

    it("suite : seulement d'une séance terminée", async () => {
      prisma.liveSession.findUnique.mockImplementation(async ({ where }: any) => (where.id === 'ls-1' ? session : null))
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/suite', headers: auth(), payload: {} })
      expect(res.statusCode).toBe(409)
    })

    it('suite : acceptée même si une autre séance est en cours dans l’espace (règle retirée le 2026-12-04)', async () => {
      prisma.liveSession.findFirst.mockResolvedValue({ id: 'ls-9' })
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/suite', headers: auth(), payload: {} })
      expect(res.statusCode).toBe(201)
    })

    it('suite : refusée si la séance a déjà une suite', async () => {
      prisma.liveSession.findUnique.mockImplementation(async ({ where }: any) => {
        if (where.id === 'ls-1') return ended
        if (where.previousSessionId === 'ls-1') return { id: 'ls-x' }
        return null
      })
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/suite', headers: auth(), payload: {} })
      expect(res.statusCode).toBe(409)
    })

    it('suite : nouvelle séance PREPARED liée, présentateurs + préparation non présentée repris, copies recopiées', async () => {
      const { cloneSessionCopies } = await import('../utils/sessionCopy.js')
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/suite', headers: auth(), payload: { name: '2026-10-10' } })
      expect(res.statusCode).toBe(201)
      expect(prisma.space.create.mock.calls[0][0].data).toMatchObject({ name: '2026-10-10 (2)', parentId: 'parent', visibility: 'PRIVATE' })
      expect(prisma.liveSession.create.mock.calls[0][0].data).toMatchObject({ previousSessionId: 'ls-1', parentSpaceId: 'parent', hostId: USER })
      expect(prisma.liveSessionRole.createMany).toHaveBeenCalledWith({ data: [{ sessionId: 'ls-2', userId: 'pres-1', role: 'PRESENTER' }] })
      const agenda = prisma.liveSessionAgendaItem.createMany.mock.calls[0][0].data
      // Diffusion reprise (défaut : tout diffusé)
      expect(agenda).toEqual([{ sessionId: 'ls-2', presenterId: 'pres-1', sourceItemId: 'i2', sourceSpaceId: 'src', title: 'Reste', position: 0, shareDescription: true, hiddenContentIds: [], presenterNote: false, noteSharedContentIds: [] }])
      expect(cloneSessionCopies).toHaveBeenCalledWith(expect.anything(), { fromSpaceId: 'sess-space', toSpaceId: 'sp-2' })
      expect(prisma.spaceMembership.create).toHaveBeenCalledWith({ data: { userId: 'pres-1', spaceId: 'sp-2', role: 'MEMBER' } })
    })

    it('suite : questions Reportées reprises dans la préparation (lien vers l’origine, sans doublon)', async () => {
      prisma.item.findMany.mockImplementation(async ({ where }: any) => (where?.status === 'question_postponed'
        ? [{ id: 'c1', sourceItemId: 'i1' }, { id: 'c2', sourceItemId: 'i2' }]
        : []))
      prisma.item.findUnique.mockImplementation(async ({ where }: any) => ({ id: where.id, spaceId: 'src', title: `Q ${where.id}` }))
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/suite', headers: auth(), payload: { name: '2026-10-10' } })
      expect(res.statusCode).toBe(201)
      // i2 est déjà dans la préparation non présentée : seule i1 est ajoutée, avec son présentateur d'origine
      expect(prisma.liveSessionAgendaItem.create).toHaveBeenCalledTimes(1)
      expect(prisma.liveSessionAgendaItem.create.mock.calls[0][0].data).toEqual({
        sessionId: 'ls-2', presenterId: USER, sourceItemId: 'i1', sourceSpaceId: 'src', title: 'Q i1', position: 1,
      })
    })

    it('suite : invités repris s\'ils restent invitables', async () => {
      Object.values(invites).forEach((fn: any) => fn.mockClear())
      prisma.liveSessionInvite.findMany.mockResolvedValue([{ userId: 'inv-ok' }, { userId: 'inv-ko' }])
      invites.assertInvitable.mockImplementation(async (_p: any, _s: string, ids: string[]) => (ids[0] === 'inv-ko' ? 'a déjà accès' : null))
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/suite', headers: auth(), payload: { name: '2026-10-10' } })
      expect(res.statusCode).toBe(201)
      expect(invites.addInvitees).toHaveBeenCalledTimes(1)
      expect(invites.addInvitees.mock.calls[0][1]).toMatchObject({ id: 'ls-2' })
      expect(invites.addInvitees.mock.calls[0][2]).toEqual(['inv-ok'])
      invites.assertInvitable.mockImplementation(async () => null)
    })
  })

  describe('confidentialité et périmètre', () => {
    const rows = [
      { id: 'a1', presenterId: USER, sourceItemId: 'i1', sourceSpaceId: 'src', title: 'Déjà vu', position: 0, presentedAt: new Date(), presenter: { id: USER, name: 'T' } },
      { id: 'a2', presenterId: 'pres', sourceItemId: 'i2', sourceSpaceId: 'src', title: 'Secret', position: 1, presentedAt: null, presenter: { id: 'pres', name: 'P' } },
    ]

    it('participant : la préparation ne contient que les éléments déjà présentés et les siens', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other', roles: [], entries: [] })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      const mine = { id: 'a3', presenterId: USER, sourceItemId: 'i3', sourceSpaceId: 'src', title: 'À moi', position: 2, presentedAt: null, presenter: { id: USER, name: 'T' } }
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([...rows, mine])
      const res = await app.inject({ method: 'GET', url: '/live-sessions/by-space/sess-space', headers: auth() })
      expect(res.statusCode).toBe(200)
      expect(res.json().agenda.map((a: any) => a.title)).toEqual(['Déjà vu', 'À moi'])
    })

    it('animateur : préparation complète', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, roles: [{ userId: USER, role: 'HOST', user: { id: USER, name: 'T' } }], entries: [] })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'OWNER' })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue(rows)
      const res = await app.inject({ method: 'GET', url: '/live-sessions/by-space/sess-space', headers: auth() })
      expect(res.json().agenda).toHaveLength(2)
    })

    // Vignettes (2026-10-12) : URL d'un fichier de l'espace source → animateur (toutes), présentateur (ses lignes) ;
    // tirées des contenus depuis le lot 4 (première image, sinon aperçu du premier schéma)
    const sourceItems = async ({ where }: any) => (where?.id?.in
      ? [
          { id: 'i1', contents: [{ kind: 'LINK', url: 'https://site.fr' }, { kind: 'IMAGE', url: 'https://cdn/i1.webp' }] },
          { id: 'i2', contents: [{ kind: 'DIAGRAM', url: 'https://cdn/i2.png' }] },
        ]
      : [])

    it('animateur : vignette de l\'image ou du schéma source', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, roles: [{ userId: USER, role: 'HOST', user: { id: USER, name: 'T' } }], entries: [] })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'OWNER' })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue(rows)
      prisma.item.findMany.mockImplementation(sourceItems)
      const res = await app.inject({ method: 'GET', url: '/live-sessions/by-space/sess-space', headers: auth() })
      expect(res.json().agenda.map((a: any) => a.thumbnailUrl)).toEqual(['https://cdn/i1.webp', 'https://cdn/i2.png'])
    })

    // Revue sécu 169b5d5 : l'espace source de la ligne d'un autre présentateur peut lui être fermé
    const mixedRows = [
      { ...rows[0], presenter: { id: USER, name: 'T' } },
      { ...rows[1], presenterId: 'bob', presenter: { id: 'bob', name: 'Bob' } },
    ]

    it('présentateur : toutes les lignes, mais seulement les vignettes de ses lignes', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other', roles: [{ userId: USER, role: 'PRESENTER', user: { id: USER, name: 'T' } }], entries: [] })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue(mixedRows)
      prisma.item.findMany.mockImplementation(sourceItems)
      const res = await app.inject({ method: 'GET', url: '/live-sessions/by-space/sess-space', headers: auth() })
      expect(res.json().agenda.map((a: any) => [a.title, a.thumbnailUrl])).toEqual([['Déjà vu', 'https://cdn/i1.webp'], ['Secret', null]])
    })

    it('présentateur : la réponse HTTP d\'une modification de préparation est filtrée de la même façon', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other' })
      prisma.liveSessionAgendaItem.findFirst.mockResolvedValue({ id: 'a1', presenterId: USER })
      prisma.liveSessionAgendaItem.delete.mockResolvedValue({})
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue(mixedRows)
      prisma.liveSessionRole.findMany.mockResolvedValue([{ userId: USER }, { userId: 'bob' }])
      prisma.item.findMany.mockImplementation(sourceItems)
      const res = await app.inject({ method: 'DELETE', url: '/live-sessions/ls-1/agenda/a1', headers: auth() })
      expect(res.statusCode).toBe(200)
      expect(res.json().map((a: any) => a.thumbnailUrl)).toEqual(['https://cdn/i1.webp', null])
    })

    it('participant : jamais de vignette (pas d\'URL de fichier source)', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'other', roles: [], entries: [] })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue(rows)
      prisma.item.findMany.mockImplementation(sourceItems)
      const res = await app.inject({ method: 'GET', url: '/live-sessions/by-space/sess-space', headers: auth() })
      expect(res.json().agenda).toEqual([expect.objectContaining({ title: 'Déjà vu', thumbnailUrl: null })])
    })

    it("sous-éléments de l'élément courant limités à l'espace de séance", async () => {
      const entry = { id: 'e1', kind: 'DISPLAY', createdAt: new Date(), userId: USER, itemId: 'copy-1', itemTitle: 'X', user: { id: USER, name: 'T' } }
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, currentEntryId: 'e1', roles: [], entries: [entry] })
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.item.findFirst.mockResolvedValue({ id: 'copy-1', title: 'X', tags: [] })
      await app.inject({ method: 'GET', url: '/live-sessions/by-space/sess-space', headers: auth() })
      const childQuery = prisma.item.findMany.mock.calls.map((c: any[]) => c[0]?.where).find((w: any) => w?.parentId === 'copy-1')
      expect(childQuery).toMatchObject({ parentId: 'copy-1', spaceId: 'sess-space' })
    })

    it("suite : un présentateur qui n'est plus membre du parent n'est pas repris", async () => {
      prisma.liveSession.findUnique.mockImplementation(async ({ where }: any) => {
        if (where.id === 'ls-1') return { ...session, status: 'ENDED' }
        if (where.previousSessionId) return null
        return { ...session, id: 'ls-2', spaceId: 'sp-2', status: 'PREPARED', roles: [], entries: [] }
      })
      prisma.liveSession.findFirst.mockResolvedValue(null)
      prisma.space.findUnique.mockResolvedValue({ id: 'parent', communityId: 'c1', type: 'GROUP', community: { visibility: 'PRIVATE', isPublic: false } })
      prisma.space.create.mockResolvedValue({ id: 'sp-2', name: 'x' })
      prisma.liveSession.create.mockResolvedValue({ id: 'ls-2', spaceId: 'sp-2' })
      prisma.liveSessionRole.findMany.mockResolvedValue([{ userId: 'gone', role: 'PRESENTER' }])
      prisma.spaceMembership.findUnique.mockResolvedValue(null)
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([])
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/suite', headers: auth(), payload: {} })
      expect(res.statusCode).toBe(201)
      expect(prisma.liveSessionRole.createMany).not.toHaveBeenCalled()
    })
  })

  describe('invités', () => {
    beforeEach(() => { Object.values(invites).forEach((fn: any) => fn.mockClear()) })

    it('création avec invités : validés puis ajoutés à la nouvelle séance', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue({ role: 'OWNER' })
      prisma.space.create.mockResolvedValue({ id: 'sess-space', name: '2026-10-11' })
      prisma.liveSession.create.mockResolvedValue({ ...session, status: 'PREPARED' })
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'PREPARED', roles: [], entries: [] })
      const res = await app.inject({ method: 'POST', url: '/live-sessions', headers: auth(), payload: { parentSpaceId: 'parent', invitees: ['a'] } })
      expect(res.statusCode).toBe(201)
      expect(invites.assertInvitable).toHaveBeenCalledWith(expect.anything(), 'parent', ['a'])
      expect(invites.addInvitees.mock.calls[0][2]).toEqual(['a'])
    })

    it('création refusée si un invité n\'est pas invitable, rien créé', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue({ role: 'OWNER' })
      invites.assertInvitable.mockResolvedValueOnce('Cette personne a déjà accès à l\'espace')
      const res = await app.inject({ method: 'POST', url: '/live-sessions', headers: auth(), payload: { parentSpaceId: 'parent', invitees: ['b'] } })
      expect(res.statusCode).toBe(400)
      expect(prisma.space.create).not.toHaveBeenCalled()
    })

    it('candidats : réservé à un OWNER de la communauté (403 sinon)', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      prisma.liveSession.findFirst.mockResolvedValue(null)
      const res = await app.inject({ method: 'GET', url: '/live-sessions/invite-candidates?parentSpaceId=parent', headers: auth() })
      expect(res.statusCode).toBe(403)
    })

    it('candidats : OWNER → liste sans l\'utilisateur courant', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue({ role: 'OWNER' })
      const res = await app.inject({ method: 'GET', url: '/live-sessions/invite-candidates?parentSpaceId=parent', headers: auth() })
      expect(res.statusCode).toBe(200)
      expect(invites.listInviteCandidates).toHaveBeenCalledWith(expect.anything(), 'parent', [USER])
    })

    it('ajout : réservé à l\'animateur', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, hostId: 'quelquun-d-autre' })
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/invitees', headers: auth(), payload: { userIds: ['a'] } })
      expect(res.statusCode).toBe(403)
    })

    it('ajout refusé sur une séance terminée (409), retrait autorisé', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'ENDED', space: { name: 'S' } })
      const add = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/invitees', headers: auth(), payload: { userIds: ['a'] } })
      expect(add.statusCode).toBe(409)
      const del = await app.inject({ method: 'DELETE', url: '/live-sessions/ls-1/invitees/a', headers: auth() })
      expect(del.statusCode).toBe(200)
      expect(invites.removeInvitee).toHaveBeenCalled()
    })

    it('ajout : invités validés puis ajoutés, renvoie la liste', async () => {
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, status: 'LIVE', space: { name: 'S' } })
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/invitees', headers: auth(), payload: { userIds: ['a', 'a'] } })
      expect(res.statusCode).toBe(200)
      expect(invites.addInvitees.mock.calls[0][2]).toEqual(['a', 'a']) // dédoublonnage dans addInvitees (Task 2)
      expect(invites.listInvitees).toHaveBeenCalledWith(expect.anything(), 'ls-1')
    })
  })

  describe('GET /live-sessions/ongoing', () => {
    const row = (id: string, status: string, parentSpaceId: string) => ({
      id, spaceId: `sp-${id}`, parentSpaceId, status, hostId: 'h',
      space: { name: `Séance ${id}`, memberships: [] }, parentSpace: { name: `Parent ${id}` }, roles: [],
    })

    it('ne renvoie que les séances EN DIRECT où je suis membre du parent ou de la séance', async () => {
      prisma.liveSession.findMany.mockResolvedValue([
        row('a', 'LIVE', 'p-ok'),
        { ...row('b', 'LIVE', 'p-ko'), space: { name: 'Séance b', memberships: [{ id: 'm' }] }, roles: [{ role: 'PRESENTER' }] },
        row('c', 'LIVE', 'p-ko'),
      ])
      prisma.spaceMembership.findUnique.mockImplementation(async ({ where }: any) =>
        (where.userId_spaceId.spaceId === 'p-ok' ? { role: 'MEMBER' } : null))
      prisma.space.findUnique.mockResolvedValue({ id: 'p-ko', communityId: 'c1', community: { visibility: 'PRIVATE', isPublic: false } })
      const res = await app.inject({ method: 'GET', url: '/live-sessions/ongoing', headers: auth() })
      expect(res.statusCode).toBe(200)
      // Séance seulement préparée : jamais listée (bouton de l'en-tête réservé aux séances démarrées, 2026-10-15)
      expect(prisma.liveSession.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: 'LIVE' } }))
      expect(res.json()).toEqual([
        { id: 'a', spaceId: 'sp-a', spaceName: 'Séance a', parentSpaceName: 'Parent a', status: 'LIVE', isMember: false, myRole: 'PARTICIPANT' },
        { id: 'b', spaceId: 'sp-b', spaceName: 'Séance b', parentSpaceName: 'Parent b', status: 'LIVE', isMember: true, myRole: 'PRESENTER' },
      ])
    })

    it('une séance préparée remontée par erreur est ignorée', async () => {
      prisma.liveSession.findMany.mockResolvedValue([row('a', 'PREPARED', 'p'), row('b', 'LIVE', 'p')])
      prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'MEMBER' })
      const res = await app.inject({ method: 'GET', url: '/live-sessions/ongoing', headers: auth() })
      expect(res.json().map((s: any) => s.id)).toEqual(['b'])
    })
  })

  // Mode admin = tous les droits sur toutes les séances (décision Thomas 2026-11-20). Chaque garde : l'admin en mode
  // admin passe ; le même admin SANS le mode admin reste refusé (utilisateur ordinaire). Non couvert : /:id/stream
  // (flux SSE détourné, inject ne rend pas la main) — même garde que /by-space (sessionForMember + adminOn).
  describe('mode admin : tous les droits sur les séances', () => {
    const HOST = 'h-autre'
    const adminAuth = () => ({ ...auth(), 'x-admin-mode': 'true' })
    const presenter = { id: 'x', name: 'X', avatarUrl: null }
    const sessionWith = (status: string, extra: object = {}) =>
      ({ ...session, hostId: HOST, status, space: { name: 'S' }, roles: [], entries: [], ...extra })

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue({ id: USER, name: 'Admin', avatarUrl: null, globalRole: 'ADMIN' })
      // Ni membre, ni rôle dans la séance, ni propriétaire de la communauté, espace privé
      prisma.spaceMembership.findUnique.mockResolvedValue(null)
      prisma.liveSessionRole.findUnique.mockResolvedValue(null)
      prisma.communityMembership.findUnique.mockResolvedValue(null)
      prisma.space.findUnique.mockResolvedValue({ id: 'parent', name: 'Comité', type: 'GROUP', communityId: 'c1', parentId: null, visibility: 'PRIVATE', community: { visibility: 'PRIVATE', isPublic: false } })
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([])
      prisma.liveSessionAgendaItem.aggregate.mockResolvedValue({ _max: { position: null } })
      prisma.liveSessionEntry.create.mockResolvedValue({ id: 'e1', kind: 'DISPLAY', createdAt: new Date(), user: presenter, itemId: 'copy-1', itemTitle: 'Budget' })
      prisma.item.findUnique.mockResolvedValue({ id: 'src', spaceId: 'parent', title: 'Budget' })
      prisma.item.findMany.mockResolvedValue([{ id: 'A', title: 'Accueil' }])
      prisma.item.count.mockResolvedValue(2)
    })

    type Case = { name: string; method: 'GET' | 'POST' | 'PUT' | 'DELETE'; url: string; payload?: object; status: string; ok: number; without?: number }
    const cases: Case[] = [
      { name: 'invités : liste', method: 'GET', url: '/live-sessions/ls-1/invitees', status: 'LIVE', ok: 200 },
      { name: 'invités : ajout', method: 'POST', url: '/live-sessions/ls-1/invitees', payload: { userIds: ['a'] }, status: 'LIVE', ok: 200 },
      { name: 'invités : retrait', method: 'DELETE', url: '/live-sessions/ls-1/invitees/a', status: 'LIVE', ok: 200 },
      { name: 'présentateurs', method: 'PUT', url: '/live-sessions/ls-1/presenters', payload: { userIds: [] }, status: 'LIVE', ok: 200 },
      { name: 'afficher', method: 'POST', url: '/live-sessions/ls-1/display', payload: { sourceItemId: 'src' }, status: 'LIVE', ok: 200 },
      { name: 'démarrer', method: 'POST', url: '/live-sessions/ls-1/start', status: 'PREPARED', ok: 200 },
      { name: 'préparation : ajout', method: 'POST', url: '/live-sessions/ls-1/agenda', payload: { sourceItemId: 'src' }, status: 'LIVE', ok: 200 },
      { name: 'préparation : ajout groupé', method: 'POST', url: '/live-sessions/ls-1/agenda/bulk', payload: { items: [{ sourceItemId: 'A' }] }, status: 'LIVE', ok: 200 },
      { name: 'préparation : sous-éléments à proposer', method: 'GET', url: '/live-sessions/ls-1/source-children?sourceItemId=src', status: 'LIVE', ok: 200 },
      { name: 'sous-éléments à révéler', method: 'GET', url: '/live-sessions/ls-1/pending-children', status: 'LIVE', ok: 200 },
      // Rien d'affiché : la garde passe, la requête échoue ensuite sur 400 (pas 403)
      { name: 'révéler', method: 'POST', url: '/live-sessions/ls-1/reveal', payload: { sourceItemId: 'c' }, status: 'LIVE', ok: 400 },
      { name: 'terminer', method: 'POST', url: '/live-sessions/ls-1/end', status: 'LIVE', ok: 200 },
      { name: 'compte-rendu', method: 'POST', url: '/live-sessions/ls-1/report', status: 'ENDED', ok: 200 },
      { name: 'état de la séance (by-space)', method: 'GET', url: '/live-sessions/by-space/sess-space', status: 'LIVE', ok: 200 },
      { name: 'rejoindre', method: 'POST', url: '/live-sessions/ls-1/join', status: 'LIVE', ok: 200 },
      { name: 'liste des séances de l\'espace', method: 'GET', url: '/live-sessions?parentSpaceId=parent', status: 'LIVE', ok: 200, without: 404 },
    ]

    for (const c of cases) {
      it(`${c.name} : admin en mode admin autorisé, sans le mode refusé`, async () => {
        prisma.liveSession.findUnique.mockResolvedValue(sessionWith(c.status))
        prisma.liveSession.findMany.mockResolvedValue([])
        const run = (headers: Record<string, string>) => app.inject({ method: c.method, url: c.url, headers, ...(c.payload ? { payload: c.payload } : {}) })
        const withMode = await run(adminAuth())
        expect(withMode.statusCode, withMode.body).toBe(c.ok)
        const without = await run(auth())
        expect(without.statusCode).toBe(c.without ?? 403)
      })
    }

    it('préparation : retirer la ligne d\'un autre', async () => {
      prisma.liveSession.findUnique.mockResolvedValue(sessionWith('LIVE'))
      prisma.liveSessionAgendaItem.findFirst.mockResolvedValue({ id: 'row1', presenterId: 'x' })
      expect((await app.inject({ method: 'DELETE', url: '/live-sessions/ls-1/agenda/row1', headers: adminAuth() })).statusCode).toBe(200)
      expect((await app.inject({ method: 'DELETE', url: '/live-sessions/ls-1/agenda/row1', headers: auth() })).statusCode).toBe(403)
    })

    it('préparation : réordonner les lignes des autres', async () => {
      prisma.liveSession.findUnique.mockResolvedValue(sessionWith('LIVE'))
      prisma.liveSessionAgendaItem.findMany.mockResolvedValue([
        { id: 'r1', presenterId: 'x', presenter, sourceItemId: 'A', sourceSpaceId: 'parent', title: 'A', position: 0, presentedAt: null },
        { id: 'r2', presenterId: 'y', presenter: { ...presenter, id: 'y' }, sourceItemId: 'B', sourceSpaceId: 'parent', title: 'B', position: 1, presentedAt: null },
      ])
      prisma.$transaction.mockResolvedValue([])
      prisma.item.findMany.mockResolvedValue([{ id: 'A', contents: [] }, { id: 'B', contents: [] }])
      const order = (headers: Record<string, string>) => app.inject({ method: 'PUT', url: '/live-sessions/ls-1/agenda/order', headers, payload: { ids: ['r2', 'r1'] } })
      const ok = await order(adminAuth())
      expect(ok.statusCode, ok.body).toBe(200)
      // Vue animateur : toute la préparation renvoyée
      expect(ok.json()).toHaveLength(2)
      expect((await order(auth())).statusCode).toBe(403)
    })

    it('état : vu comme l\'animateur (myRole HOST) sans le devenir', async () => {
      prisma.liveSession.findUnique.mockResolvedValue(sessionWith('LIVE'))
      const res = await app.inject({ method: 'GET', url: '/live-sessions/by-space/sess-space', headers: adminAuth() })
      expect(res.json().myRole).toBe('HOST')
      expect(res.json().session.hostId).toBe(HOST)
    })

    it('suite : autorisée, l\'animateur d\'origine reste animateur de la suite', async () => {
      prisma.liveSession.findUnique.mockImplementation(async ({ where }: any) =>
        (where.id === 'ls-1' ? sessionWith('ENDED') : where.id === 'ls-2' ? sessionWith('PREPARED', { id: 'ls-2' }) : null))
      prisma.liveSession.findFirst.mockResolvedValue(null)
      prisma.liveSession.findMany.mockResolvedValue([])
      prisma.space.create.mockResolvedValue({ id: 'sp-2', name: 'Séance' })
      prisma.liveSession.create.mockResolvedValue({ id: 'ls-2', spaceId: 'sp-2' })
      prisma.liveSessionRole.findMany.mockResolvedValue([])
      prisma.liveSessionInvite.findMany.mockResolvedValue([])
      const res = await app.inject({ method: 'POST', url: '/live-sessions/ls-1/suite', headers: adminAuth(), payload: {} })
      expect(res.statusCode, res.body).toBe(201)
      expect(prisma.space.create.mock.calls[0][0].data.memberships.create).toEqual({ userId: HOST, role: 'OWNER' })
      expect(prisma.liveSession.create.mock.calls[0][0].data).toMatchObject({ hostId: HOST, roles: { create: { userId: HOST, role: 'HOST' } } })
      expect(res.json().myRole).toBe('HOST')
      expect((await app.inject({ method: 'POST', url: '/live-sessions/ls-1/suite', headers: auth(), payload: {} })).statusCode).toBe(403)
    })

    it('création et invitables : autorisés sans être propriétaire de la communauté', async () => {
      prisma.liveSession.findFirst.mockResolvedValue(null)
      prisma.liveSession.findMany.mockResolvedValue([])
      prisma.space.create.mockResolvedValue({ id: 'sess-space', name: 'S' })
      prisma.liveSession.create.mockResolvedValue(session)
      prisma.liveSession.findUnique.mockResolvedValue({ ...session, roles: [], entries: [] })
      expect((await app.inject({ method: 'POST', url: '/live-sessions', headers: adminAuth(), payload: { parentSpaceId: 'parent' } })).statusCode).toBe(201)
      expect((await app.inject({ method: 'POST', url: '/live-sessions', headers: auth(), payload: { parentSpaceId: 'parent' } })).statusCode).toBe(403)
      expect((await app.inject({ method: 'GET', url: '/live-sessions/invite-candidates?parentSpaceId=parent', headers: adminAuth() })).statusCode).toBe(200)
      expect((await app.inject({ method: 'GET', url: '/live-sessions/invite-candidates?parentSpaceId=parent', headers: auth() })).statusCode).toBe(403)
    })

    it('séances en direct (en-tête) : toutes, comme animateur', async () => {
      prisma.liveSession.findMany.mockResolvedValue([{
        id: 'z', spaceId: 'sp-z', parentSpaceId: 'p-ko', status: 'LIVE', hostId: HOST,
        space: { name: 'Séance z', memberships: [] }, parentSpace: { name: 'Parent z' }, roles: [],
      }])
      const res = await app.inject({ method: 'GET', url: '/live-sessions/ongoing', headers: adminAuth() })
      expect(res.json()).toEqual([{ id: 'z', spaceId: 'sp-z', spaceName: 'Séance z', parentSpaceName: 'Parent z', status: 'LIVE', isMember: true, myRole: 'HOST' }])
      expect((await app.inject({ method: 'GET', url: '/live-sessions/ongoing', headers: auth() })).json()).toEqual([])
    })
  })
})
