/*
 * schema-utils — logique pure du canevas Schéma (type SCHEMA, 2026-12-04 : « un parent est un conteneur qui contient
 * ses enfants », synchronisé dans les deux sens). Sans React.
 * - computeSchemaLayout(placed, collapsed) : un élément posé dont des enfants (item.parentId, montré seulement si le
 *   parent est lui aussi posé) sont posés, ou marqué container, s'affiche en conteneur qui les entoure, à plusieurs
 *   niveaux. Positions enregistrées ABSOLUES ; un enfant dont la place n'est pas dans son conteneur (parent changé
 *   ailleurs, conteneur déplacé avant) est rangé à une place de repli sous les autres (stale) jusqu'à ce qu'on le
 *   déplace. Taille : choisie (width/height) ou par défaut, agrandie pour englober les enfants ; replié = petite boîte,
 *   descendants masqués. Rend des boîtes avec position absolue (affichée) et relative au conteneur parent (xyflow).
 * - findContainerAt : conteneur le plus profond sous un point (dépôt d'une case = son nouveau parent).
 * - freeSpotOutside : place la plus proche hors de tout conteneur (pose au centre : ne change jamais un parent).
 * - descendantsOf : sous-arbre affiché d'un conteneur (déplacé avec lui).
 * - layoutSubtree : places d'un sous-arbre posé d'un coup (élément posé avec ses descendants), empilés dans leur parent.
 * Ne gère pas les couloirs du Process (process-utils.ts) : un Schéma n'a pas de couloir.
 */
import { LANE_COLLAPSED_HEIGHT, LANE_PADDING, PROCESS_NODE_HEIGHT, PROCESS_NODE_WIDTH } from './process-utils';

export const CONTAINER_HEADER_HEIGHT = 36;
export const CONTAINER_PADDING = LANE_PADDING;
/** Conteneur vide (« Définir comme conteneur ») sans taille choisie */
export const CONTAINER_DEFAULT_WIDTH = 480;
export const CONTAINER_DEFAULT_HEIGHT = 240;
/** Plus petit conteneur : un titre et une case */
export const CONTAINER_MIN_WIDTH = PROCESS_NODE_WIDTH + 2 * CONTAINER_PADDING;
export const CONTAINER_MIN_HEIGHT = CONTAINER_HEADER_HEIGHT + PROCESS_NODE_HEIGHT + 2 * CONTAINER_PADDING;
export const CONTAINER_COLLAPSED_WIDTH = 240;
/** Conteneur sans taille choisie : un enfant posé au-delà de cette distance est rangé à une place de repli */
export const CONTAINER_AUTO_BOUND = 2400;
export const CONTAINER_COLLAPSED_HEIGHT = LANE_COLLAPSED_HEIGHT;

/** Place d'un élément sur un schéma (x/y absolus) ; parentId = parent montré sur le canevas, sinon null */
export type SchemaPlace = { id: string; parentId: string | null; x: number; y: number; container: boolean; width: number | null; height: number | null };

export type SchemaBox = {
  id: string;
  /** Conteneur affiché autour (parent posé), sinon null */
  parentId: string | null;
  depth: number;
  /** Position affichée, absolue */
  absX: number; absY: number;
  /** Position relative au conteneur parent (= absolue sans parent) — position xyflow */
  relX: number; relY: number;
  width: number; height: number;
  isContainer: boolean;
  collapsed: boolean;
  /** Dans un conteneur replié : non affiché */
  hidden: boolean;
  /** Place enregistrée hors de son conteneur : affichée à une place de repli */
  stale: boolean;
  /** Taille minimale d'un conteneur (englobe ses enfants affichés) */
  minWidth: number; minHeight: number;
};

/** Parent affiché de chaque place (parent posé, sans boucle) */
function displayedParents(places: SchemaPlace[]): Map<string, string | null> {
  const byId = new Map(places.map((p) => [p.id, p]));
  const out = new Map<string, string | null>();
  for (const p of places) {
    const parent = p.parentId && p.parentId !== p.id && byId.has(p.parentId) ? p.parentId : null;
    out.set(p.id, parent);
  }
  // Boucle (données incohérentes) : le premier élément rencontré redevient racine
  for (const p of places) {
    const seen = new Set<string>([p.id]);
    let cur = out.get(p.id);
    while (cur) {
      if (seen.has(cur)) { out.set(p.id, null); break; }
      seen.add(cur);
      cur = out.get(cur) ?? null;
    }
  }
  return out;
}

