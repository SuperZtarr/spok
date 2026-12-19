/* TNR de la logique pure du canevas Schéma (schema-utils.ts, 2026-12-04) : parent posé = conteneur de ses enfants
   posés, à plusieurs niveaux ; taille choisie agrandie par le contenu ; place de repli d'un enfant hors de son
   conteneur ; repli ; conteneur le plus profond sous un point ; sous-arbre posé d'un coup. */
import { describe, it, expect } from 'vitest';
import {
  computeSchemaLayout, findContainerAt, freeSpotOutside, descendantsOf, layoutSubtree, boxesInDrawOrder,
  CONTAINER_HEADER_HEIGHT, CONTAINER_PADDING, CONTAINER_DEFAULT_WIDTH, CONTAINER_DEFAULT_HEIGHT,
  CONTAINER_MIN_WIDTH, CONTAINER_MIN_HEIGHT, CONTAINER_COLLAPSED_WIDTH,
  type SchemaPlace,
} from './schema-utils';
import { PROCESS_NODE_HEIGHT, PROCESS_NODE_WIDTH } from './process-utils';

const place = (id: string, x: number, y: number, extra: Partial<SchemaPlace> = {}): SchemaPlace =>
  ({ id, parentId: null, x, y, container: false, width: null, height: null, ...extra });

describe('computeSchemaLayout', () => {
  it('case seule ; conteneur vide à sa taille par défaut', () => {
    const boxes = computeSchemaLayout([place('a', 10, 20), place('c', 500, 0, { container: true })]);
    expect(boxes.get('a')).toMatchObject({ isContainer: false, absX: 10, absY: 20, width: PROCESS_NODE_WIDTH, height: PROCESS_NODE_HEIGHT });
    expect(boxes.get('c')).toMatchObject({ isContainer: true, width: CONTAINER_DEFAULT_WIDTH, height: CONTAINER_DEFAULT_HEIGHT });
  });

  it('un parent posé entoure ses enfants posés, à plusieurs niveaux ; position relative pour xyflow', () => {
    const boxes = computeSchemaLayout([
      place('p', 0, 0),
      place('t', 30, 60, { parentId: 'p' }),
      place('s', 60, 120, { parentId: 't' }),
    ]);
    expect(boxes.get('p')!.isContainer).toBe(true);
    expect(boxes.get('t')).toMatchObject({ isContainer: true, parentId: 'p', depth: 1, relX: 30, relY: 60 });
    expect(boxes.get('s')).toMatchObject({ parentId: 't', depth: 2, relX: 30, relY: 60, absX: 60, absY: 120 });
    // la tâche englobe la sous-tâche, le projet englobe la tâche
    const t = boxes.get('t')!;
    expect(t.width).toBeGreaterThanOrEqual(30 + PROCESS_NODE_WIDTH + CONTAINER_PADDING);
    expect(boxes.get('p')!.width).toBeGreaterThanOrEqual(30 + t.width + CONTAINER_PADDING);
    expect(boxesInDrawOrder(boxes).map((b) => b.id)).toEqual(['p', 't', 's']);
  });

  it('parent non posé : l’enfant est libre', () => {
    const boxes = computeSchemaLayout([place('t', 0, 0, { parentId: 'absent' })]);
    expect(boxes.get('t')).toMatchObject({ parentId: null, depth: 0 });
  });

  it('enfant hors de son conteneur (parent changé ailleurs) : place de repli dans le conteneur', () => {
    const boxes = computeSchemaLayout([
      place('p', 0, 0, { width: 400, height: 300 }),
      place('ok', 20, 50, { parentId: 'p' }),
      place('loin', 2000, 2000, { parentId: 'p' }),
    ]);
    const loin = boxes.get('loin')!;
    expect(loin.stale).toBe(true);
    expect(loin.relX).toBe(CONTAINER_PADDING);
    expect(loin.relY).toBe(50 + PROCESS_NODE_HEIGHT + CONTAINER_PADDING);
    expect(boxes.get('ok')!.stale).toBe(false);
    expect(boxes.get('p')).toMatchObject({ width: 400 });
  });

  it('taille choisie gardée si plus grande, jamais plus petite que le contenu ni le minimum', () => {
    const big = computeSchemaLayout([place('p', 0, 0, { width: 900, height: 600 }), place('a', 10, 40, { parentId: 'p' })]);
    expect(big.get('p')).toMatchObject({ width: 900, height: 600 });
    const small = computeSchemaLayout([place('p', 0, 0, { width: 10, height: 10 }), place('a', 5, CONTAINER_HEADER_HEIGHT, { parentId: 'p' })]);
    expect(small.get('p')!.width).toBe(Math.max(CONTAINER_MIN_WIDTH, 5 + PROCESS_NODE_WIDTH + CONTAINER_PADDING));
    expect(small.get('p')!.height).toBe(Math.max(CONTAINER_MIN_HEIGHT, CONTAINER_HEADER_HEIGHT + PROCESS_NODE_HEIGHT + CONTAINER_PADDING));
  });

  it('replié : petite boîte, descendants masqués', () => {
    const boxes = computeSchemaLayout([place('p', 0, 0), place('a', 10, 40, { parentId: 'p' }), place('b', 10, 40, { parentId: 'a' })], new Set(['p']));
    expect(boxes.get('p')).toMatchObject({ collapsed: true, width: CONTAINER_COLLAPSED_WIDTH });
    expect(boxes.get('a')!.hidden).toBe(true);
    expect(boxes.get('b')!.hidden).toBe(true);
  });

  it('boucle de parents (données incohérentes) : aucun blocage, affichage libre', () => {
    const boxes = computeSchemaLayout([place('a', 0, 0, { parentId: 'b' }), place('b', 300, 0, { parentId: 'a' })]);
    expect(boxes.size).toBe(2);
  });
});

