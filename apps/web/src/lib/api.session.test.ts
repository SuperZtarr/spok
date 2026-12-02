/* TNR fetchApi : un 401 ne déclenche l'expiration forcée (auth:logout) que s'il existe une session (bug 2026-10-21) ;
 * onglets qui partagent les jetons : refresh concurrent, jetons effacés ailleurs (bug cmx4ge1c201tkyzo5seoqsfzi). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { activityApi } from './api'
import { useAuthStore } from '../stores/auth'

vi.mock('../stores/theme', () => ({
  useThemeStore: { getState: () => ({ initTheme: vi.fn() }) },
}))

const json401 = () =>
  new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } })

describe('fetchApi — 401 et session', () => {
  let logoutEvents: number
  const onLogout = () => { logoutEvents++ }

  beforeEach(() => {
    localStorage.clear()
    logoutEvents = 0
    window.addEventListener('auth:logout', onLogout)
  })
  afterEach(() => {
    window.removeEventListener('auth:logout', onLogout)
    vi.unstubAllGlobals()
  })

  it('visiteur anonyme : simple erreur 401, pas de déconnexion forcée ni de refresh', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json401())
    vi.stubGlobal('fetch', fetchMock)

    await expect(activityApi.feed()).rejects.toMatchObject({ statusCode: 401 })
    expect(logoutEvents).toBe(0)
    expect(fetchMock).toHaveBeenCalledTimes(1) // aucun appel à /auth/refresh
  })

  it('session dont le refresh échoue : expiration forcée (auth:logout)', async () => {
    localStorage.setItem('accessToken', 'not-a-jwt')
    localStorage.setItem('auth-storage', JSON.stringify({ state: { refreshToken: 'rt' } }))
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(json401()))
    vi.stubGlobal('fetch', fetchMock)

    await expect(activityApi.feed()).rejects.toMatchObject({ statusCode: 401, code: 'SESSION_EXPIRED' })
    expect(logoutEvents).toBe(1)
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/auth/refresh'))).toBe(true)
  })
})

// Onglets partagés (bug cmx4ge1c201tkyzo5seoqsfzi, 2026-12-02) : un onglet ne reste jamais « connecté » en
// appelant l'API en anonyme après qu'un autre onglet a effacé ou renouvelé les jetons.
describe('fetchApi — plusieurs onglets', () => {
  let logoutEvents: number
  const onLogout = () => { logoutEvents++ }

  beforeEach(async () => {
    await new Promise((r) => setTimeout(r, 120)) // laisse retomber l'anti-boucle de clearAuth (100 ms)
    localStorage.clear()
    logoutEvents = 0
    window.addEventListener('auth:logout', onLogout)
  })
  afterEach(() => {
    window.removeEventListener('auth:logout', onLogout)
    vi.unstubAllGlobals()
    useAuthStore.setState({ user: null, accessToken: null, refreshToken: null, isAuthenticated: false })
    localStorage.clear()
  })

  it('jetons effacés par un autre onglet : expiration forcée, aucun appel anonyme', async () => {
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'u1' } as never })
    localStorage.removeItem('accessToken')
    const fetchMock = vi.fn().mockResolvedValue(json401())
    vi.stubGlobal('fetch', fetchMock)

    await expect(activityApi.feed()).rejects.toMatchObject({ statusCode: 401, code: 'SESSION_EXPIRED' })
    expect(logoutEvents).toBe(1)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refresh refusé car un autre onglet l\'a déjà renouvelé : reprise de ses jetons, pas de déconnexion', async () => {
    localStorage.setItem('accessToken', 'not-a-jwt')
    localStorage.setItem('auth-storage', JSON.stringify({ state: { refreshToken: 'rt-1' } }))
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).endsWith('/auth/refresh')) {
        // l'autre onglet a consommé rt-1 et rangé ses nouveaux jetons
        localStorage.setItem('accessToken', 'at-2')
        localStorage.setItem('auth-storage', JSON.stringify({ state: { refreshToken: 'rt-2' } }))
        return Promise.resolve(json401())
      }
      return Promise.resolve(new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } }))
    })
    vi.stubGlobal('fetch', fetchMock)

    await activityApi.feed()
    expect(logoutEvents).toBe(0)
    const last = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]
    expect((last[1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer at-2' })
    expect(useAuthStore.getState().refreshToken).toBe('rt-2')
  })

  it('déconnexion dans un autre onglet (événement storage) : cet onglet se déconnecte aussi', () => {
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'u1' } as never })
    localStorage.removeItem('auth-storage')
    window.dispatchEvent(new StorageEvent('storage', { key: 'auth-storage' }))
    expect(logoutEvents).toBe(1)
  })
})