export function computeSchemaLayout(places: SchemaPlace[], collapsedIds: Set<string> = new Set()): Map<string, SchemaBox> {
  const parents = displayedParents(places);
  const byId = new Map(places.map((p) => [p.id, p]));
  const children = new Map<string, SchemaPlace[]>();
  for (const p of places) {
    const parent = parents.get(p.id);
    if (parent) children.set(parent, [...(children.get(parent) ?? []), p]);
  }
  const boxes = new Map<string, SchemaBox>();

  const hideAll = (id: string, depth: number, absX: number, absY: number) => {
    for (const c of children.get(id) ?? []) {
      boxes.set(c.id, {
        id: c.id, parentId: id, depth, absX, absY, relX: 0, relY: 0, width: PROCESS_NODE_WIDTH, height: PROCESS_NODE_HEIGHT,
        isContainer: false, collapsed: false, hidden: true, stale: false, minWidth: 0, minHeight: 0,
      });
      hideAll(c.id, depth + 1, absX, absY);
    }
  };

  // Place p affichée en (absX, absY) : calcule son sous-arbre, renvoie sa taille
  const visit = (p: SchemaPlace, parentId: string | null, depth: number, absX: number, absY: number, relX: number, relY: number, stale: boolean): { w: number; h: number } => {
    const kids = children.get(p.id) ?? [];
    const isContainer = p.container || kids.length > 0;
    const collapsed = isContainer && collapsedIds.has(p.id);
    const base = { id: p.id, parentId, depth, absX, absY, relX, relY, isContainer, collapsed, hidden: false, stale };
    if (!isContainer) {
      boxes.set(p.id, { ...base, width: PROCESS_NODE_WIDTH, height: PROCESS_NODE_HEIGHT, minWidth: 0, minHeight: 0 });
      return { w: PROCESS_NODE_WIDTH, h: PROCESS_NODE_HEIGHT };
    }
    if (collapsed) {
      boxes.set(p.id, { ...base, width: CONTAINER_COLLAPSED_WIDTH, height: CONTAINER_COLLAPSED_HEIGHT, minWidth: 0, minHeight: 0 });
      hideAll(p.id, depth + 1, absX, absY);
      return { w: CONTAINER_COLLAPSED_WIDTH, h: CONTAINER_COLLAPSED_HEIGHT };
    }
    // Taille de départ : choisie, sinon par défaut (vide) ou minimale (le contenu l'agrandit)
    const w0 = Math.max(p.width ?? (kids.length ? CONTAINER_MIN_WIDTH : CONTAINER_DEFAULT_WIDTH), CONTAINER_MIN_WIDTH);
    const h0 = Math.max(p.height ?? (kids.length ? CONTAINER_MIN_HEIGHT : CONTAINER_DEFAULT_HEIGHT), CONTAINER_MIN_HEIGHT);
    // Au-delà de la taille choisie (ou, sans taille, d'une borne large), la place n'est plus dans le conteneur
    const limitX = p.width != null ? w0 : CONTAINER_AUTO_BOUND;
    const limitY = p.height != null ? h0 : CONTAINER_AUTO_BOUND;
    let right = 0;
    let bottom = CONTAINER_HEADER_HEIGHT;
    const stales: SchemaPlace[] = [];
    for (const c of kids) {
      const rx = c.x - absX;
      const ry = c.y - absY;
      if (rx < 0 || ry < CONTAINER_HEADER_HEIGHT || rx >= limitX || ry >= limitY) { stales.push(c); continue; }
      const s = visit(c, p.id, depth + 1, c.x, c.y, rx, ry, false);
      right = Math.max(right, rx + s.w);
      bottom = Math.max(bottom, ry + s.h);
    }
    // Places de repli : empilées sous les enfants bien placés
    let cursor = bottom + CONTAINER_PADDING;
    for (const c of stales) {
      const s = visit(c, p.id, depth + 1, absX + CONTAINER_PADDING, absY + cursor, CONTAINER_PADDING, cursor, true);
      right = Math.max(right, CONTAINER_PADDING + s.w);
      bottom = Math.max(bottom, cursor + s.h);
      cursor += s.h + CONTAINER_PADDING;
    }
    const minWidth = Math.max(CONTAINER_MIN_WIDTH, right + CONTAINER_PADDING);
    const minHeight = Math.max(CONTAINER_MIN_HEIGHT, bottom + CONTAINER_PADDING);
    const width = Math.max(w0, minWidth);
    const height = Math.max(h0, minHeight);
    boxes.set(p.id, { ...base, width, height, minWidth, minHeight });
    return { w: width, h: height };
  };

  for (const p of places) {
    if (parents.get(p.id)) continue;
    visit(p, null, 0, p.x, p.y, p.x, p.y, false);
  }
  // Sécurité : toute place non atteinte (ne devrait pas arriver) est affichée libre
  for (const p of places) if (!boxes.has(p.id) && byId.has(p.id)) visit(p, null, 0, p.x, p.y, p.x, p.y, false);
  return boxes;
}

/** Boîtes dans l'ordre xyflow : un conteneur avant ses enfants */
export function boxesInDrawOrder(boxes: Map<string, SchemaBox>): SchemaBox[] {
  return [...boxes.values()].sort((a, b) => a.depth - b.depth);
}

