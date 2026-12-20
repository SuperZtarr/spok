/* Parrain d'un compte : écrit une seule fois, jamais par la personne elle-même. */
import { describe, it, expect, vi } from 'vitest'
import { recordSponsor } from './sponsor.js'

describe('recordSponsor', () => {
  it("n'écrit que si le compte n'a pas encore de parrain", async () => {
    const updateMany = vi.fn()
    await recordSponsor({ user: { updateMany } } as any, 'u1', 'parrain')
    expect(updateMany).toHaveBeenCalledWith({ where: { id: 'u1', sponsoredById: null }, data: { sponsoredById: 'parrain' } })
  })

  it('ignore la personne qui s\'ajoute elle-même', async () => {
    const updateMany = vi.fn()
    await recordSponsor({ user: { updateMany } } as any, 'u1', 'u1')
    expect(updateMany).not.toHaveBeenCalled()
  })
})
