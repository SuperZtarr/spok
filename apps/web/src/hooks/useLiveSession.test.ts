/* Tests de applyLiveEvent : convergence (deux présentateurs), fin/démarrage de séance, préparation, mode de diffusion. */
import { describe, it, expect, vi } from 'vitest'

vi.mock('../lib/api', () => ({ liveSessionsApi: {}, getValidAccessToken: vi.fn(), LIVE_API_URL: '/api' }))

import { applyLiveEvent } from './useLiveSession'

const user = { id: 'u', name: 'U' }
const newer = { id: 'e2', kind: 'DISPLAY' as const, createdAt: '2026-10-10T10:00:02.000Z', user, itemId: 'c2', itemTitle: 'B' }
const older = { ...newer, id: 'e1', createdAt: '2026-10-10T10:00:01.000Z', itemId: 'c1', itemTitle: 'A' }

describe('applyLiveEvent', () => {
  it('ignore un display plus ancien que le courant', () => {
    const state: any = { session: { currentEntryId: 'e2' }, entries: [newer], current: { entry: newer, item: { id: 'c2' }, children: [] } }
    const next = applyLiveEvent(state, { type: 'display', entry: older, displayed: { item: { id: 'c1' } as any, children: [] } })
    expect(next.current!.entry.id).toBe('e2')
    expect(next.entries.map((e) => e.id)).toEqual(['e1', 'e2'])
  })

  it('applique un display plus récent', () => {
    const state: any = { session: { currentEntryId: 'e1' }, entries: [older], current: { entry: older, item: { id: 'c1' }, children: [] } }
    const next = applyLiveEvent(state, { type: 'display', entry: newer, displayed: { item: { id: 'c2' } as any, children: [] } })
    expect(next.current!.item.id).toBe('c2')
    expect(next.session.currentEntryId).toBe('e2')
  })

  it('ended passe la séance à ENDED', () => {
    const state: any = { session: { status: 'LIVE', endedAt: null }, entries: [], current: null }
    expect(applyLiveEvent(state, { type: 'ended', endedAt: 'x' }).session.status).toBe('ENDED')
  })

  it('started passe la séance à LIVE', () => {
    const state: any = { session: { status: 'PREPARED', liveAt: null }, entries: [], current: null }
    const next = applyLiveEvent(state, { type: 'started', liveAt: 'x' })
    expect(next.session.status).toBe('LIVE')
    expect(next.session.liveAt).toBe('x')
  })

  it('agenda remplace la préparation', () => {
    const state: any = { session: {}, entries: [], agenda: [], current: null }
    const agenda: any = [{ id: 'a' }]
    expect(applyLiveEvent(state, { type: 'agenda', agenda }).agenda).toBe(agenda)
  })

  it('mode change le mode de la séance, rien d\'autre', () => {
    const state: any = { session: { diffusionMode: 'CONFIDENTIAL' }, entries: [], current: { entry: newer } }
    const next = applyLiveEvent(state, { type: 'mode', mode: 'OPEN' })
    expect(next.session.diffusionMode).toBe('OPEN')
    expect(next.current).toBe(state.current)
  })
})
