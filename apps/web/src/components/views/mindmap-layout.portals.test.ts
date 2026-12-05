/* Tests des sous-espaces dans le calcul unique de la carte (buildMindmapGraph, radial unique 2026-12-06) : un sous-espace
   est une branche de premier niveau, après les éléments de l'espace ; un sous-sous-espace est relié au nœud de son espace
   parent, pas à la racine (bug 2026-10-14 « les méchants »), et placé un anneau plus loin. */
import { describe, it, expect } from 'vitest'
import { buildMindmapGraph, SPACE_NODE_ID } from './mindmap-layout'
import { buildTree } from './mindmap-utils'

const space = (id: string, parentId: string | null) => ({ id, name: id, parentId, type: 'GROUP', role: 'MEMBER' } as any)
const item = (id: string, spaceId: string) => ({ id, title: id, spaceId, parentId: null, position: 0, status: null, relationsFrom: [], relationsTo: [] } as any)

function build() {
  const mesPnj = space('mes-pnj', 'root')
  const mechants = space('mechants', 'mes-pnj')
  const own = [item('quete', 'root')]
  const garmadon = item('garmadon', 'mechants')
  return buildMindmapGraph({
    tree: buildTree(own),
    items: [...own, garmadon],
    statuses: [],
    collapsedIds: new Set(),
    spaceName: 'root',
    totalItemCount: 2,
    callbacks: {} as any,
    options: { hasPortalSupport: false, statusOptions: [], canEdit: false, currentSpaceId: 'root' },
    childSpaces: [mesPnj, mechants],
    portalItemsBySpace: new Map([['mechants', [garmadon]]]),
    communitySpaces: [space('root', null), mesPnj, mechants],
    portalSpaceNames: new Map([['mes-pnj', 'Mes PNJ'], ['mechants', 'les méchants']]),
    portals: [],
    removePortal: () => {},
  })
}

const center = (p: { x: number; y: number }) => ({ x: p.x + 75, y: p.y + 20 })
const dist = (p: { x: number; y: number }) => Math.hypot(center(p).x, center(p).y)

describe('buildMindmapGraph — sous-espaces', () => {
  it('sous-sous-espace relié à son parent, sous-espace direct relié à la racine, éléments au nœud de leur espace', () => {
    const { treeEdges } = build()
    const edgeTo = (target: string) => treeEdges.find(e => e.target === target)
    expect(edgeTo('child-space-mes-pnj')?.source).toBe(SPACE_NODE_ID)
    expect(edgeTo('child-space-mechants')?.source).toBe('child-space-mes-pnj')
    expect(edgeTo('garmadon')?.source).toBe('child-space-mechants')
  })

  it('chaque niveau un anneau plus loin : sous-espace, sous-sous-espace, puis ses éléments', () => {
    const { nodes } = build()
    const pos = (id: string) => nodes.find(n => n.id === id)!.position
    expect(dist(pos('child-space-mechants'))).toBeGreaterThan(dist(pos('child-space-mes-pnj')))
    expect(dist(pos('garmadon'))).toBeGreaterThan(dist(pos('child-space-mechants')))
    expect(dist(pos('child-space-mes-pnj'))).toBeCloseTo(dist(pos('quete')))
  })

  it('les éléments de l\'espace passent avant les sous-espaces sur l\'anneau (depuis le haut, sens horaire)', () => {
    const { nodes } = build()
    const ring = (id: string) => {
      const c = center(nodes.find(n => n.id === id)!.position)
      return (Math.atan2(c.y, c.x) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI)
    }
    expect(ring('quete')).toBeLessThan(ring('child-space-mes-pnj'))
  })
})
