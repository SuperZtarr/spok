/* Tests de withLiveSessionStatus : état de séance par espace (PREPARED / LIVE / ENDED), null pour un espace ordinaire,
 * une seule requête groupée, liste vide sans requête. */
import { describe, it, expect } from 'vitest'
import { createMockPrisma } from '../test/helpers.js'
import { withLiveSessionStatus } from './liveSessionStatus.js'

describe('withLiveSessionStatus', () => {
  it('ajoute l\'état de la séance de chaque espace de séance, null sinon', async () => {
    const prisma = createMockPrisma()
    prisma.liveSession.findMany.mockResolvedValue([
      { spaceId: 's-prep', status: 'PREPARED' }, { spaceId: 's-live', status: 'LIVE' }, { spaceId: 's-end', status: 'ENDED' },
    ])
    const res = await withLiveSessionStatus(prisma as any, [{ id: 's-prep' }, { id: 's-live' }, { id: 's-end' }, { id: 'normal', name: 'X' }])
    expect(res.map((s) => s.liveSessionStatus)).toEqual(['PREPARED', 'LIVE', 'ENDED', null])
    expect(res[3]).toMatchObject({ id: 'normal', name: 'X' })
    expect(prisma.liveSession.findMany).toHaveBeenCalledTimes(1)
    expect(prisma.liveSession.findMany).toHaveBeenCalledWith({ where: { spaceId: { in: ['s-prep', 's-live', 's-end', 'normal'] } }, select: { spaceId: true, status: true } })
  })

  it('liste vide : aucune requête', async () => {
    const prisma = createMockPrisma()
    expect(await withLiveSessionStatus(prisma as any, [])).toEqual([])
    expect(prisma.liveSession.findMany).not.toHaveBeenCalled()
  })
})