describe('freeSpotOutside : poser au centre sans entrer dans un conteneur', () => {
  it('place libre gardée ; sinon contre le bord le plus proche', () => {
    const boxes = computeSchemaLayout([place('p', 0, 0, { container: true, width: 800, height: 600 }), place('x', 1000, 0)]);
    expect(freeSpotOutside(boxes, { x: 1000, y: 0 })).toEqual({ x: 1000, y: 0 }); // une case n'est pas un obstacle
    expect(freeSpotOutside(boxes, { x: 700, y: 300 })).toEqual({ x: 800 + CONTAINER_PADDING, y: 300 });
    expect(freeSpotOutside(boxes, { x: 300, y: 10 })).toEqual({ x: 300, y: -PROCESS_NODE_HEIGHT - CONTAINER_PADDING });
  });
  it('conteneurs voisins : jamais dans un autre', () => {
    const boxes = computeSchemaLayout([
      place('p', 0, 0, { container: true, width: 800, height: 600 }),
      place('q', 810, 0, { container: true, width: 800, height: 600 }),
    ]);
    const spot = freeSpotOutside(boxes, { x: 700, y: 300 });
    expect(findContainerAt(boxes, { x: spot.x + PROCESS_NODE_WIDTH / 2, y: spot.y + PROCESS_NODE_HEIGHT / 2 })).toBeNull();
  });
});

describe('findContainerAt / descendantsOf', () => {
  const boxes = computeSchemaLayout([
    place('p', 0, 0, { width: 800, height: 600 }),
    place('t', 40, 60, { parentId: 'p', container: true, width: 400, height: 300 }),
    place('x', 1000, 0),
  ]);
  it('le conteneur le plus profond sous le point, hors exclusions ; vide = aucun', () => {
    expect(findContainerAt(boxes, { x: 100, y: 150 })).toBe('t');
    expect(findContainerAt(boxes, { x: 700, y: 500 })).toBe('p');
    expect(findContainerAt(boxes, { x: 100, y: 150 }, new Set(['t']))).toBe('p');
    expect(findContainerAt(boxes, { x: 1050, y: 10 })).toBeNull();
  });
  it('sous-arbre d’un conteneur', () => {
    expect(descendantsOf(boxes, 'p').map((b) => b.id)).toEqual(['t']);
  });
});

describe('layoutSubtree', () => {
  it('descendants empilés dans leur parent, à tous les niveaux, sans boucle', () => {
    const tree: Record<string, string[]> = { r: ['a', 'b'], a: ['a1'], b: [], a1: ['r'] };
    const out = layoutSubtree('r', 100, 100, (id) => tree[id] ?? []);
    expect(out.map((p) => p.id)).toEqual(['a', 'a1', 'b']);
    const a = out[0];
    expect(a).toEqual({ id: 'a', x: 100 + CONTAINER_PADDING, y: 100 + CONTAINER_HEADER_HEIGHT + CONTAINER_PADDING });
    expect(out[1]).toEqual({ id: 'a1', x: a.x + CONTAINER_PADDING, y: a.y + CONTAINER_HEADER_HEIGHT + CONTAINER_PADDING });
    // b sous le conteneur a (qui englobe a1)
    expect(out[2].y).toBeGreaterThan(out[1].y + PROCESS_NODE_HEIGHT);
    // le tout se relit en conteneurs sans place de repli
    const boxes = computeSchemaLayout([
      place('r', 100, 100),
      ...out.map((p) => place(p.id, p.x, p.y, { parentId: p.id === 'a1' ? 'a' : 'r' })),
    ]);
    expect([...boxes.values()].some((b) => b.stale)).toBe(false);
  });
});
