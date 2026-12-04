/* Tests des règles de glisser-déposer de la préparation côté client (miroir de l'API PUT /agenda/order). */
import { describe, it, expect } from 'vitest'
import { canDragRow, reorderIds } from './agendaOrder'

const row = (id: string, presenter: string) => ({ id, presenter: { id: presenter, name: presenter } }) as any
const agenda = [row('a', 'other'), row('b', 'me'), row('c', 'other'), row('d', 'me'), row('e', 'me')]

describe('agendaOrder', () => {
  it('canDragRow : animateur toutes, présentateur les siennes', () => {
    expect(canDragRow(agenda[0], 'me', true)).toBe(true)
    expect(canDragRow(agenda[0], 'me', false)).toBe(false)
    expect(canDragRow(agenda[1], 'me', false)).toBe(true)
  })
  it('animateur : déplace librement', () => {
    expect(reorderIds(agenda, 'e', 'a', 'me', true)).toEqual(['e', 'a', 'b', 'c', 'd'])
    expect(reorderIds(agenda, 'a', 'c', 'me', true)).toEqual(['b', 'c', 'a', 'd', 'e'])
  })
  it('présentateur : ses lignes permutées entre leurs places, celles des autres ne bougent pas', () => {
    expect(reorderIds(agenda, 'e', 'b', 'me', false)).toEqual(['a', 'e', 'c', 'b', 'd'])
  })
  it("présentateur : ne déplace pas la ligne d'un autre ni sur celle d'un autre", () => {
    expect(reorderIds(agenda, 'a', 'b', 'me', false)).toBeNull()
    expect(reorderIds(agenda, 'b', 'c', 'me', false)).toBeNull()
  })
  it('lâché sur place : rien', () => {
    expect(reorderIds(agenda, 'b', 'b', 'me', true)).toBeNull()
  })
})