/** Sous-arbre affiché d'un élément (sans lui) */
export function descendantsOf(boxes: Map<string, SchemaBox>, id: string): SchemaBox[] {
  const out: SchemaBox[] = [];
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const b of boxes.values()) if (b.parentId === cur) { out.push(b); stack.push(b.id); }
  }
  return out;
}

/** Conteneur le plus profond (affiché, déplié) sous un point absolu, hors `exclude` (la case glissée et son sous-arbre) */
export function findContainerAt(boxes: Map<string, SchemaBox>, point: { x: number; y: number }, exclude: Set<string> = new Set()): string | null {
  let best: SchemaBox | null = null;
  for (const b of boxes.values()) {
    if (!b.isContainer || b.collapsed || b.hidden || exclude.has(b.id)) continue;
    if (point.x < b.absX || point.x > b.absX + b.width || point.y < b.absY || point.y > b.absY + b.height) continue;
    if (!best || b.depth > best.depth) best = b;
  }
  return best?.id ?? null;
}

/**
 * Coin haut-gauche le plus proche de `at` où une boîte de taille `size` ne touche aucun conteneur affiché : `at` s'il est
 * libre, sinon contre un bord d'un conteneur (écart CONTAINER_PADDING). À droite du plus à droite, c'est toujours libre.
 */
export function freeSpotOutside(
  boxes: Map<string, SchemaBox>, at: { x: number; y: number },
  size: { width: number; height: number } = { width: PROCESS_NODE_WIDTH, height: PROCESS_NODE_HEIGHT },
): { x: number; y: number } {
  // Un conteneur de premier niveau englobe les siens
  const obstacles = [...boxes.values()].filter((b) => b.isContainer && !b.hidden && !b.parentId);
  const isFree = (p: { x: number; y: number }) => !obstacles.some((b) =>
    p.x < b.absX + b.width && p.x + size.width > b.absX && p.y < b.absY + b.height && p.y + size.height > b.absY);
  if (isFree(at)) return at;
  const gap = CONTAINER_PADDING;
  const distance = (p: { x: number; y: number }) => Math.hypot(p.x - at.x, p.y - at.y);
  return obstacles.flatMap((b) => [
    { x: b.absX + b.width + gap, y: at.y },
    { x: b.absX - size.width - gap, y: at.y },
    { x: at.x, y: b.absY + b.height + gap },
    { x: at.x, y: b.absY - size.height - gap },
  ]).filter(isFree).sort((a, b) => distance(a) - distance(b))[0] ?? at;
}

/**
 * Places absolues d'un sous-arbre posé d'un coup sous `root` (posé en rootX, rootY) : enfants empilés dans leur parent,
 * dans l'ordre donné, à tous les niveaux. childrenOf : enfants directs à poser ; la racine n'est pas renvoyée.
 */
export function layoutSubtree(rootId: string, rootX: number, rootY: number, childrenOf: (id: string) => string[]): Array<{ id: string; x: number; y: number }> {
  // Arbre sans doublon ni boucle
  const kids = new Map<string, string[]>();
  const seen = new Set<string>([rootId]);
  const build = (id: string) => {
    const list = childrenOf(id).filter((k) => !seen.has(k));
    list.forEach((k) => seen.add(k));
    kids.set(id, list);
    list.forEach(build);
  };
  build(rootId);
  // Tailles de bas en haut : feuille = case ; parent = enfants empilés sous son titre
  const sizes = new Map<string, { w: number; h: number }>();
  const measure = (id: string): { w: number; h: number } => {
    const list = kids.get(id) ?? [];
    let s = { w: PROCESS_NODE_WIDTH, h: PROCESS_NODE_HEIGHT };
    if (list.length) {
      let w = 0;
      let h = CONTAINER_HEADER_HEIGHT + CONTAINER_PADDING;
      for (const k of list) { const c = measure(k); w = Math.max(w, c.w); h += c.h + CONTAINER_PADDING; }
      s = { w: Math.max(CONTAINER_MIN_WIDTH, w + 2 * CONTAINER_PADDING), h: Math.max(CONTAINER_MIN_HEIGHT, h) };
    }
    sizes.set(id, s);
    return s;
  };
  measure(rootId);
  const out: Array<{ id: string; x: number; y: number }> = [];
  const place = (id: string, x: number, y: number) => {
    let cursor = y + CONTAINER_HEADER_HEIGHT + CONTAINER_PADDING;
    for (const k of kids.get(id) ?? []) {
      out.push({ id: k, x: x + CONTAINER_PADDING, y: cursor });
      place(k, x + CONTAINER_PADDING, cursor);
      cursor += sizes.get(k)!.h + CONTAINER_PADDING;
    }
  };
  place(rootId, rootX, rootY);
  return out;
}
