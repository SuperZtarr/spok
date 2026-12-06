/* TNR de mindmap-layout — radialLayout (étalement régulier et borné, sans chevauchement), calcul unique de la carte
 * (computeMindmapPositions / buildMindmapGraph : déterministe, première branche en haut, branches repliées masquées,
 * ordre des frères = ordre sur l'anneau), withCurrentCallbacks (actions rafraîchies sans reconstruire la carte). */
import { describe, it, expect } from 'vitest';
import type { ItemWithRelations } from '@spok/shared';
import { DEFAULT_REFERENTIELS } from '@spok/shared';
import { buildMindmapGraph, computeMindmapPositions, mindmapLayoutTree, radialLayout, withCurrentCallbacks, type MindMapCallbacks } from './mindmap-layout';
import { buildTree } from './mindmap-utils';

interface T { id: string; children: T[] }
const leaf = (id: string): T => ({ id, children: [] });
const parent = (id: string, count: number): T => ({ id, children: Array.from({ length: count }, (_, i) => leaf(`${id}-${i}`)) });
const dist = (p: { x: number; y: number }) => Math.hypot(p.x, p.y);
const layout = (roots: T[], arc = Math.PI) => radialLayout(roots, n => n.children, { x: 0, y: 0 }, 0, arc);

const noop = () => {};
const makeCallbacks = (onDelete: (id: string) => void): MindMapCallbacks => ({
  onEdit: noop, onDelete, onUpdateStatus: noop, onAddChild: noop, onAddPortal: noop, onToggleCollapse: noop,
});

const item = (id: string, parentId: string | null, position = 0, spaceId = 's') =>
  ({ id, title: id, type: 'TASK', parentId, position, spaceId, relationsFrom: [] }) as unknown as ItemWithRelations;

function graph(items: ItemWithRelations[], collapsed: string[] = []) {
  const own = items.filter(i => i.spaceId === 's');
  return buildMindmapGraph({
    tree: buildTree(own), items, statuses: DEFAULT_REFERENTIELS.statuses, collapsedIds: new Set(collapsed),
    spaceName: 'E', totalItemCount: items.length, callbacks: makeCallbacks(noop),
    options: { hasPortalSupport: false, statusOptions: [], currentSpaceId: 's' },
    childSpaces: [], portalItemsBySpace: new Map(), communitySpaces: [], portalSpaceNames: new Map(),
    portals: [], removePortal: noop,
  });
}
const posOf = (g: ReturnType<typeof graph>, id: string) => g.nodes.find(n => n.id === id)!.position;

describe('radialLayout', () => {
  it('tous les nœuds d\'une même profondeur à la même distance : une grosse branche ne s\'éloigne pas plus que ses sœurs', () => {
    const pos = layout([leaf('a'), parent('b', 10), leaf('c')]);
    expect(dist(pos.get('a')!)).toBeCloseTo(dist(pos.get('b')!));
    expect(dist(pos.get('c')!)).toBeCloseTo(dist(pos.get('b')!));
    expect(dist(pos.get('b-0')!)).toBeCloseTo(2 * dist(pos.get('b')!));
  });

  it('une grosse branche reçoit plus d\'angle que ses sœurs, sans les écraser', () => {
    const pos = layout([leaf('a'), parent('b', 16), leaf('c')]);
    const angle = (id: string) => Math.atan2(pos.get(id)!.y, pos.get(id)!.x);
    expect(angle('b') - angle('a')).toBeGreaterThan(Math.PI / 4);
    expect(angle('c') - angle('b')).toBeGreaterThan(Math.PI / 4);
  });

  it('l\'intervalle reste borné, même avec une énorme branche', () => {
    const pos = layout([leaf('a'), parent('b', 900)], 0.5);
    expect(dist(pos.get('b')!)).toBeLessThanOrEqual(1200);
  });

  it('nœud seul : dans la direction demandée', () => {
    const pos = radialLayout([leaf('a')], n => n.children, { x: 10, y: 10 }, 0, Math.PI);
    expect(pos.get('a')).toEqual({ x: 310, y: 10 });
  });
});

