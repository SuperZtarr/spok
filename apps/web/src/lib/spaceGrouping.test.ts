/* Tests de spaceGrouping : regroupement par communauté, ordre en arborescence (menu « Espace » de l'ajout groupé). */
import { describe, it, expect } from 'vitest'
import { groupSpacesByCommunity, orderSpacesAsTree } from './spaceGrouping'

describe('orderSpacesAsTree', () => {
  it('parent suivi de ses sous-espaces, avec leur profondeur', () => {
    const spaces = [
      { id: 'b', name: 'B', parentId: null },
      { id: 'a1', name: 'A1', parentId: 'a' },
      { id: 'a', name: 'A', parentId: null },
      { id: 'a11', name: 'A11', parentId: 'a1' },
    ]
    expect(orderSpacesAsTree(spaces).map((e) => [e.space.id, e.depth])).toEqual([['b', 0], ['a', 0], ['a1', 1], ['a11', 2]])
  })
  it('parent absent de la liste : traité comme une racine', () => {
    expect(orderSpacesAsTree([{ id: 'x', name: 'X', parentId: 'cache' }]).map((e) => e.depth)).toEqual([0])
  })
})

describe('groupSpacesByCommunity', () => {
  it('espaces personnels d\'abord, puis une entrée par communauté', () => {
    const groups = groupSpacesByCommunity([
      { id: 's1', name: 'S1', communityId: 'c', community: { id: 'c', name: 'Comm' } },
      { id: 'p', name: 'Perso', communityId: null },
    ])
    expect(groups.map((g) => [g.label, g.communityId])).toEqual([['Espaces personnels', null], ['Comm', 'c']])
  })
})
