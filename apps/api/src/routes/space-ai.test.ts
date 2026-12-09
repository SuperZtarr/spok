/* Route des actions IA (routes/space-ai.ts) : refus sans accès, IA non configurée, action inconnue, espace vide,
   limite quotidienne par utilisateur (seules les réponses réussies comptent), limite gratuite de Mistral atteinte → 429
   lisible, mode admin vérifié non limité ; GET /:id/ai/quota (compteur, ne consomme rien). Mistral est simulé (utils/mistral.ts) ; le prompt est testé dans
   utils/aiSpacePrompt.test.ts, la lecture de la réponse dans utils/mistral.test.ts. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import Fastify, { type FastifyInstance } from 'fastify'
import sensible from '@fastify/sensible'
import { AI_DAILY_LIMIT_PER_USER } from '@spok/shared'
import { createMockPrisma, getTestToken, type MockPrisma } from '../test/helpers.js'
import { jwtPlugin } from '../plugins/jwt.js'

const generate = vi.fn()
vi.mock('../utils/mistral.js', async (orig) => {
  const actual = await orig<typeof import('../utils/mistral.js')>()
  return { ...actual, generateWithMistral: (...args: unknown[]) => generate(...args) }
})

import { spaceAiRoutes } from './space-ai.js'
import { AiProviderError } from '../utils/mistral.js'
import { resetAiQuota } from '../utils/aiQuota.js'

const item = {
  id: 'i1', type: 'TASK', title: 'Tâche', description: null, status: 'todo', priority: null, startDate: null, endDate: null,
  dueDate: null, parentId: null, assignedToName: null, assignedTo: null, tags: [], relationsFrom: [],
}

describe('routes space-ai', () => {
  let app: FastifyInstance
  let prisma: MockPrisma
  let auth: { authorization: string }
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url: '/spaces/s1/ai', headers: { ...auth, ...headers }, payload: body as any })

  beforeEach(async () => {
    process.env.MISTRAL_API_KEY = 'test-key'
    resetAiQuota()
    generate.mockReset().mockResolvedValue('## Synthèse\nTout va bien.')
    app = Fastify({ logger: false })
    prisma = createMockPrisma()
    await app.register(sensible)
    app.decorate('prisma', prisma as any)
    await app.register(jwtPlugin)
    await app.register(spaceAiRoutes, { prefix: '/spaces' })
    await app.ready()
    auth = { authorization: `Bearer ${getTestToken(app)}` }
    prisma.spaceMembership.findUnique.mockResolvedValue({ role: 'VIEWER' })
    prisma.space.findUnique.mockResolvedValue({ name: 'Espace', description: null, communityId: null })
    prisma.item.findMany.mockResolvedValue([item])
  })

  afterEach(() => { delete process.env.MISTRAL_API_KEY })

  it('refusé sans accès à l\'espace', async () => {
    prisma.spaceMembership.findUnique.mockResolvedValue(null)
    prisma.space.findUnique.mockResolvedValue(null)
    const res = await post({ action: 'space-summary' })
    expect(res.statusCode).toBe(404)
    expect(generate).not.toHaveBeenCalled()
  })

  it('action inconnue → 400', async () => {
    expect((await post({ action: 'autre' })).statusCode).toBe(400)
  })

  it('IA non configurée → 503', async () => {
    delete process.env.MISTRAL_API_KEY
    expect((await post({ action: 'space-summary' })).statusCode).toBe(503)
  })

  it('lecture seule suffit : renvoie la réponse et le reste du jour', async () => {
    const res = await post({ action: 'space-summary' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ action: 'space-summary', text: '## Synthèse\nTout va bien.', itemCount: 1, truncated: false, remaining: AI_DAILY_LIMIT_PER_USER - 1 })
    expect(generate.mock.calls[0][0]).toContain('[TASK] Tâche')
  })

  it('espace vide → 400 sans appeler l\'IA', async () => {
    prisma.item.findMany.mockResolvedValue([])
    expect((await post({ action: 'space-summary' })).statusCode).toBe(400)
    expect(generate).not.toHaveBeenCalled()
  })

  it('limite quotidienne atteinte → 429 ; un échec de l\'IA ne compte pas', async () => {
    generate.mockRejectedValueOnce(new AiProviderError('failed', 'erreur'))
    expect((await post({ action: 'space-summary' })).statusCode).toBe(502)
    for (let i = 0; i < AI_DAILY_LIMIT_PER_USER; i++) expect((await post({ action: 'space-summary' })).statusCode).toBe(200)
    const res = await post({ action: 'space-summary' })
    expect(res.statusCode).toBe(429)
    expect(res.json().message).toContain('par jour')
  })

  it('limite gratuite de Mistral atteinte → 429 avec le message de l\'IA', async () => {
    generate.mockRejectedValue(new AiProviderError('quota', 'La limite gratuite de l\'IA est atteinte'))
    const res = await post({ action: 'space-summary' })
    expect(res.statusCode).toBe(429)
    expect(res.json().message).toContain('limite gratuite')
  })

  it('mode admin d\'un vrai admin : non limité', async () => {
    prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
    const res = await post({ action: 'space-summary' }, { 'x-admin-mode': 'true' })
    expect(res.statusCode).toBe(200)
    expect(res.json().remaining).toBeNull()
  })

  it('en-tête admin sans rôle ADMIN : limité', async () => {
    prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })
    const res = await post({ action: 'space-summary' }, { 'x-admin-mode': 'true' })
    expect(res.json().remaining).toBe(AI_DAILY_LIMIT_PER_USER - 1)
  })

  describe('GET /:id/ai/quota', () => {
    const quota = (headers: Record<string, string> = {}) =>
      app.inject({ method: 'GET', url: '/spaces/s1/ai/quota', headers: { ...auth, ...headers } })

    it('refusé sans accès à l\'espace', async () => {
      prisma.spaceMembership.findUnique.mockResolvedValue(null)
      prisma.space.findUnique.mockResolvedValue(null)
      expect((await quota()).statusCode).toBe(404)
    })

    it('reste du jour, sans rien consommer, puis décompte après une analyse', async () => {
      expect((await quota()).json()).toEqual({ remaining: AI_DAILY_LIMIT_PER_USER, limit: AI_DAILY_LIMIT_PER_USER })
      expect((await quota()).json().remaining).toBe(AI_DAILY_LIMIT_PER_USER)
      await post({ action: 'space-summary' })
      expect((await quota()).json().remaining).toBe(AI_DAILY_LIMIT_PER_USER - 1)
      expect(generate).toHaveBeenCalledTimes(1)
    })

    it('mode admin d\'un vrai admin : non limité (null)', async () => {
      prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
      expect((await quota({ 'x-admin-mode': 'true' })).json().remaining).toBeNull()
    })
  })
})
