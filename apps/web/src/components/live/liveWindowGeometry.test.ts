/* Tests de la géométrie de la fenêtre en direct : bornage dans l'écran, persistance tolérante, place du panneau de
 * préparation collé à la fenêtre (droite, sinon gauche, sinon aucune). */
import { describe, it, expect, beforeEach } from 'vitest'
import { clampGeometry, loadGeometry, saveGeometry, sidePanelPlacement, DEFAULT_GEOMETRY, SIDE_PANEL_WIDTH, SIDE_PANEL_GAP } from './liveWindowGeometry'

describe('liveWindowGeometry', () => {
  beforeEach(() => localStorage.clear())
  it('ramène la fenêtre dans l\'écran', () => {
    const g = clampGeometry({ ...DEFAULT_GEOMETRY, x: 5000, y: -50, width: 3000, height: 200 }, { width: 1440, height: 900 })
    expect(g.width).toBeLessThanOrEqual(1440)
    expect(g.x + g.width).toBeLessThanOrEqual(1440)
    expect(g.y).toBeGreaterThanOrEqual(0)
  })
  it('impose une taille minimale', () => {
    const g = clampGeometry({ ...DEFAULT_GEOMETRY, x: 0, y: 0, width: 10, height: 10 }, { width: 1440, height: 900 })
    expect(g.width).toBeGreaterThanOrEqual(280)
    expect(g.height).toBeGreaterThanOrEqual(180)
  })
  it('persiste et relit ; valeur corrompue → défaut', () => {
    saveGeometry({ ...DEFAULT_GEOMETRY, x: 42, agendaOpen: false })
    expect(loadGeometry().x).toBe(42)
    expect(loadGeometry().agendaOpen).toBe(false)
    localStorage.setItem('spok.liveWindow', '{oops')
    expect(loadGeometry()).toEqual(DEFAULT_GEOMETRY)
  })
  it('ancienne géométrie sans agendaOpen → panneau affiché', () => {
    localStorage.setItem('spok.liveWindow', JSON.stringify({ x: 10, y: 10, width: 480, height: 360, mode: 'normal' }))
    expect(loadGeometry().agendaOpen).toBe(true)
  })
  it('panneau de préparation : à droite si la place le permet', () => {
    const g = { ...DEFAULT_GEOMETRY, x: 24, width: 480 }
    expect(sidePanelPlacement(g, { width: 1440 })).toBe(24 + 480 + SIDE_PANEL_GAP)
  })
  it('panneau de préparation : à gauche si la fenêtre est collée au bord droit', () => {
    const g = { ...DEFAULT_GEOMETRY, x: 900, width: 480 }
    expect(sidePanelPlacement(g, { width: 1440 })).toBe(900 - SIDE_PANEL_GAP - SIDE_PANEL_WIDTH)
  })
  it('panneau de préparation : null si aucune place des deux côtés', () => {
    const g = { ...DEFAULT_GEOMETRY, x: 100, width: 900 }
    expect(sidePanelPlacement(g, { width: 1100 })).toBeNull()
  })
})