describe('calcul unique de la carte', () => {
  it('carte type : aucun nœud ne recouvre un autre', () => {
    const items: ItemWithRelations[] = [];
    for (let r = 0; r < 5; r++) {
      items.push(item(`r${r}`, null, r));
      for (let c = 0; c < 5; c++) {
        items.push(item(`r${r}c${c}`, `r${r}`, c));
        for (let g = 0; g < 3; g++) items.push(item(`r${r}c${c}g${g}`, `r${r}c${c}`, g));
      }
    }
    const placed = graph(items).nodes.filter(n => n.type === 'mindmap');
    expect(placed).toHaveLength(items.length);
    const overlaps = placed.flatMap((a, i) => placed.slice(i + 1).filter(b =>
      Math.abs(a.position.x - b.position.x) < 150 && Math.abs(a.position.y - b.position.y) < 40));
    expect(overlaps.length).toBe(0);
  });

  it('déterministe : la même structure donne exactement la même carte (rien ne dépend de l\'historique)', () => {
    const items = [item('a', null, 0), item('b', null, 1), item('a1', 'a', 0), item('a2', 'a', 1)];
    const one = graph(items).nodes.map(n => [n.id, n.position]);
    const two = graph([...items].reverse()).nodes.map(n => [n.id, n.position]);
    expect(new Map(two as any)).toEqual(new Map(one as any));
  });

  it('première branche en haut, les suivantes dans le sens horaire, selon l\'ordre des éléments', () => {
    const pos = computeMindmapPositions(mindmapLayoutTree(buildTree([item('a', null, 0), item('b', null, 1), item('c', null, 2)]), new Set(), [], new Map()));
    const ring = (id: string) => { const p = pos.get(id)!; return (Math.atan2(p.y, p.x) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI); };
    expect(pos.get('a')!.y).toBeLessThan(0); // en haut (y vers le bas à l'écran)
    expect(ring('a')).toBeLessThan(ring('b'));
    expect(ring('b')).toBeLessThan(ring('c'));
  });

  it('changer l\'ordre de deux frères échange leurs places', () => {
    const before = graph([item('a', null, 0), item('b', null, 1)]);
    const after = graph([item('a', null, 1), item('b', null, 0)]);
    expect(posOf(after, 'a')).toEqual(posOf(before, 'b'));
    expect(posOf(after, 'b')).toEqual(posOf(before, 'a'));
  });

  it('branche repliée : ses enfants ne sont pas affichés', () => {
    const g = graph([item('a', null), item('a1', 'a'), item('b', null)], ['a']);
    expect(g.nodes.some(n => n.id === 'a1')).toBe(false);
    expect(g.treeEdges.some(e => e.target === 'a1')).toBe(false);
  });

  it('chaque élément est relié à son parent, les racines au nœud espace', () => {
    const g = graph([item('a', null), item('a1', 'a')]);
    expect(g.treeEdges.find(e => e.target === 'a')?.source).toBe('__space__');
    expect(g.treeEdges.find(e => e.target === 'a1')?.source).toBe('a');
  });
});

describe('déplacements faits à la main (applyManualOffsets)', () => {
  const items = [item('a', null, 0), item('a1', 'a', 0), item('a2', 'a', 1), item('b', null, 1)];
  const withOffsets = (offsets: Record<string, { dx: number; dy: number }>) => {
    const own = items.filter(i => i.spaceId === 's');
    return buildMindmapGraph({
      tree: buildTree(own), items, statuses: DEFAULT_REFERENTIELS.statuses, collapsedIds: new Set(),
      spaceName: 'E', totalItemCount: items.length, callbacks: makeCallbacks(noop),
      options: { hasPortalSupport: false, statusOptions: [], currentSpaceId: 's' },
      childSpaces: [], portalItemsBySpace: new Map(), communitySpaces: [], portalSpaceNames: new Map(),
      portals: [], removePortal: noop, offsets,
    });
  };
  const base = graph(items);

  it('un nœud déplacé garde son écart, sa branche le suit, le reste ne bouge pas', () => {
    const g = withOffsets({ a: { dx: 100, dy: -50 } });
    for (const id of ['a', 'a1', 'a2']) {
      expect(posOf(g, id).x).toBeCloseTo(posOf(base, id).x + 100);
      expect(posOf(g, id).y).toBeCloseTo(posOf(base, id).y - 50);
    }
    expect(posOf(g, 'b')).toEqual(posOf(base, 'b'));
  });

  it('les écarts d\'un parent et d\'un enfant s\'additionnent', () => {
    const g = withOffsets({ a: { dx: 100, dy: 0 }, a1: { dx: 0, dy: 30 } });
    expect(posOf(g, 'a1').x).toBeCloseTo(posOf(base, 'a1').x + 100);
    expect(posOf(g, 'a1').y).toBeCloseTo(posOf(base, 'a1').y + 30);
    expect(posOf(g, 'a2').y).toBeCloseTo(posOf(base, 'a2').y);
  });

  it('écart d\'un élément absent (supprimé, masqué) : sans effet', () => {
    const g = withOffsets({ disparu: { dx: 500, dy: 500 } });
    expect(g.nodes.map(n => n.position)).toEqual(base.nodes.map(n => n.position));
  });
});

describe('withCurrentCallbacks', () => {
  it('remplace une action périmée (bug : onDelete comptait les enfants sur une liste ancienne)', () => {
    const oldDelete = () => {};
    const newDelete = () => {};
    const data = { label: 'P', childCount: 3, onDelete: oldDelete, onEdit: noop };
    const next = withCurrentCallbacks(data, makeCallbacks(newDelete));
    expect(next.onDelete).toBe(newDelete);
    expect(next.label).toBe('P');
    expect(next.childCount).toBe(3);
  });

  it("n'ajoute pas d'action absente des données (nœud portail, espace…)", () => {
    const data = { space: { id: 's' }, onRemove: noop };
    expect(withCurrentCallbacks(data, makeCallbacks(noop))).toBe(data);
  });

  it('renvoie le même objet si rien ne change (pas de rendu inutile)', () => {
    const cbs = makeCallbacks(noop);
    const data = { onDelete: cbs.onDelete, onEdit: cbs.onEdit };
    expect(withCurrentCallbacks(data, cbs)).toBe(data);
  });
});
