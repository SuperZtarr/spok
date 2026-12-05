/* Appel à Mistral (utils/mistral.ts), fetch simulé : requête (adresse, clé en Bearer, modèle), réponse en chaîne ou en
   morceaux, 429 → reason 'quota', autre erreur ou réponse vide → reason 'failed'. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { AiProviderError, generateWithMistral, MISTRAL_DEFAULT_MODEL } from './mistral.js'

const reply = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

describe('generateWithMistral', () => {
  beforeEach(() => { process.env.MISTRAL_API_KEY = 'k' })
  afterEach(() => { delete process.env.MISTRAL_API_KEY; delete process.env.MISTRAL_MODEL })

  it('envoie le prompt avec la clé et le modèle par défaut, renvoie le texte', async () => {
    const f = reply(200, { choices: [{ message: { content: ' ## Synthèse ' } }] })
    expect(await generateWithMistral('P', f as any)).toBe('## Synthèse')
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://api.mistral.ai/v1/chat/completions')
    expect(init.headers.Authorization).toBe('Bearer k')
    expect(JSON.parse(init.body)).toMatchObject({ model: MISTRAL_DEFAULT_MODEL, messages: [{ role: 'user', content: 'P' }] })
  })

  it('réponse en morceaux : garde le texte, ignore le raisonnement', async () => {
    const f = reply(200, { choices: [{ message: { content: [{ type: 'thinking', text: 'x' }, { type: 'text', text: 'OK' }] } }] })
    expect(await generateWithMistral('P', f as any)).toBe('OK')
  })

  it('429 → quota ; 401 → failed ; réponse vide → failed', async () => {
    await expect(generateWithMistral('P', reply(429, {}) as any)).rejects.toMatchObject({ reason: 'quota' })
    await expect(generateWithMistral('P', reply(401, {}) as any)).rejects.toMatchObject({ reason: 'failed' })
    await expect(generateWithMistral('P', reply(200, { choices: [] }) as any)).rejects.toBeInstanceOf(AiProviderError)
  })
})
