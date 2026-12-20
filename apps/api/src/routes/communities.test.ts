/*
 * TNR des routes /communities : création (workflow pendingVisibility), visibilité, membres
 * (multi-OWNER), invitations par token, bornes du zoom de couverture (COVER_ZOOM). Réalignés le 2026-07-11 sur les comportements actuels.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { buildCommunitiesTestApp, getTestToken, MockPrisma } from '../test/helpers.js'
import type { FastifyInstance } from 'fastify'
import { COMMUNITY_CONTEXTS, COVER_ZOOM } from '@spok/shared'
import { CommunityContext as PrismaCommunityContext } from '@prisma/client'

// Centralisation des référentiels (2026-11-13) : les contextes du registre des modes (@spok/shared) doivent être
// exactement les valeurs de l'enum Prisma CommunityContext — sinon un mode serait refusé ou stocké sans existence.
describe('COMMUNITY_CONTEXTS ↔ enum Prisma', () => {
  it('mêmes valeurs', () => {
    expect([...COMMUNITY_CONTEXTS].sort()).toEqual(Object.values(PrismaCommunityContext).sort())
  })
})

vi.mock('../utils/audit.js', () => ({
  createAuditLog: vi.fn().mockResolvedValue(undefined),
  createAuditLogs: vi.fn().mockResolvedValue(undefined),
  serializeItemForAudit: vi.fn((item: any) => ({ id: item?.id })),
  serializeSpaceForAudit: vi.fn((space: any) => ({ id: space?.id })),
  serializeCommunityForAudit: vi.fn((c: any) => ({ id: c?.id })),
  serializeRelationForAudit: vi.fn((r: any) => ({ id: r?.id })),
}))

vi.mock('../utils/r2.js', () => ({
  isR2Configured: vi.fn().mockReturnValue(false),
  processAvatar: vi.fn(),
  processCover: vi.fn(),
  uploadEntityImage: vi.fn(),
  deleteFileFromR2: vi.fn(),
  processImage: vi.fn(),
  uploadImageToR2: vi.fn(),
  deleteImageFromR2: vi.fn(),
  uploadFileToR2: vi.fn(),
}))

const USER_ID = 'test-user-id'
const COM_ID = 'com-1'

function mockCommunity(overrides: Record<string, unknown> = {}) {
  return {
    id: COM_ID,
    name: 'Test Community',
    description: null,
    visibility: 'PRIVATE',
    pendingVisibility: null,
    avatarUrl: null,
    coverUrl: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    _count: { memberships: 1, spaces: 0 },
    ...overrides,
  }
}

function mockComMembership(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cmem-1',
    userId: USER_ID,
    communityId: COM_ID,
    role: 'OWNER',
    joinedAt: new Date(),
    ...overrides,
  }
}

describe('Communities routes', () => {
  let app: FastifyInstance
  let prisma: MockPrisma
  let token: string

  beforeEach(async () => {
    const result = await buildCommunitiesTestApp()
    app = result.app
    prisma = result.prisma
    token = getTestToken(app)
  })

  // ─── CREATE COMMUNITY ─────────────────────────────────────────

  describe('POST /communities', () => {
    it('should create a community', async () => {
      prisma.community.create.mockResolvedValue(mockCommunity())

      const res = await app.inject({
        method: 'POST',
        url: '/communities',
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Test Community', description: 'Une communauté de test' },
      })

      expect(res.statusCode).toBe(201)
      const body = res.json()
      expect(body.role).toBe('OWNER')
      expect(prisma.community.create).toHaveBeenCalledOnce()
      const arg = prisma.community.create.mock.calls[0][0]
      expect(arg.data.memberships.create.role).toBe('OWNER')
    })

    // Depuis le workflow d'approbation : une communauté "publique" est créée PRIVATE
    // avec pendingVisibility — un admin global doit valider le passage en public.
    // isPublic reste accepté en entrée (alias) mais n'est jamais écrit (colonne supprimée).
    it('should create a public community as pending approval', async () => {
      prisma.community.create.mockResolvedValue(mockCommunity({ pendingVisibility: 'OPEN' }))

      const res = await app.inject({
        method: 'POST',
        url: '/communities',
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Public Com', description: 'Desc', isPublic: true },
      })

      expect(res.statusCode).toBe(201)
      const arg = prisma.community.create.mock.calls[0][0]
      expect(arg.data.visibility).toBe('PRIVATE')
      expect(arg.data.pendingVisibility).toBe('OPEN')
      expect('isPublic' in arg.data).toBe(false)
      expect('pendingPublic' in arg.data).toBe(false)
    })

    // Depuis la spec 2026-07-15-community-context-mode : contexte d'usage FORUM/PROJECT,
    // null = neutre. Le mode d'interface front se dérive de ce champ.
    it('should create a community with a context', async () => {
      prisma.community.create.mockResolvedValue(mockCommunity({ context: 'FORUM' }))

      const res = await app.inject({
        method: 'POST',
        url: '/communities',
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Mon forum', description: 'Desc', context: 'FORUM' },
      })

      expect(res.statusCode).toBe(201)
      const arg = prisma.community.create.mock.calls[0][0]
      expect(arg.data.context).toBe('FORUM')
    })

    it('should default context to null when omitted', async () => {
      prisma.community.create.mockResolvedValue(mockCommunity())

      const res = await app.inject({
        method: 'POST',
        url: '/communities',
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Neutre', description: 'Desc' },
      })

      expect(res.statusCode).toBe(201)
      const arg = prisma.community.create.mock.calls[0][0]
      expect(arg.data.context).toBeNull()
    })

    it('should reject an invalid context', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/communities',
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Bad', description: 'Desc', context: 'WIKI' },
      })

      expect(res.statusCode).toBe(400)
    })

    it('should reject missing name', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/communities',
        headers: { authorization: `Bearer ${token}` },
        payload: { description: 'Desc sans nom' },
      })

      expect(res.statusCode).toBe(400)
    })

    it('should reject missing description', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/communities',
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Sans description' },
      })

      expect(res.statusCode).toBe(400)
    })

    it('should return 401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/communities',
        payload: { name: 'No Auth' },
      })

      expect(res.statusCode).toBe(401)
    })
  })

  // ─── LIST COMMUNITIES ─────────────────────────────────────────

  describe('GET /communities', () => {
    it('should list user communities', async () => {
      prisma.communityMembership.findMany.mockResolvedValue([
        { ...mockComMembership(), community: mockCommunity() },
      ])
      // La route ajoute aussi : communautés publiques non rejointes + invitations en attente
      prisma.community.findMany.mockResolvedValue([])
      prisma.user.findUnique.mockResolvedValue({ email: 'test@test.com', globalRole: 'USER' })
      prisma.invitation.findMany.mockResolvedValue([])

      const res = await app.inject({
        method: 'GET',
        url: '/communities',
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(200)
      const body = res.json()
      expect(body).toHaveLength(1)
      expect(body[0].role).toBe('OWNER')
      expect(body[0].memberCount).toBe(1)
    })

    it('should select non-joined public communities on visibility, not on stale isPublic', async () => {
      prisma.communityMembership.findMany.mockResolvedValue([])
      prisma.community.findMany.mockResolvedValue([])
      prisma.user.findUnique.mockResolvedValue({ email: 'test@test.com', globalRole: 'USER' })
      prisma.invitation.findMany.mockResolvedValue([])

      await app.inject({
        method: 'GET',
        url: '/communities',
        headers: { authorization: `Bearer ${token}` },
      })

      const where = prisma.community.findMany.mock.calls[0][0].where
      expect(where.visibility).toEqual({ not: 'PRIVATE' })
      expect(where.isPublic).toBeUndefined()
    })

    it('should select public communities on visibility for anonymous users', async () => {
      prisma.community.findMany.mockResolvedValue([])

      await app.inject({ method: 'GET', url: '/communities' })

      const where = prisma.community.findMany.mock.calls[0][0].where
      expect(where.visibility).toEqual({ not: 'PRIVATE' })
      expect(where.isPublic).toBeUndefined()
    })
  })

  // ─── LIST PUBLIC COMMUNITIES ──────────────────────────────────

  describe('GET /communities/public', () => {
    it('should list public communities user has not joined', async () => {
      prisma.communityMembership.findMany.mockResolvedValue([]) // not a member of any
      prisma.community.findMany.mockResolvedValue([
        mockCommunity({ id: 'pub-1', name: 'Public One', isPublic: true }),
      ])

      const res = await app.inject({
        method: 'GET',
        url: '/communities/public',
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(200)
      const body = res.json()
      expect(body).toHaveLength(1)
      expect(body[0].name).toBe('Public One')
    })
  })

  // ─── GET COMMUNITY ────────────────────────────────────────────

  describe('GET /communities/:id', () => {
    it('should return community for member', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue({
        ...mockComMembership(),
        community: mockCommunity(),
      })

      const res = await app.inject({
        method: 'GET',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(200)
      expect(res.json().role).toBe('OWNER')
    })

    it('should return public community for non-member', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(null)
      prisma.community.findUnique.mockResolvedValue(mockCommunity({ isPublic: true, visibility: 'OPEN' }))

      const res = await app.inject({
        method: 'GET',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(200)
      expect(res.json().role).toBeNull()
    })

    it('should return 404 for non-member when isPublic is stale but visibility is PRIVATE', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(null)
      prisma.community.findUnique.mockResolvedValue(mockCommunity({ isPublic: true, visibility: 'PRIVATE' }))

      const res = await app.inject({
        method: 'GET',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(404)
    })

    it('should return 404 for private community non-member', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(null)
      prisma.community.findUnique.mockResolvedValue(mockCommunity({ isPublic: false }))

      const res = await app.inject({
        method: 'GET',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(404)
    })
  })

  // ─── UPDATE COMMUNITY ─────────────────────────────────────────

  describe('PATCH /communities/:id', () => {
    beforeEach(() => {
      prisma.community.findUnique.mockResolvedValue(mockCommunity()) // état courant (PRIVATE)
    })

    // Option A (2026-10-12) : sortir du privé = demande validée par un admin, comme à la création
    it('should turn PRIVATE → OPEN into a publication request for an OWNER', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.community.update.mockResolvedValue(mockCommunity({ pendingVisibility: 'OPEN' }))
      prisma.user.findMany.mockResolvedValue([{ id: 'admin-1' }])
      prisma.user.findUnique.mockResolvedValue({ name: 'Owner' })

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { visibility: 'OPEN' },
      })

      expect(res.statusCode).toBe(200)
      const data = prisma.community.update.mock.calls[0][0].data
      expect(data.visibility).toBeUndefined()
      expect(data.pendingVisibility).toBe('OPEN')
    })

    // Mode Loisirs (2026-10-13, valeur JDR conservée dans l'API) : contexte de communauté
    it('should accept the JDR context', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.community.update.mockResolvedValue(mockCommunity({ context: 'JDR' }))

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { context: 'JDR' },
      })

      expect(res.statusCode).toBe(200)
      expect(prisma.community.update.mock.calls[0][0].data.context).toBe('JDR')
    })

    // Tous les contextes du registre des modes (COMMUNITY_CONTEXTS, 2026-11-13)
    it.each([...COMMUNITY_CONTEXTS])('should accept the %s context', async (context) => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.community.update.mockResolvedValue(mockCommunity({ context }))

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { context },
      })

      expect(res.statusCode).toBe(200)
      expect(prisma.community.update.mock.calls[0][0].data.context).toBe(context)
    })

    // Cadrage de la couverture (2026-12-04) : zoom borné par COVER_ZOOM (@spok/shared), sous 100 accepté
    it('should accept a cover zoom down to COVER_ZOOM.min and reject below', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.community.update.mockResolvedValue(mockCommunity({ coverZoom: COVER_ZOOM.min }))
      const patch = (coverZoom: number) => app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { coverZoom },
      })

      expect((await patch(COVER_ZOOM.min)).statusCode).toBe(200)
      expect(prisma.community.update.mock.calls[0][0].data.coverZoom).toBe(COVER_ZOOM.min)
      expect((await patch(COVER_ZOOM.min - 1)).statusCode).toBe(400)
      expect((await patch(COVER_ZOOM.max + 1)).statusCode).toBe(400)
    })

    it('should reject an unknown context', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { context: 'WIKI' },
      })

      expect(res.statusCode).toBe(400)
    })

    it('should cancel a pending publication request when the OWNER keeps PRIVATE', async () => {
      prisma.community.findUnique.mockResolvedValue(mockCommunity({ pendingVisibility: 'READONLY' }))
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.community.update.mockResolvedValue(mockCommunity())

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { visibility: 'PRIVATE' },
      })

      expect(res.statusCode).toBe(200)
      expect(prisma.community.update.mock.calls[0][0].data).toMatchObject({ pendingVisibility: null })
    })

    it('should apply PRIVATE → OPEN directly for an admin in admin mode', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
      prisma.communityMembership.findUnique.mockResolvedValue(null)
      prisma.community.update.mockResolvedValue(mockCommunity({ visibility: 'OPEN' }))

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}`, 'x-admin-mode': 'true' },
        payload: { visibility: 'OPEN' },
      })

      expect(res.statusCode).toBe(200)
      const data = prisma.community.update.mock.calls[0][0].data
      expect(data.visibility).toBe('OPEN')
      expect('isPublic' in data).toBe(false)
    })

    it('should apply a switch back to PRIVATE immediately and clear any pending request', async () => {
      prisma.community.findUnique.mockResolvedValue(mockCommunity({ visibility: 'OPEN', isPublic: true }))
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.community.update.mockResolvedValue(mockCommunity())

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { visibility: 'PRIVATE' },
      })

      expect(res.statusCode).toBe(200)
      const data = prisma.community.update.mock.calls[0][0].data
      expect(data.visibility).toBe('PRIVATE')
      expect(data.pendingVisibility).toBeNull()
    })

    it('should apply OPEN → READONLY immediately (already public)', async () => {
      prisma.community.findUnique.mockResolvedValue(mockCommunity({ visibility: 'OPEN', isPublic: true }))
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.community.update.mockResolvedValue(mockCommunity({ visibility: 'READONLY' }))

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { visibility: 'READONLY' },
      })

      expect(res.statusCode).toBe(200)
      expect(prisma.community.update.mock.calls[0][0].data.visibility).toBe('READONLY')
    })

    it('should update name as OWNER', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.community.update.mockResolvedValue(mockCommunity({ name: 'Renamed' }))

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Renamed' },
      })

      expect(res.statusCode).toBe(200)
    })

    // Contexte d'usage : modifiable par le OWNER, null remet le neutre
    it('should update context as OWNER and allow resetting it to null', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.community.update.mockResolvedValue(mockCommunity({ context: 'PROJECT' }))

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { context: 'PROJECT' },
      })

      expect(res.statusCode).toBe(200)
      expect(prisma.community.update.mock.calls[0][0].data.context).toBe('PROJECT')

      prisma.community.update.mockResolvedValue(mockCommunity({ context: null }))
      const reset = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { context: null },
      })

      expect(reset.statusCode).toBe(200)
      expect(prisma.community.update.mock.calls[1][0].data.context).toBeNull()
    })

    // Depuis 817927f : seul le OWNER peut modifier la communauté (plus les ADMIN)
    it('should reject update by community ADMIN', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'ADMIN' }))

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Admin Renamed' },
      })

      expect(res.statusCode).toBe(403)
    })

    it('should reject update by MEMBER', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'MEMBER' }))

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Nope' },
      })

      expect(res.statusCode).toBe(403)
    })

    it('should return 404 for non-member', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(null)

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Ghost' },
      })

      expect(res.statusCode).toBe(404)
    })
  })

  // ─── DELETE COMMUNITY ─────────────────────────────────────────

  describe('DELETE /communities/:id', () => {
    it('should delete community as OWNER (orphan spaces)', async () => {
      prisma.community.findUnique.mockResolvedValue(mockCommunity())
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.space.findMany.mockResolvedValue([]) // no spaces
      prisma.communityMembership.deleteMany.mockResolvedValue({ count: 1 })
      prisma.community.delete.mockResolvedValue(mockCommunity())

      const res = await app.inject({
        method: 'DELETE',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(200)
      expect(res.json().success).toBe(true)
    })

    it('should delete with cascade (delete children)', async () => {
      prisma.community.findUnique.mockResolvedValue(mockCommunity())
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.space.findMany
        .mockResolvedValueOnce([{ id: 'sp-1', communityId: COM_ID, parentId: null, name: 'Space 1', type: 'GROUP' }]) // community spaces
        .mockResolvedValueOnce([]) // descendants of sp-1
      prisma.item.findMany.mockResolvedValue([]) // no items
      prisma.spaceMembership.deleteMany.mockResolvedValue({ count: 0 })
      prisma.space.delete.mockResolvedValue({})
      prisma.communityMembership.deleteMany.mockResolvedValue({ count: 1 })
      prisma.community.delete.mockResolvedValue(mockCommunity())

      const res = await app.inject({
        method: 'DELETE',
        url: `/communities/${COM_ID}?deleteChildren=true`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(200)
    })

    it('should reject delete by non-OWNER', async () => {
      prisma.community.findUnique.mockResolvedValue(mockCommunity())
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'ADMIN' }))

      const res = await app.inject({
        method: 'DELETE',
        url: `/communities/${COM_ID}`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(403)
    })

    it('should return 404 for non-existent community', async () => {
      prisma.community.findUnique.mockResolvedValue(null)

      const res = await app.inject({
        method: 'DELETE',
        url: '/communities/non-existent',
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(404)
    })
  })

  // ─── JOIN COMMUNITY ───────────────────────────────────────────

  describe('POST /communities/:id/join', () => {
    it('should join a public community', async () => {
      prisma.community.findUnique.mockResolvedValue(mockCommunity({ isPublic: true, visibility: 'OPEN' }))
      prisma.communityMembership.findUnique.mockResolvedValue(null)
      prisma.communityMembership.create.mockResolvedValue(mockComMembership({ role: 'MEMBER' }))
      prisma.space.findMany.mockResolvedValue([]) // auto-join des espaces à defaultRole

      const res = await app.inject({
        method: 'POST',
        url: `/communities/${COM_ID}/join`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(200)
      expect(res.json().success).toBe(true)
    })

    it('should reject join of private community', async () => {
      prisma.community.findUnique.mockResolvedValue(mockCommunity({ isPublic: false }))

      const res = await app.inject({
        method: 'POST',
        url: `/communities/${COM_ID}/join`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(403)
    })

    it('should reject if already a member', async () => {
      prisma.community.findUnique.mockResolvedValue(mockCommunity({ isPublic: true, visibility: 'OPEN' }))
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership())

      const res = await app.inject({
        method: 'POST',
        url: `/communities/${COM_ID}/join`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(409)
    })

    it('should return 404 for non-existent community', async () => {
      prisma.community.findUnique.mockResolvedValue(null)

      const res = await app.inject({
        method: 'POST',
        url: '/communities/non-existent/join',
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(404)
    })
  })

  // ─── LEAVE COMMUNITY ─────────────────────────────────────────

  describe('POST /communities/:id/leave', () => {
    it('should leave as MEMBER (cascade space memberships)', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'MEMBER' }))
      prisma.space.findMany.mockResolvedValue([{ id: 'sp-1' }, { id: 'sp-2' }])
      prisma.spaceMembership.deleteMany.mockResolvedValue({ count: 2 })
      prisma.communityMembership.delete.mockResolvedValue({})

      const res = await app.inject({
        method: 'POST',
        url: `/communities/${COM_ID}/leave`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(200)
      expect(prisma.spaceMembership.deleteMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, spaceId: { in: ['sp-1', 'sp-2'] } },
      })
    })

    it('should prevent OWNER from leaving', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))

      const res = await app.inject({
        method: 'POST',
        url: `/communities/${COM_ID}/leave`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(403)
    })

    it('should return 404 if not a member', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(null)

      const res = await app.inject({
        method: 'POST',
        url: `/communities/${COM_ID}/leave`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(404)
    })
  })

  // ─── GET MEMBERS ──────────────────────────────────────────────

  describe('GET /communities/:id/members', () => {
    it('should list members', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership())
      prisma.community.findUnique.mockResolvedValue(mockCommunity())
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })
      prisma.communityMembership.findMany.mockResolvedValue([
        {
          id: 'cmem-1',
          userId: USER_ID,
          role: 'OWNER',
          joinedAt: new Date(),
          user: { id: USER_ID, email: 'test@test.com', name: 'Test' },
        },
      ])

      const res = await app.inject({
        method: 'GET',
        url: `/communities/${COM_ID}/members`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(200)
      const body = res.json()
      expect(body).toHaveLength(1)
      expect(body[0].role).toBe('OWNER')
    })

    // Règle members-email-scope
    const memberRow = { id: 'cmem-1', userId: USER_ID, role: 'OWNER', joinedAt: new Date(), user: { id: USER_ID, email: 'test@test.com', name: 'Test' } }

    it('should hide emails from the community owner', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.community.findUnique.mockResolvedValue(mockCommunity())
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })
      prisma.communityMembership.findMany.mockResolvedValue([memberRow])

      const res = await app.inject({ method: 'GET', url: `/communities/${COM_ID}/members`, headers: { authorization: `Bearer ${token}` } })

      expect(res.json()[0]).not.toHaveProperty('email')
    })

    it('should give emails to an admin in admin mode', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.community.findUnique.mockResolvedValue(mockCommunity())
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
      prisma.communityMembership.findMany.mockResolvedValue([memberRow])

      const res = await app.inject({ method: 'GET', url: `/communities/${COM_ID}/members`, headers: { authorization: `Bearer ${token}`, 'x-admin-mode': 'true' } })

      expect(res.json()[0].email).toBe('test@test.com')
    })

    it('should give names and roles without emails to a simple member', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'MEMBER' }))
      prisma.community.findUnique.mockResolvedValue(mockCommunity())
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })
      prisma.communityMembership.findMany.mockResolvedValue([memberRow])

      const res = await app.inject({ method: 'GET', url: `/communities/${COM_ID}/members`, headers: { authorization: `Bearer ${token}` } })

      expect(res.json()[0]).toMatchObject({ name: 'Test', role: 'OWNER' })
      expect(res.json()[0]).not.toHaveProperty('email')
    })

    it('should give no emails to a logged-in non-member of a public community', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(null)
      prisma.community.findUnique.mockResolvedValue(mockCommunity({ visibility: 'OPEN' }))
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })
      prisma.communityMembership.findMany.mockResolvedValue([memberRow])

      const res = await app.inject({ method: 'GET', url: `/communities/${COM_ID}/members`, headers: { authorization: `Bearer ${token}` } })

      expect(res.statusCode).toBe(200)
      expect(res.json()[0]).not.toHaveProperty('email')
    })

    it('should reject an anonymous visitor', async () => {
      const res = await app.inject({ method: 'GET', url: `/communities/${COM_ID}/members` })

      expect(res.statusCode).toBe(401)
    })

    it('should return 404 for non-member', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(null)

      const res = await app.inject({
        method: 'GET',
        url: `/communities/${COM_ID}/members`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(404)
    })

    it('should return 404 for non-member when isPublic is stale but visibility is PRIVATE', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(null)
      prisma.community.findUnique.mockResolvedValue(mockCommunity({ isPublic: true, visibility: 'PRIVATE' }))
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })

      const res = await app.inject({
        method: 'GET',
        url: `/communities/${COM_ID}/members`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(404)
    })
  })

  // ─── INVITE MEMBER ────────────────────────────────────────────

  describe('POST /communities/:id/invite', () => {
    // Depuis le système d'invitations : POST /invite crée une Invitation (token + email),
    // plus une adhésion directe.
    it('should invite a user as OWNER', async () => {
      prisma.community.findUnique.mockResolvedValue({ name: 'Test Community' })
      prisma.communityMembership.findUnique
        .mockResolvedValueOnce({ ...mockComMembership({ role: 'OWNER' }), community: { name: 'Test Community' } }) // caller
        .mockResolvedValueOnce(null) // invited not already member
      prisma.user.findUnique
        .mockResolvedValueOnce({ id: 'user-2', email: 'new@test.com', name: 'New' }) // invited lookup
        .mockResolvedValueOnce({ name: 'Test' }) // inviter name
      prisma.invitation.findFirst.mockResolvedValue(null)
      prisma.invitation.create.mockResolvedValue({
        id: 'inv-1',
        email: 'new@test.com',
        role: 'MEMBER',
        communityId: COM_ID,
        token: 'tok-123',
        status: 'PENDING',
      })

      const res = await app.inject({
        method: 'POST',
        url: `/communities/${COM_ID}/invite`,
        headers: { authorization: `Bearer ${token}` },
        payload: { email: 'new@test.com', role: 'MEMBER' },
      })

      expect(res.statusCode).toBe(201)
      expect(res.json().email).toBe('new@test.com')
      expect(prisma.invitation.create).toHaveBeenCalledOnce()
    })

    it('should reject invite by MEMBER', async () => {
      prisma.community.findUnique.mockResolvedValue({ name: 'Test Community' })
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'MEMBER' }))

      const res = await app.inject({
        method: 'POST',
        url: `/communities/${COM_ID}/invite`,
        headers: { authorization: `Bearer ${token}` },
        payload: { email: 'new@test.com', role: 'MEMBER' },
      })

      expect(res.statusCode).toBe(403)
    })

    // Un email inconnu n'est plus une erreur : l'invitation par token permet
    // d'inviter quelqu'un qui n'a pas encore de compte.
    it('should invite an unknown email (no account yet)', async () => {
      prisma.community.findUnique.mockResolvedValue({ name: 'Test Community' })
      prisma.communityMembership.findUnique.mockResolvedValue({ ...mockComMembership({ role: 'OWNER' }), community: { name: 'Test Community' } })
      prisma.user.findUnique.mockResolvedValue(null)
      prisma.invitation.findFirst.mockResolvedValue(null)
      prisma.invitation.create.mockResolvedValue({
        id: 'inv-2',
        email: 'ghost@test.com',
        role: 'MEMBER',
        communityId: COM_ID,
        token: 'tok-456',
        status: 'PENDING',
      })

      const res = await app.inject({
        method: 'POST',
        url: `/communities/${COM_ID}/invite`,
        headers: { authorization: `Bearer ${token}` },
        payload: { email: 'ghost@test.com', role: 'MEMBER' },
      })

      expect(res.statusCode).toBe(201)
      expect(res.json().email).toBe('ghost@test.com')
    })

    it('should reject invite for already-member', async () => {
      prisma.community.findUnique.mockResolvedValue({ name: 'Test Community' })
      prisma.communityMembership.findUnique
        .mockResolvedValueOnce(mockComMembership({ role: 'OWNER' }))
        .mockResolvedValueOnce(mockComMembership({ userId: 'user-2' }))
      prisma.user.findUnique.mockResolvedValue({ id: 'user-2', email: 'dup@test.com', name: 'Dup' })

      const res = await app.inject({
        method: 'POST',
        url: `/communities/${COM_ID}/invite`,
        headers: { authorization: `Bearer ${token}` },
        payload: { email: 'dup@test.com', role: 'MEMBER' },
      })

      expect(res.statusCode).toBe(409)
    })
  })

  // ─── REMOVE MEMBER ────────────────────────────────────────────

  describe('DELETE /communities/:id/members/:memberId', () => {
    it('should remove a MEMBER as OWNER', async () => {
      prisma.communityMembership.findUnique
        .mockResolvedValueOnce(mockComMembership({ role: 'OWNER' }))
        .mockResolvedValueOnce({ id: 'cmem-2', userId: 'user-2', communityId: COM_ID, role: 'MEMBER' })
      prisma.communityMembership.delete.mockResolvedValue({})

      const res = await app.inject({
        method: 'DELETE',
        url: `/communities/${COM_ID}/members/cmem-2`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(200)
      expect(res.json().success).toBe(true)
    })

    it('should prevent removing the OWNER', async () => {
      prisma.communityMembership.findUnique
        .mockResolvedValueOnce(mockComMembership({ role: 'OWNER' }))
        .mockResolvedValueOnce({ id: 'cmem-owner', userId: 'owner', communityId: COM_ID, role: 'OWNER' })

      const res = await app.inject({
        method: 'DELETE',
        url: `/communities/${COM_ID}/members/cmem-owner`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(403)
    })

    it('should prevent ADMIN from removing another ADMIN', async () => {
      prisma.communityMembership.findUnique
        .mockResolvedValueOnce(mockComMembership({ role: 'ADMIN' }))
        .mockResolvedValueOnce({ id: 'cmem-a2', userId: 'admin-2', communityId: COM_ID, role: 'ADMIN' })

      const res = await app.inject({
        method: 'DELETE',
        url: `/communities/${COM_ID}/members/cmem-a2`,
        headers: { authorization: `Bearer ${token}` },
      })

      expect(res.statusCode).toBe(403)
    })
  })

  // ─── UPDATE MEMBER ROLE ───────────────────────────────────────

  describe('PATCH /communities/:id/members/:memberId', () => {
    it('should update role as OWNER', async () => {
      prisma.communityMembership.findUnique
        .mockResolvedValueOnce(mockComMembership({ role: 'OWNER' }))
        .mockResolvedValueOnce({ id: 'cmem-2', userId: 'user-2', communityId: COM_ID, role: 'MEMBER' })
      prisma.communityMembership.update.mockResolvedValue({
        id: 'cmem-2',
        userId: 'user-2',
        role: 'ADMIN',
        joinedAt: new Date(),
        user: { id: 'user-2', email: 'u2@test.com', name: 'User 2' },
      })

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}/members/cmem-2`,
        headers: { authorization: `Bearer ${token}` },
        payload: { role: 'ADMIN' },
      })

      expect(res.statusCode).toBe(200)
      expect(res.json().role).toBe('ADMIN')
    })

    it('should reject role change by non-OWNER', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'ADMIN' }))

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}/members/cmem-2`,
        headers: { authorization: `Bearer ${token}` },
        payload: { role: 'MEMBER' },
      })

      expect(res.statusCode).toBe(403)
    })

    // Multi-OWNER autorisé : rétrograder un OWNER n'est refusé que s'il est le dernier.
    it('should reject demoting the last OWNER', async () => {
      prisma.communityMembership.findUnique
        .mockResolvedValueOnce(mockComMembership({ role: 'OWNER' }))
        .mockResolvedValueOnce({ id: 'cmem-owner', userId: 'owner', communityId: COM_ID, role: 'OWNER' })
      prisma.communityMembership.count.mockResolvedValue(1) // dernier owner

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}/members/cmem-owner`,
        headers: { authorization: `Bearer ${token}` },
        payload: { role: 'MEMBER' },
      })

      expect(res.statusCode).toBe(403)
    })

    it('should allow promoting a member to OWNER (multi-owner)', async () => {
      prisma.communityMembership.findUnique
        .mockResolvedValueOnce(mockComMembership({ role: 'OWNER' }))
        .mockResolvedValueOnce({ id: 'cmem-2', userId: 'user-2', communityId: COM_ID, role: 'MEMBER' })
      prisma.communityMembership.update.mockResolvedValue({
        id: 'cmem-2',
        userId: 'user-2',
        role: 'OWNER',
        joinedAt: new Date(),
        user: { id: 'user-2', email: 'u2@test.com', name: 'User 2' },
      })

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}/members/cmem-2`,
        headers: { authorization: `Bearer ${token}` },
        payload: { role: 'OWNER' },
      })

      expect(res.statusCode).toBe(200)
      expect(res.json().role).toBe('OWNER')
    })
  })

  // Règle : le mode admin voit et fait tout — un admin global non membre, header X-Admin-Mode,
  // passe toutes les gardes OWNER de gestion ; sans le header (ou non admin), refus inchangé.
  describe('Mode admin (admin global non membre)', () => {
    const adminHeaders = () => ({ authorization: `Bearer ${token}`, 'x-admin-mode': 'true' })

    it('should delete community as admin in admin mode', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
      prisma.community.findUnique.mockResolvedValue(mockCommunity())
      prisma.communityMembership.findUnique.mockResolvedValue(null)
      prisma.space.findMany.mockResolvedValue([])
      prisma.communityMembership.deleteMany.mockResolvedValue({ count: 1 })
      prisma.community.delete.mockResolvedValue(mockCommunity())

      const res = await app.inject({ method: 'DELETE', url: `/communities/${COM_ID}`, headers: adminHeaders() })

      expect(res.statusCode).toBe(200)
    })

    it('should remove a member as admin in admin mode', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
      prisma.communityMembership.findUnique.mockResolvedValue({ id: 'cmem-2', userId: 'user-2', communityId: COM_ID, role: 'MEMBER' })
      prisma.communityMembership.delete.mockResolvedValue({})

      const res = await app.inject({ method: 'DELETE', url: `/communities/${COM_ID}/members/cmem-2`, headers: adminHeaders() })

      expect(res.statusCode).toBe(200)
    })

    it('should change a member role as admin in admin mode', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
      prisma.communityMembership.findUnique.mockResolvedValue({ id: 'cmem-2', userId: 'user-2', communityId: COM_ID, role: 'MEMBER' })
      prisma.communityMembership.update.mockResolvedValue({
        id: 'cmem-2',
        userId: 'user-2',
        role: 'OWNER',
        joinedAt: new Date(),
        user: { id: 'user-2', email: 'u2@test.com', name: 'User 2' },
      })

      const res = await app.inject({
        method: 'PATCH',
        url: `/communities/${COM_ID}/members/cmem-2`,
        headers: adminHeaders(),
        payload: { role: 'OWNER' },
      })

      expect(res.statusCode).toBe(200)
    })

    it('should still reject a non-admin user sending the admin header', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })
      prisma.community.findUnique.mockResolvedValue(mockCommunity())
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'MEMBER' }))

      const res = await app.inject({ method: 'DELETE', url: `/communities/${COM_ID}`, headers: adminHeaders() })

      expect(res.statusCode).toBe(403)
    })

    it('should reject an admin without admin mode', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
      prisma.community.findUnique.mockResolvedValue(mockCommunity())
      prisma.communityMembership.findUnique.mockResolvedValue(null)

      const res = await app.inject({ method: 'DELETE', url: `/communities/${COM_ID}`, headers: { authorization: `Bearer ${token}` } })

      expect(res.statusCode).toBe(403)
    })
  })

  // Règle member-candidates-scope : jamais la liste de tous les comptes hors mode admin
  describe('personnes ajoutables', () => {
    it('hors mode admin : limite aux communautés partagées, sans e-mail', async () => {
      prisma.communityMembership.findUnique.mockResolvedValue(mockComMembership({ role: 'OWNER' }))
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })

      const res = await app.inject({ method: 'GET', url: `/communities/${COM_ID}/available-users`, headers: { authorization: `Bearer ${token}` } })

      expect(res.statusCode).toBe(200)
      const query = prisma.user.findMany.mock.calls[0][0]
      expect(query.where.communityMemberships).toEqual({ some: { community: { memberships: { some: { userId: USER_ID } } } } })
      expect(query.select).not.toHaveProperty('email')
    })

    it('mode admin : tous les comptes actifs, avec e-mail', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })

      const res = await app.inject({ method: 'GET', url: `/communities/${COM_ID}/available-users`, headers: { authorization: `Bearer ${token}`, 'x-admin-mode': 'true' } })

      expect(res.statusCode).toBe(200)
      const query = prisma.user.findMany.mock.calls[0][0]
      expect(query.where).not.toHaveProperty('communityMemberships')
      expect(query.select.email).toBe(true)
    })

    it('ajout direct refusé pour une personne sans communauté partagée', async () => {
      prisma.communityMembership.findUnique.mockResolvedValueOnce(mockComMembership({ role: 'OWNER' })).mockResolvedValueOnce(null)
      prisma.user.findUnique.mockResolvedValue({ id: 'user-2', globalRole: 'USER' })
      prisma.user.findFirst.mockResolvedValue(null)

      const res = await app.inject({
        method: 'POST', url: `/communities/${COM_ID}/members`, headers: { authorization: `Bearer ${token}` }, payload: { userId: 'user-2', role: 'MEMBER' },
      })

      expect(res.statusCode).toBe(403)
      expect(prisma.communityMembership.create).not.toHaveBeenCalled()
    })

    it('ajout direct accepté pour une personne qui partage une communauté', async () => {
      prisma.communityMembership.findUnique.mockResolvedValueOnce(mockComMembership({ role: 'OWNER' })).mockResolvedValueOnce(null)
      prisma.user.findUnique.mockResolvedValue({ id: 'user-2', globalRole: 'USER' })
      prisma.user.findFirst.mockResolvedValue({ id: 'user-2' })
      prisma.communityMembership.create.mockResolvedValue({ id: 'm2', userId: 'user-2', role: 'MEMBER', joinedAt: new Date(), user: { id: 'user-2', email: 'b@x.fr', name: 'B' } })

      const res = await app.inject({
        method: 'POST', url: `/communities/${COM_ID}/members`, headers: { authorization: `Bearer ${token}` }, payload: { userId: 'user-2', role: 'MEMBER' },
      })

      expect(res.statusCode).toBe(200)
    })
  })
})
