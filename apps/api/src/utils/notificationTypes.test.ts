/* Cohérence du registre des types de notification (@spok/shared NOTIFICATION_TYPE_REGISTRY, 2026-12-09) : mêmes
   valeurs que l'enum Prisma NotificationType, types uniques, défaut et libellé pour chacun. */
import { describe, it, expect } from 'vitest'
import { NotificationType as PrismaNotificationType } from '@prisma/client'
import { NOTIFICATION_TYPE_REGISTRY, NOTIFICATION_TYPES, DEFAULT_NOTIFICATION_PREFERENCES, notificationTypesFor } from '@spok/shared'

describe('NOTIFICATION_TYPE_REGISTRY', () => {
  it('correspond à l\'enum Prisma', () => {
    expect([...NOTIFICATION_TYPES].sort()).toEqual(Object.values(PrismaNotificationType).sort())
  })
  it('types uniques, libellé et canal par défaut pour chacun', () => {
    expect(new Set(NOTIFICATION_TYPES).size).toBe(NOTIFICATION_TYPES.length)
    for (const t of NOTIFICATION_TYPE_REGISTRY) {
      expect(t.label.length).toBeGreaterThan(0)
      expect(DEFAULT_NOTIFICATION_PREFERENCES[t.type]).toBe(t.defaultChannel)
    }
  })
  it('les types réservés aux admins sont masqués aux autres', () => {
    expect(notificationTypesFor(false).some((t) => t.adminOnly)).toBe(false)
    expect(notificationTypesFor(true)).toHaveLength(NOTIFICATION_TYPE_REGISTRY.length)
  })
})
