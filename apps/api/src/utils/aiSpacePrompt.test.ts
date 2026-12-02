/* Prompt des actions IA (utils/aiSpacePrompt.ts) : HTML retiré des descriptions, arborescence par indentation,
   faits d'un élément sur sa ligne, troncature signalée au-delà d'AI_PROMPT_MAX_CHARS. */
import { describe, it, expect, vi } from 'vitest'
import { AI_PROMPT_MAX_CHARS } from '@spok/shared'
import { buildSpaceAiPrompt, formatItemLine, htmlToPlainText, orderAsTree } from './aiSpacePrompt.js'

const base = {
  type: 'TASK', description: null, status: null, priority: null, startDate: null, endDate: null, dueDate: null,
  parentId: null, assignedToName: null, assignedTo: null, tags: [], relationsFrom: [],
}

describe('aiSpacePrompt', () => {
  it('htmlToPlainText retire les balises et décode les entités', () => {
    expect(htmlToPlainText('<p>Un &amp; <strong>deux</strong></p><ul><li>a</li><li>b</li></ul>')).toBe('Un & deux a b')
  })

  it('orderAsTree : enfants sous leur parent, parent absent → racine', () => {
    const items = [
      { ...base, id: 'c', title: 'C', parentId: 'p' },
      { ...base, id: 'p', title: 'P' },
      { ...base, id: 'o', title: 'O', parentId: 'ailleurs' },
    ]
    expect(orderAsTree(items).map((e) => `${e.depth}${e.item.id}`)).toEqual(['0p', '1c', '0o'])
  })

  it('formatItemLine : faits et description indentée', () => {
    const line = formatItemLine({
      ...base, id: 'i', title: 'Livrer', status: 'todo', priority: 3, dueDate: new Date('2026-12-10T00:00:00Z'),
      assignedTo: { name: 'Alice' }, tags: [{ tag: { name: 'bug' } }], relationsFrom: [{ type: 'blocks', toItem: { title: 'Recette' } }],
      description: '<p>Détail</p>',
    }, 1)
    expect(line).toBe('  - [TASK] Livrer (statut todo ; priorité 3/4 ; échéance 2026-12-10 ; assigné à Alice ; tags bug ; blocks → « Recette »)\n    Détail')
  })

  it('tronque au-delà de la taille maximale et le dit à l\'IA', async () => {
    const big = 'x'.repeat(1400)
    const items = Array.from({ length: Math.ceil(AI_PROMPT_MAX_CHARS / 1400) + 10 }, (_, i) => ({ ...base, id: `i${i}`, title: `T${i}`, description: big }))
    const prisma = { space: { findUnique: vi.fn().mockResolvedValue({ name: 'S', description: null }) }, item: { findMany: vi.fn().mockResolvedValue(items) } }
    const r = await buildSpaceAiPrompt(prisma, 's1', 'space-summary', new Date('2026-12-02T00:00:00Z'))
    expect(r.truncated).toBe(true)
    expect(r.itemCount).toBeLessThan(items.length)
    expect(r.prompt.length).toBeLessThanOrEqual(AI_PROMPT_MAX_CHARS + 200)
    expect(r.prompt).toContain('Liste tronquée')
    expect(r.prompt).toContain('Date du jour : 2026-12-02.')
  })
})
