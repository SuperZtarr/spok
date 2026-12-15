/*
 * TNR : une modification d'élément n'enregistre dans l'historique que les champs changés (compactItemUpdate,
 * 2026-12-15) ; titre gardé dans after pour l'affichage ; CREATE et modifications sans before intactes.
 */
import { describe, it, expect } from 'vitest'
import { createMockPrisma } from '../test/helpers.js'
import { createAuditLog, compactItemUpdate } from './audit.js'

const bigDescription = 'x'.repeat(10_000)
const item = {
  id: 'i1', title: 'Plan', description: bigDescription, status: 'todo', priority: 2,
  dueDate: new Date('2026-12-01T00:00:00Z'), parentId: null, updatedAt: new Date('2026-12-01T10:00:00Z'),
}

describe('compactItemUpdate', () => {
  it('ne garde que les champs changés, plus le titre dans after', () => {
    const res = compactItemUpdate({ before: item, after: { ...item, status: 'done', updatedAt: new Date() } })
    expect(res).toEqual({ before: { status: 'todo' }, after: { status: 'done', title: 'Plan' } })
  })

  it('titre changé : présent des deux côtés', () => {
    const res = compactItemUpdate({ before: item, after: { ...item, title: 'Plan v2' } })
    expect(res).toEqual({ before: { title: 'Plan' }, after: { title: 'Plan v2' } })
  })

  it('dates comparées par valeur, pas par instance', () => {
    const res = compactItemUpdate({ before: item, after: { ...item, dueDate: new Date('2026-12-01T00:00:00Z') } })
    expect(res.before).toEqual({})
  })

  it('champ présent d\'un seul côté (tags) : gardé', () => {
    const res = compactItemUpdate({ before: { ...item, tags: ['a'] }, after: { ...item, tags: ['a', 'b'] } })
    expect(res).toEqual({ before: { tags: ['a'] }, after: { tags: ['a', 'b'], title: 'Plan' } })
  })

  it('null et absent : identiques', () => {
    const res = compactItemUpdate({ before: { ...item, assignedToId: null }, after: { ...item } })
    expect(res.before).toEqual({})
  })
})

describe('createAuditLog : modification compactée', () => {
  it('UPDATE Item : la description inchangée n\'est pas recopiée', async () => {
    const prisma = createMockPrisma()
    await createAuditLog(prisma as any, {
      action: 'UPDATE', entity: 'Item', entityId: 'i1', userId: 'u1', spaceId: 's1',
      changes: { before: item, after: { ...item, status: 'done' } },
    })
    const changes = prisma.auditLog.create.mock.calls[0][0].data.changes
    expect(changes.before).toEqual({ status: 'todo' })
    expect(JSON.stringify(changes).length).toBeLessThan(200)
  })

  it('UPDATE sans before (contenu ajouté) : inchangé', async () => {
    const prisma = createMockPrisma()
    const after = { contentChange: { op: 'add', kind: 'LINK', name: 'x' } }
    await createAuditLog(prisma as any, { action: 'UPDATE', entity: 'Item', entityId: 'i1', userId: 'u1', spaceId: 's1', changes: { after } })
    expect(prisma.auditLog.create.mock.calls[0][0].data.changes).toEqual({ after })
  })

  it('DELETE : fiche entière gardée', async () => {
    const prisma = createMockPrisma()
    await createAuditLog(prisma as any, { action: 'DELETE', entity: 'Item', entityId: 'i1', userId: 'u1', spaceId: 's1', changes: { before: item } })
    expect(prisma.auditLog.create.mock.calls[0][0].data.changes.before.description).toBe(bigDescription)
  })
})
