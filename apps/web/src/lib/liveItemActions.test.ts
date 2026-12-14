/* Tests de buildLiveItemActions / requestAddToAgenda : actions « Séance » selon séance active, statut et rôle ;
 * question « avec les sous-éléments ? » seulement si l'élément en a ; préférence « Tout verrouiller » transmise. */
import { describe, it, expect, vi } from 'vitest'

const api = vi.hoisted(() => ({ addToAgenda: vi.fn(async () => []), display: vi.fn(), sourceChildren: vi.fn() }))
vi.mock('./api', () => ({ liveSessionsApi: api }))
vi.mock('./queryClient', () => ({ queryClient: { setQueryData: vi.fn(), getQueryData: vi.fn() } }))

import { buildLiveItemActions, requestAddToAgenda } from './liveItemActions'
import { useActiveLiveSessionStore } from '../stores/activeLiveSession'

const info = (status: 'PREPARED' | 'LIVE' | 'ENDED', myRole: 'HOST' | 'PRESENTER' | 'PARTICIPANT' = 'HOST') =>
  ({ sessionId: 's', status, myRole, spaceName: 'X' })

describe('buildLiveItemActions', () => {
  it('aucune action sans séance active ou sur une séance terminée', () => {
    expect(buildLiveItemActions('i', null, 'sp')).toEqual([])
    expect(buildLiveItemActions('i', info('ENDED'), 'sp')).toEqual([])
  })
  it('participant : ajouter à la préparation, jamais présenter', () => {
    expect(buildLiveItemActions('i', info('LIVE', 'PARTICIPANT'), 'sp').map((a) => a.id)).toEqual(['live-add-agenda'])
  })
  it('séance préparée : seulement « Ajouter à la préparation »', () => {
    expect(buildLiveItemActions('i', info('PREPARED', 'PRESENTER'), 'sp').map((a) => a.id)).toEqual(['live-add-agenda'])
  })
  it('séance préparée : le libellé dit que la séance n\'est pas démarrée ; en direct, non', () => {
    expect(buildLiveItemActions('i', info('PREPARED'), 'sp')[0].label).toBe('Ajouter à la préparation de X (séance pas démarrée)')
    expect(buildLiveItemActions('i', info('LIVE'), 'sp')[0].label).toBe('Ajouter à la préparation de X')
  })
  it('séance en direct : ajouter + présenter', () => {
    expect(buildLiveItemActions('i', info('LIVE'), 'sp').map((a) => a.id)).toEqual(['live-add-agenda', 'live-present'])
  })

  it('requestAddToAgenda : sans sous-élément, ajoute directement', async () => {
    api.sourceChildren.mockResolvedValue({ count: 0 })
    await requestAddToAgenda('i', info('PREPARED'), 'sp')
    // Dernier argument : lockAll (préférence « Tout verrouiller » décochée par défaut)
    expect(api.addToAgenda).toHaveBeenCalledWith('s', 'i', undefined, false, false, false)
    expect(useActiveLiveSessionStore.getState().pendingAdd).toBeNull()
  })

  it('requestAddToAgenda : avec sous-éléments, pose la question', async () => {
    api.addToAgenda.mockClear()
    api.sourceChildren.mockResolvedValue({ count: 2 })
    await requestAddToAgenda('i', info('PREPARED'), 'sp')
    expect(api.addToAgenda).not.toHaveBeenCalled()
    expect(useActiveLiveSessionStore.getState().pendingAdd).toEqual({ itemId: 'i', count: 2 })
  })
})
