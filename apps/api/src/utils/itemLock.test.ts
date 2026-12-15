/* Tests des règles de verrou des copies de séance (itemLock), dont la levée en mode admin (adminLockBypass). */
import { describe, it, expect, vi } from 'vitest'
import { adminLockBypass, isLocked, lockedFieldViolations } from './itemLock.js'

describe('itemLock', () => {
  it('isLocked suit lockedAt', () => {
    expect(isLocked({ lockedAt: new Date() })).toBe(true)
    expect(isLocked({ lockedAt: null })).toBe(false)
    expect(isLocked(null)).toBe(false)
  })
  it('autorise seulement parentId, tagIds, updatedAt', () => {
    expect(lockedFieldViolations({ parentId: 'p', tagIds: [], updatedAt: '2026-10-10T00:00:00.000Z' })).toEqual([])
    expect(lockedFieldViolations({ status: 'done' })).toEqual(['status'])
    expect(lockedFieldViolations({ title: 'x', parentId: null })).toEqual(['title'])
  })
  it('ignore les clés undefined', () => {
    expect(lockedFieldViolations({ title: undefined, tagIds: ['t'] })).toEqual([])
  })
})

describe('adminLockBypass', () => {
  const prismaWith = (globalRole: string | null) => ({ user: { findUnique: vi.fn().mockResolvedValue(globalRole ? { globalRole } : null) } })
  it('admin global en mode admin : verrou levé', async () => {
    expect(await adminLockBypass(prismaWith('ADMIN'), { isAdminMode: true, user: { userId: 'u' } })).toBe(true)
  })
  it('en-tête mode admin sans rôle ADMIN en base : verrou maintenu', async () => {
    expect(await adminLockBypass(prismaWith('USER'), { isAdminMode: true, user: { userId: 'u' } })).toBe(false)
    expect(await adminLockBypass(prismaWith(null), { isAdminMode: true, user: { userId: 'u' } })).toBe(false)
  })
  it('admin hors mode admin ou sans utilisateur : verrou maintenu, aucune lecture en base', async () => {
    const prisma = prismaWith('ADMIN')
    expect(await adminLockBypass(prisma, { isAdminMode: false, user: { userId: 'u' } })).toBe(false)
    expect(await adminLockBypass(prisma, { isAdminMode: true })).toBe(false)
    expect(prisma.user.findUnique).not.toHaveBeenCalled()
  })
})
