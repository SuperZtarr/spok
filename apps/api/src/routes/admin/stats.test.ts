/*
 * TNR des statistiques admin comptées une fois par semaine (élément SPOK cmx5x80dj0435yzo5mywiw127, 2026-12-09) :
 * GET /admin/stats lit le comptage gardé sans recompter (sauf s'il n'en existe aucun), POST /admin/stats/recount recompte,
 * la surveillance ne recompte qu'au-delà de ADMIN_STATS_REFRESH_DAYS, la période ne fait que découper l'activité.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import Fastify, { FastifyInstance } from 'fastify'
import fp from 'fastify-plugin'
import sensible from '@fastify/sensible'
import { ADMIN_STATS_REFRESH_DAYS, type AdminStatsSnapshot } from '@spok/shared'
import { createMockPrisma, getTestToken, MockPrisma } from '../../test/helpers.js'
import { jwtPlugin } from '../../plugins/jwt.js'
import { adminAuthPlugin } from '../../plugins/adminAuth.js'
import { adminStatsRoutes } from './stats.js'
import { runAdminStatsWatch, sliceAdminStats } from '../../utils/adminStatsWatch.js'

const DAY = 24 * 3600_000

function snapshot(computedAt: Date): AdminStatsSnapshot {
  return {
    computedAt: computedAt.toISOString(),
    totals: { items: 5, contributions: 2, users: 1, spaces: 1 },
    timeSeries: [
      { date: '2020-01-01', itemsCreated: 3, itemsModified: 0, contributions: 0 },
      { date: new Date().toISOString().split('T')[0], itemsCreated: 2, itemsModified: 1, contributions: 2 },
    ],
    byType: [{ type: 'TASK', count: 5 }],
    topSpaces: [],
  }
}

function mockCounting(prisma: MockPrisma) {
  prisma.item.count.mockResolvedValue(9)
  prisma.contribution.count.mockResolvedValue(4)
  prisma.user.count.mockResolvedValue(2)
  prisma.space.count.mockResolvedValue(3)
  prisma.$queryRaw.mockResolvedValue([])
  prisma.appConfig.upsert.mockResolvedValue({})
}

async function buildApp() {
  const app = Fastify({ logger: false })
  const prisma = createMockPrisma()
  await app.register(sensible)
  await app.register(fp(async (f) => { f.decorate('prisma', prisma as any) }, { name: 'prisma' }))
  await app.register(jwtPlugin)
  await app.register(adminAuthPlugin)
  await app.register(adminStatsRoutes, { prefix: '/admin/stats' })
  await app.ready()
  return { app, prisma }
}

describe('Statistiques admin', () => {
  let app: FastifyInstance
  let prisma: MockPrisma
  let token: string

  beforeEach(async () => {
    ;({ app, prisma } = await buildApp())
    token = getTestToken(app, { userId: 'admin-id', email: 'admin@test.com' })
    prisma.user.findUnique.mockResolvedValue({ globalRole: 'ADMIN' })
  })
  const call = (method: 'GET' | 'POST', url: string) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${token}` } })

  it('GET lit le comptage gardé sans recompter', async () => {
    prisma.appConfig.findUnique.mockResolvedValue({ key: 'admin_stats_snapshot', value: snapshot(new Date()) })
    const res = await call('GET', '/admin/stats?period=all')
    expect(res.statusCode).toBe(200)
    expect(res.json().totals.items).toBe(5)
    expect(res.json().nextComputeAt).toBeTruthy()
    expect(prisma.item.count).not.toHaveBeenCalled()
    expect(prisma.appConfig.upsert).not.toHaveBeenCalled()
  })

  it('GET compte une fois quand aucun comptage n\'est gardé', async () => {
    prisma.appConfig.findUnique.mockResolvedValue(null)
    mockCounting(prisma)
    const res = await call('GET', '/admin/stats')
    expect(res.json().totals.items).toBe(9)
    expect(prisma.appConfig.upsert).toHaveBeenCalledOnce()
  })

  it('POST /recount recompte et garde le résultat', async () => {
    mockCounting(prisma)
    const res = await call('POST', '/admin/stats/recount')
    expect(res.statusCode).toBe(200)
    expect(res.json().totals).toEqual({ items: 9, contributions: 4, users: 2, spaces: 3 })
    expect(prisma.appConfig.upsert).toHaveBeenCalledOnce()
  })

  it('refuse un non-admin', async () => {
    prisma.user.findUnique.mockResolvedValue({ globalRole: 'USER' })
    const res = await call('POST', '/admin/stats/recount')
    expect(res.statusCode).toBe(403)
    expect(prisma.item.count).not.toHaveBeenCalled()
  })
})

describe('Comptage hebdomadaire', () => {
  it(`ne recompte pas avant ${ADMIN_STATS_REFRESH_DAYS} jours, recompte au-delà`, async () => {
    const prisma = createMockPrisma()
    mockCounting(prisma)
    prisma.appConfig.findUnique.mockResolvedValueOnce({ value: snapshot(new Date(Date.now() - (ADMIN_STATS_REFRESH_DAYS - 1) * DAY)) })
    expect(await runAdminStatsWatch(prisma as any)).toBe(false)
    prisma.appConfig.findUnique.mockResolvedValueOnce({ value: snapshot(new Date(Date.now() - (ADMIN_STATS_REFRESH_DAYS + 1) * DAY)) })
    expect(await runAdminStatsWatch(prisma as any)).toBe(true)
    expect(prisma.appConfig.upsert).toHaveBeenCalledOnce()
  })

  it('la période découpe l\'activité et complète les jours vides', () => {
    const s = sliceAdminStats(snapshot(new Date()), '7d')
    expect(s.timeSeries.some((d) => d.date === '2020-01-01')).toBe(false)
    expect(s.timeSeries.length).toBeGreaterThanOrEqual(7)
    expect(sliceAdminStats(snapshot(new Date()), 'all').timeSeries).toHaveLength(2)
  })
})
