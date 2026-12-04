/*
 * Logique pure de la vue Process (sans React) :
 * - Élément Process (2026-11-21) : le canevas vient de l'API (ProcessCanvasView, éléments de tous espaces).
 *   canvasItemOf convertit une place ou un couloir en CanvasItem (indisponible = « Élément indisponible », sans contenu) ;
 *   placedFromView donne les places ; unplacedItems = éléments de l'espace du process ni posés, ni couloirs, ni le
 *   process lui-même (panneau) ; buildQuestionEdges = flèches en pointillés d'une Question vers les éléments posés
 *   auxquels renvoient ses réponses (réponse retenue en évidence).
 * - buildProcessEdges : arêtes xyflow des relations dont les DEUX extrémités sont placées, types officiels
 *   seulement (source unique constants/relationTypes.ts) ; data.relationId sert à la modale d'édition.
 * - filterUnplaced : recherche du panneau, insensible à la casse et aux accents.
 * - layoutAsProcess : rangement en colonnes par rang de dépendance (bouton « Réorganiser en processus »),
 *   seule disposition automatique de la vue, et uniquement sur action explicite ; liens d'ordre d'abord, puis les
 *   autres liens qui ne reculent pas (processLayoutGraph, 2026-12-02).
 * - Couloirs (2026-10-21) : computeLaneLayout (empilement, hauteur selon les membres, largeur commune),
 *   findLaneAt (couloir sous un point). Un membre a des x/y relatifs à son couloir, un item libre des x/y absolus.
 * - Conteneurs (canevas Schéma, 2026-12-03) : computeLaneLayout(…, 'containers') — même enregistrement qu'un couloir,
 *   rectangle libre à sa taille choisie (width/height, défaut CONTAINER_DEFAULT_*), agrandi pour englober ses membres ;
 *   sans place choisie, empilé sous les précédents.
 */
import { MarkerType, type Edge } from '@xyflow/react';
import type { Item, ItemRelation, ProcessCanvasView, ProcessItemView, ProcessQuestionView } from '@spok/shared';
import { getRelationMeta, isOfficialRelationType, isOrderingRelation } from '../../constants/relationTypes';
import { buildPertGraph, computePertRanks } from './pert-utils';

/** Position d'un nœud : laneId null/absent = libre (x/y absolus) ; sinon x/y relatifs au couloir. */
export type ProcessPosition = { itemId: string; x: number; y: number; laneId?: string | null };
/**
 * Couloir : bande nommée par un item (itemId), position = ordre d'empilement de haut en bas.
 * x/y : position libre (couloir déplacé à la main) ; null/absent = empilé automatiquement.
 */
export type ProcessLane = {
  id: string; itemId: string; position: number; x?: number | null; y?: number | null;
  /** Taille choisie d'un conteneur (Schéma) ; ignorée pour un couloir */
  width?: number | null; height?: number | null;
};
/**
 * Élément tel que le canevas l'affiche : vue de l'API, ou case « indisponible » (élément devenu illisible pour la
 * personne qui l'a posé : ni titre, ni type, ni lien). Seuls id / title / type / status servent aux calculs de mise en page.
 */
export type CanvasItem = {
  id: string;
  title: string;
  type: Item['type'];
  status: string | null;
  parentId: string | null;
  available: boolean;
  canOpen: boolean;
  canEdit: boolean;
  /** Espace de l'élément, seulement si le lecteur peut l'ouvrir */
  spaceId: string | null;
  question: ProcessQuestionView | null;
};
export type PlacedItem = { item: CanvasItem; x: number; y: number; laneId?: string | null };

export const UNAVAILABLE_TITLE = 'Élément indisponible';

export function canvasItemOf(itemId: string, view: ProcessItemView | null): CanvasItem {
  if (!view) {
    return { id: itemId, title: UNAVAILABLE_TITLE, type: 'UNDEFINED', status: null, parentId: null, available: false, canOpen: false, canEdit: false, spaceId: null, question: null };
  }
  return {
    id: view.id, title: view.title, type: view.type, status: view.status, parentId: view.parentId,
    available: true, canOpen: view.canOpen, canEdit: view.canEdit, spaceId: view.spaceId, question: view.question,
  };
}

/** Places du canevas ; une place rangée dans un couloir disparu redevient libre (évite un parentId orphelin xyflow). */
export function placedFromView(view: ProcessCanvasView | undefined): PlacedItem[] {
  if (!view) return [];
  const laneIds = new Set(view.lanes.map((l) => l.id));
  return view.nodes.map((n) => ({
    item: canvasItemOf(n.itemId, n.item), x: n.x, y: n.y, laneId: n.laneId && laneIds.has(n.laneId) ? n.laneId : null,
  }));
}

/** Panneau « Non placés » : éléments de l'espace du process ni posés, ni couloirs, ni le process lui-même. */
export function unplacedItems(spaceItems: Item[], view: ProcessCanvasView | undefined, processId: string): Item[] {
  const taken = new Set<string>([processId, ...(view?.nodes.map((n) => n.itemId) ?? []), ...(view?.lanes.map((l) => l.itemId) ?? [])]);
  return spaceItems.filter((i) => !taken.has(i.id));
}

/**
 * Branches d'une Question posée sur le canevas : une flèche en pointillés vers chaque élément posé auquel renvoie une
 * réponse (refItemId, déjà limité par l'API aux éléments montrés), étiquetée par la réponse ; la réponse retenue
 * (question tranchée) est pleine et plus épaisse. Ce ne sont pas des relations : ni modifiables ni supprimables ici.
 * endpoint : nœud qui représente un élément (lui-même, son couloir, un couloir replié) ou null s'il n'est pas affiché.
 */
export const QUESTION_BRANCH_HEX = '#6366f1';
export const QUESTION_CHOSEN_HEX = '#16a34a';
export function buildQuestionEdges(
  placed: PlacedItem[],
  endpoint: (itemId: string) => string | null,
): Edge[] {
  const edges: Edge[] = [];
  for (const { item } of placed) {
    const q = item.question;
    if (!q) continue;
    const source = endpoint(item.id);
    if (!source) continue;
    for (const o of q.options) {
      const target = o.refItemId ? endpoint(o.refItemId) : null;
      if (!target || target === source) continue;
      const chosen = q.chosenOptionId === o.id;
      const color = chosen ? QUESTION_CHOSEN_HEX : QUESTION_BRANCH_HEX;
      edges.push({
        id: `choice-${o.id}`,
        source,
        target,
        type: 'smoothstep',
        label: o.label,
        labelStyle: { fontSize: 11, fontWeight: chosen ? 700 : 500, fill: color },
        labelBgStyle: { fill: '#ffffff' },
        markerEnd: { type: MarkerType.ArrowClosed, color },
        style: { stroke: color, strokeWidth: chosen ? 2.5 : 1.5, ...(chosen ? {} : { strokeDasharray: '6 4' }) },
        focusable: false,
        data: { choice: true },
      });
    }
  }
  return edges;
}

// ── Voies des flèches (2026-10-21) ──
// Le tracé à angles droits tourne par défaut à mi-chemin : une flèche qui saute des colonnes tombait dans la voie
// verticale d'une autre et s'y superposait. Ici, chaque flèche « vers l'avant » tourne juste avant la colonne de sa
// cible, et les flèches qui arrivent dans une même colonne reçoivent chacune leur voie (décalées de EDGE_CHANNEL_STEP).
export const EDGE_CHANNEL_MARGIN = 24;
export const EDGE_CHANNEL_STEP = 10;

export type NodeBox = { x: number; y: number; width: number; height: number };

/** Marge autour d'un item qu'une voie horizontale ne doit pas traverser ; écart entre deux voies horizontales. */
const EDGE_OBSTACLE_PAD = 6;
const EDGE_CORRIDOR_OFFSET = 14;

/**
 * Routage des flèches vers l'avant (sources à gauche des cibles) :
 * - voie verticale « tardive » cx propre à la flèche, juste avant la colonne cible (groupée par colonne cible) ;
 * - voie verticale « précoce » ex, juste après la colonne source (groupée par colonne source) ;
 * - tronçon horizontal choisi parmi : ligne de départ [sx → cx] (data.centerX = cx), ligne de la cible
 *   [ex → tx] (data.centerX = ex), sinon voie de contournement à une hauteur libre [ex → cx] (data.corridor =
 *   { ex, y, cx }) — le premier qui ne traverse aucun autre item (marge EDGE_OBSTACLE_PAD) ni un tronçon horizontal
 *   déjà pris. Les flèches vers l'arrière ou entre colonnes collées gardent le tracé par défaut.
 */
export function assignEdgeChannels<E extends { source: string; target: string; data?: Record<string, unknown> }>(
  edges: E[],
  boxes: Map<string, NodeBox>,
  /** Boîtes à contourner (par défaut toutes) ; la vue exclut les couloirs, qui englobent leurs items */
  isObstacle: (nodeId: string) => boolean = () => true,
): E[] {
  type Routed = { edge: E; sx: number; tx: number; sy: number; ty: number; cx: number; ex: number };
  const forward: Routed[] = [];
  for (const edge of edges) {
    const s = boxes.get(edge.source);
    const t = boxes.get(edge.target);
    if (!s || !t) continue;
    const sx = s.x + s.width;
    const tx = t.x;
    if (tx - sx < 2 * EDGE_CHANNEL_MARGIN) continue; // vers l'arrière ou colonnes collées : tracé par défaut
    forward.push({ edge, sx, tx, sy: s.y + s.height / 2, ty: t.y + t.height / 2, cx: 0, ex: 0 });
  }

  // Voies verticales : tardive par colonne cible, précoce par colonne source (ordre de haut en bas)
  const assignVertical = (keyOf: (r: Routed) => number, set: (r: Routed, k: number) => void) => {
    const groups = new Map<number, Routed[]>();
    for (const r of forward) {
      const key = keyOf(r);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(r);
    }
    for (const group of groups.values()) {
      group.sort((a, b) => a.ty - b.ty || a.sy - b.sy);
      group.forEach((r, k) => set(r, k));
    }
  };
  assignVertical((r) => Math.round(r.tx / 20), (r, k) => {
    r.cx = Math.max(r.tx - EDGE_CHANNEL_MARGIN - k * EDGE_CHANNEL_STEP, r.sx + EDGE_CHANNEL_MARGIN);
  });
  assignVertical((r) => Math.round(r.sx / 20), (r, k) => {
    r.ex = Math.min(r.sx + EDGE_CHANNEL_MARGIN + k * EDGE_CHANNEL_STEP, r.tx - EDGE_CHANNEL_MARGIN);
  });

  const allBoxes = [...boxes.entries()].filter(([id]) => isObstacle(id));
  const taken: Array<{ y: number; x1: number; x2: number }> = [];
  const overlaps = (a1: number, a2: number, b1: number, b2: number) => Math.min(a2, b2) - Math.max(a1, b1) > 1;
  /** Tronçon horizontal [x1, x2] à la hauteur y libre : aucun autre item traversé, aucune voie déjà prise. */
  const isFree = (r: Routed, y: number, x1: number, x2: number) =>
    !allBoxes.some(([id, b]) => id !== r.edge.source && id !== r.edge.target
      && overlaps(x1, x2, b.x, b.x + b.width) && y > b.y - EDGE_OBSTACLE_PAD && y < b.y + b.height + EDGE_OBSTACLE_PAD)
    && !taken.some((t) => Math.abs(t.y - y) < EDGE_CHANNEL_STEP / 2 + 1 && overlaps(x1, x2, t.x1, t.x2));

  const routes = new Map<E, Record<string, unknown>>();
  // Les plus courtes d'abord : elles gardent les tracés directs, les longues contournent
  for (const r of [...forward].sort((a, b) => (a.tx - a.sx) - (b.tx - b.sx))) {
    if (isFree(r, r.sy, r.sx, r.cx)) {
      taken.push({ y: r.sy, x1: r.sx, x2: r.cx });
      routes.set(r.edge, { centerX: r.cx });
      continue;
    }
    if (isFree(r, r.ty, r.ex, r.tx)) {
      taken.push({ y: r.ty, x1: r.ex, x2: r.tx });
      routes.set(r.edge, { centerX: r.ex });
      continue;
    }
    // Contournement : hauteurs libres juste au-dessus / au-dessous des items gênants, la plus proche du milieu
    const middle = (r.sy + r.ty) / 2;
    const candidates = allBoxes
      .filter(([, b]) => overlaps(r.ex, r.cx, b.x, b.x + b.width))
      .flatMap(([, b]) => [b.y - EDGE_CORRIDOR_OFFSET, b.y + b.height + EDGE_CORRIDOR_OFFSET])
      .flatMap((y) => [y, y - EDGE_CHANNEL_STEP, y + EDGE_CHANNEL_STEP, y - 2 * EDGE_CHANNEL_STEP, y + 2 * EDGE_CHANNEL_STEP])
      .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
    const y = candidates.find((c) => isFree(r, c, r.ex, r.cx));
    if (y === undefined) { routes.set(r.edge, { centerX: r.cx }); continue; }
    taken.push({ y, x1: r.ex, x2: r.cx });
    routes.set(r.edge, { corridor: { ex: r.ex, y, cx: r.cx } });
  }

  // ── Retours (cible à gauche de la source, ex. sortie d'un couloir → entrée du suivant) ──
  // Sortie à droite de la source (ex), voie horizontale libre, rentrée à gauche de la cible (nx). Voies de
  // préférence dans l'espace entre deux couloirs (boîtes non-obstacles), sinon au-dessus / au-dessous des items.
  // La voie ne doit traverser aucun item, source et cible comprises (elle les longe sur toute la largeur).
  type Back = { edge: E; sx: number; sy: number; tx: number; ty: number; ex: number; nx: number };
  const back: Back[] = [];
  for (const edge of edges) {
    if (routes.has(edge)) continue;
    const s = boxes.get(edge.source);
    const t = boxes.get(edge.target);
    if (!s || !t) continue;
    const sx = s.x + s.width;
    if (t.x - sx >= 2 * EDGE_CHANNEL_MARGIN) continue; // vers l'avant : déjà routé (ou tracé par défaut)
    back.push({ edge, sx, sy: s.y + s.height / 2, tx: t.x, ty: t.y + t.height / 2, ex: 0, nx: 0 });
  }
  const groupBy = (list: Back[], keyOf: (b: Back) => number) => {
    const groups = new Map<number, Back[]>();
    for (const b of list) {
      const key = keyOf(b);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(b);
    }
    return [...groups.values()].map((g) => g.sort((a, b) => a.ty - b.ty || a.sy - b.sy));
  };
  for (const g of groupBy(back, (b) => Math.round(b.sx / 20))) g.forEach((b, k) => { b.ex = b.sx + EDGE_CHANNEL_MARGIN + k * EDGE_CHANNEL_STEP; });
  for (const g of groupBy(back, (b) => Math.round(b.tx / 20))) g.forEach((b, k) => { b.nx = b.tx - EDGE_CHANNEL_MARGIN - k * EDGE_CHANNEL_STEP; });

  const gapBoxes = [...boxes.entries()].filter(([id]) => !isObstacle(id)).map(([, b]) => b);
  const backIsFree = (y: number, x1: number, x2: number) =>
    !allBoxes.some(([, b]) => overlaps(x1, x2, b.x, b.x + b.width) && y > b.y - EDGE_OBSTACLE_PAD && y < b.y + b.height + EDGE_OBSTACLE_PAD)
    && !taken.some((t) => Math.abs(t.y - y) < EDGE_CHANNEL_STEP / 2 + 1 && overlaps(x1, x2, t.x1, t.x2));
  const spread = (y: number) => [y, y - EDGE_CHANNEL_STEP, y + EDGE_CHANNEL_STEP, y - 2 * EDGE_CHANNEL_STEP, y + 2 * EDGE_CHANNEL_STEP];

  for (const b of back) {
    const x1 = Math.min(b.nx, b.ex);
    const x2 = Math.max(b.nx, b.ex);
    const middle = (b.sy + b.ty) / 2;
    const byDistance = (a: number, c: number) => Math.abs(a - middle) - Math.abs(c - middle);
    // Espaces entre couloirs (bord haut / bas de chaque couloir, à mi-écart), puis abords des items
    const gapYs = gapBoxes.flatMap((g) => [g.y - LANE_GAP / 2, g.y + g.height + LANE_GAP / 2]).sort(byDistance);
    const itemYs = allBoxes
      .filter(([, o]) => overlaps(x1, x2, o.x, o.x + o.width))
      .flatMap(([, o]) => [o.y - EDGE_CORRIDOR_OFFSET, o.y + o.height + EDGE_CORRIDOR_OFFSET])
      .sort(byDistance);
    // Toutes les voies d'un espace entre couloirs (pas de 8 px) avant de chercher plus loin
    const gapTracks = (g: number) => [0, -8, 8, -16, 16].map((d) => g + d);
    const y = [...gapYs.flatMap(gapTracks), ...itemYs.flatMap(spread)].find((c) => backIsFree(c, x1, x2));
    if (y === undefined) continue; // aucune voie libre : tracé par défaut
    taken.push({ y, x1, x2 });
    routes.set(b.edge, { corridor: { ex: b.ex, y, cx: b.nx } });
  }

  return edges.map((e) => (routes.has(e) ? { ...e, data: { ...e.data, ...routes.get(e) } } : e));
}

// ── Géométrie des couloirs ──
// Couloirs empilés à partir de (0, 0), tous de la même largeur ; un membre est positionné relativement à son
// couloir, ses colonnes commencent après la bande de titre (LANE_CONTENT_X).
export const PROCESS_NODE_WIDTH = 192;
export const PROCESS_NODE_HEIGHT = 56;
export const LANE_HEADER_WIDTH = 150;
export const LANE_PADDING = 24;
/** Espace entre deux couloirs : assez large pour plusieurs voies de retour (2026-10-21, 16 → 40). */
export const LANE_GAP = 40;
export const LANE_MIN_HEIGHT = 110;
/** Couloir replié : boîte réduite en hauteur et en longueur (titre seul, items masqués) — bloc « sous-processus ». */
export const LANE_COLLAPSED_HEIGHT = 44;
export const LANE_COLLAPSED_WIDTH = LANE_HEADER_WIDTH + 40;
export const LANE_MIN_WIDTH = 1200;
/** Abscisse de la première colonne, dans un couloir comme hors couloir (colonnes alignées). */
export const LANE_CONTENT_X = LANE_HEADER_WIDTH + LANE_PADDING;

export type LaneLayout = {
  /** width : largeur commune, ou LANE_COLLAPSED_WIDTH pour un couloir replié */
  lanes: Array<{ id: string; itemId: string; x: number; y: number; height: number; width: number; collapsed: boolean }>;
  width: number;
  /** Bas du dernier couloir (0 sans couloir). */
  bottom: number;
};

export function computeLaneLayout(
  lanes: ProcessLane[],
  nodes: Array<{ x: number; y: number; laneId?: string | null }>,
  collapsedIds: Set<string> = new Set(),
  grouping: 'lanes' | 'containers' = 'lanes',
): LaneLayout {
  const sorted = [...lanes].sort((a, b) => a.position - b.position);
  const members = nodes.filter((n) => n.laneId);
  if (grouping === 'containers') return computeContainerLayout(sorted, members, collapsedIds);
  const width = Math.max(LANE_MIN_WIDTH, ...members.map((n) => n.x + PROCESS_NODE_WIDTH + LANE_PADDING));
  let y = 0;
  let bottom = 0;
  const out: LaneLayout['lanes'] = [];
  for (const lane of sorted) {
    const collapsed = collapsedIds.has(lane.id);
    const own = members.filter((n) => n.laneId === lane.id);
    const height = collapsed
      ? LANE_COLLAPSED_HEIGHT
      : Math.max(LANE_MIN_HEIGHT, ...own.map((n) => n.y + PROCESS_NODE_HEIGHT + LANE_PADDING));
    const laneWidth = collapsed ? LANE_COLLAPSED_WIDTH : width;
    const free = lane.x != null && lane.y != null;
    if (free) {
      // Couloir déplacé : à sa place, hors de la pile
      out.push({ id: lane.id, itemId: lane.itemId, x: lane.x!, y: lane.y!, height, width: laneWidth, collapsed });
      continue;
    }
    out.push({ id: lane.id, itemId: lane.itemId, x: 0, y, height, width: laneWidth, collapsed });
    bottom = y + height;
    y = bottom + LANE_GAP;
  }
  // bottom : bas de la pile des couloirs non déplacés (sert à ranger les items libres)
  return { lanes: out, width, bottom };
}

// ── Conteneurs (Schéma) ──
export const CONTAINER_HEADER_HEIGHT = 36;
export const CONTAINER_DEFAULT_WIDTH = 480;
export const CONTAINER_DEFAULT_HEIGHT = 240;
export const CONTAINER_COLLAPSED_WIDTH = 240;
/** Taille minimale d'un conteneur (redimensionnement) : un titre et une case */
export const CONTAINER_MIN_WIDTH = PROCESS_NODE_WIDTH + 2 * LANE_PADDING;
export const CONTAINER_MIN_HEIGHT = CONTAINER_HEADER_HEIGHT + PROCESS_NODE_HEIGHT + LANE_PADDING;

/** Rectangles libres : taille choisie (ou par défaut) agrandie pour englober les membres ; sans place, empilés. */
function computeContainerLayout(
  sorted: ProcessLane[],
  members: Array<{ x: number; y: number; laneId?: string | null }>,
  collapsedIds: Set<string>,
): LaneLayout {
  let y = 0;
  let bottom = 0;
  let width = 0;
  const out: LaneLayout['lanes'] = [];
  for (const lane of sorted) {
    const collapsed = collapsedIds.has(lane.id);
    const own = members.filter((n) => n.laneId === lane.id);
    const w = collapsed ? CONTAINER_COLLAPSED_WIDTH
      : Math.max(lane.width ?? CONTAINER_DEFAULT_WIDTH, CONTAINER_MIN_WIDTH, ...own.map((n) => n.x + PROCESS_NODE_WIDTH + LANE_PADDING));
    const h = collapsed ? LANE_COLLAPSED_HEIGHT
      : Math.max(lane.height ?? CONTAINER_DEFAULT_HEIGHT, CONTAINER_MIN_HEIGHT, ...own.map((n) => n.y + PROCESS_NODE_HEIGHT + LANE_PADDING));
    width = Math.max(width, w);
    if (lane.x != null && lane.y != null) {
      out.push({ id: lane.id, itemId: lane.itemId, x: lane.x, y: lane.y, height: h, width: w, collapsed });
      continue;
    }
    out.push({ id: lane.id, itemId: lane.itemId, x: 0, y, height: h, width: w, collapsed });
    bottom = y + h;
    y = bottom + LANE_GAP;
  }
  return { lanes: out, width, bottom };
}

/** Couloir dont la bande contient le point (coordonnées absolues du canevas), sinon null. */
export function findLaneAt(layout: LaneLayout, point: { x: number; y: number }): string | null {
  // Un couloir replié ne reçoit pas d'item (ses membres sont masqués)
  return layout.lanes.find((l) => !l.collapsed && point.x >= l.x && point.x <= l.x + l.width
    && point.y >= l.y && point.y <= l.y + l.height)?.id ?? null;
}

/** Relation dessinée sur le canevas (ProcessRelationView de l'API, ou ItemRelation) */
export type ProcessEdgeRelation = Pick<ItemRelation, 'id' | 'fromItemId' | 'toItemId' | 'type'> & { label?: string | null };

/**
 * endpointOverrides : item → nœud qui le représente à la place de son propre nœud (2026-10-21) — titre d'un couloir
 * (le lien est gardé, relié au couloir comme à un sous-processus) ou membre d'un couloir replié. Un lien dont les
 * deux extrémités tombent sur le même nœud (lien interne d'un couloir replié) est masqué.
 */
export function buildProcessEdges(
  relations: ProcessEdgeRelation[],
  placedIds: Set<string>,
  endpointOverrides: Map<string, string> = new Map(),
  titleOf: (itemId: string) => string = () => '',
): Edge[] {
  const endpoint = (itemId: string) => endpointOverrides.get(itemId) ?? (placedIds.has(itemId) ? itemId : null);
  return relations
    .filter((r) => isOfficialRelationType(r.type))
    .map((r) => ({ r, source: endpoint(r.fromItemId), target: endpoint(r.toItemId) }))
    .filter((e): e is { r: ProcessEdgeRelation; source: string; target: string } => !!e.source && !!e.target && e.source !== e.target)
    .map(({ r, source, target }) => {
      const color = getRelationMeta(r.type).hex;
      return {
        id: `rel-${r.id}`,
        source,
        target,
        // Arête partagée RelationEdge (MindMap) : commentaire en icône au milieu, texte en infobulle au survol
        type: 'relation',
        markerEnd: { type: MarkerType.ArrowClosed, color },
        style: { stroke: color, strokeWidth: 2 },
        // fromItemId / toItemId : vrais items de la relation (source / target peuvent être un couloir) ;
        // fromTitle / toTitle : lus par l'infobulle du commentaire
        data: {
          relationId: r.id, type: r.type, label: r.label ?? '', fromItemId: r.fromItemId, toItemId: r.toItemId,
          fromTitle: titleOf(r.fromItemId), toTitle: titleOf(r.toItemId),
          // Angles droits : les flèches suivent les lignes des couloirs (les courbes les traversaient, 2026-10-21)
          pathStyle: 'smoothstep',
        },
      };
    });
}

/** Écart entre colonnes (rangs) et entre lignes du rangement automatique — nœud de 192 px de large. */
export const PROCESS_COLUMN_GAP = 260;
export const PROCESS_ROW_GAP = 90;

/**
 * Rangement « en processus » (bouton Réorganiser) : une colonne par rang de dépendance, de gauche à droite,
 * rangs calculés comme le PERT (computePertRanks) sur le graphe de processLayoutGraph : « Bloque » et « Permet »
 * d'abord, puis les autres liens qui ne reculent pas ; item sans lien ou pris dans un cycle → première colonne,
 * empilée dans l'ordre vertical actuel.
 * Branches multiples (2026-10-21) : dans les colonnes suivantes, un item se place à la hauteur moyenne de ses
 * prédécesseurs (il reste sur la ligne de sa branche) ; deux items qui voudraient la même hauteur sont décalés
 * vers le bas d'un PROCESS_ROW_GAP, sans chevauchement.
 * Couloirs (2026-10-21) : rangs globaux (colonnes communes à tous les couloirs et aux items libres, à partir de
 * LANE_CONTENT_X) ; chaque item reste dans son couloir et ses branches y sont rangées (seuls les prédécesseurs du
 * même couloir comptent pour la hauteur) ; les items libres sont rangés sous le dernier couloir.
 * Sans couloir : comportement d'origine (colonnes à partir de x = 0, lignes à partir de y = 0).
 */
export function layoutAsProcess(
  placed: PlacedItem[],
  relations: Array<Pick<ItemRelation, 'fromItemId' | 'toItemId' | 'type'>>,
  lanes: ProcessLane[] = [],
): ProcessPosition[] {
  // Le graphe PERT ne lit que les identifiants : un CanvasItem suffit
  const items = placed.map((p) => p.item) as unknown as Item[];
  const { predecessors, successors } = processLayoutGraph(items, relations);
  const ranks = computePertRanks(items, predecessors, successors);

  if (lanes.length === 0) {
    return rowsByBranch(placed, ranks, predecessors).map(({ p, rank, y }) => ({ itemId: p.item.id, x: rank * PROCESS_COLUMN_GAP, y }));
  }

  // Réorganiser remet tous les couloirs dans la pile (positions libres effacées par l'appelant)
  lanes = lanes.map((l) => ({ ...l, x: null, y: null }));
  const laneIds = new Set(lanes.map((l) => l.id));
  const groupOf = (p: PlacedItem) => (p.laneId && laneIds.has(p.laneId) ? p.laneId : null);
  const result: ProcessPosition[] = [];
  for (const lane of lanes) {
    const own = placed.filter((p) => groupOf(p) === lane.id);
    for (const { p, rank, y } of rowsByBranch(own, ranks, predecessors)) {
      result.push({ itemId: p.item.id, x: LANE_CONTENT_X + rank * PROCESS_COLUMN_GAP, y: LANE_PADDING + y, laneId: lane.id });
    }
  }
  // Items libres : sous les couloirs tels qu'ils seront une fois rangés
  const freeTop = computeLaneLayout(lanes, result).bottom + 2 * LANE_GAP;
  for (const { p, rank, y } of rowsByBranch(placed.filter((p) => groupOf(p) === null), ranks, predecessors)) {
    result.push({ itemId: p.item.id, x: LANE_CONTENT_X + rank * PROCESS_COLUMN_GAP, y: freeTop + y, laneId: null });
  }
  return result;
}

/**
 * Graphe du rangement (2026-12-02, signalement « réorganisation pas optimisée ») : les liens d'ordre (« Bloque »,
 * « Permet ») fixent d'abord les rangs comme au PERT ; puis chaque autre lien (« Pilote », « Lié à »…) entre deux
 * items posés est ajouté s'il ne recule pas par rapport à ces rangs et ne crée pas de cycle — il ordonne alors aussi
 * les colonnes et les lignes. Un lien qui recule (ex. retour en fin de chaîne vers le début) est ignoré : il ne fait
 * pas remonter la chaîne en première colonne. Le PERT, lui, ne suit toujours que les liens d'ordre.
 */
function processLayoutGraph(
  items: Item[],
  relations: Array<Pick<ItemRelation, 'fromItemId' | 'toItemId' | 'type'>>,
): { predecessors: Map<string, string[]>; successors: Map<string, string[]> } {
  const { predecessors, successors } = buildPertGraph(items, relations as ItemRelation[]);
  const baseRanks = computePertRanks(items, predecessors, successors);
  const reaches = (from: string, to: string) => {
    const seen = new Set<string>();
    const stack = [from];
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === to) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      stack.push(...(successors.get(cur) ?? []));
    }
    return false;
  };
  const others = relations
    .filter((r) => !isOrderingRelation(r.type) && r.fromItemId !== r.toItemId && predecessors.has(r.fromItemId) && predecessors.has(r.toItemId))
    .sort((a, b) => (baseRanks.get(a.fromItemId)! - baseRanks.get(b.fromItemId)!) || (baseRanks.get(a.toItemId)! - baseRanks.get(b.toItemId)!));
  for (const r of others) {
    if (baseRanks.get(r.fromItemId)! > baseRanks.get(r.toItemId)!) continue;
    if (successors.get(r.fromItemId)!.includes(r.toItemId) || reaches(r.toItemId, r.fromItemId)) continue;
    successors.get(r.fromItemId)!.push(r.toItemId);
    predecessors.get(r.toItemId)!.push(r.fromItemId);
  }
  return { predecessors, successors };
}

/**
 * Lignes d'un groupe (un couloir, ou les items libres) : colonne par colonne, chaque item à la hauteur moyenne de
 * ses prédécesseurs déjà rangés dans le groupe (première colonne : pile dans l'ordre vertical actuel), décalé vers
 * le bas d'un PROCESS_ROW_GAP en cas de conflit. Hauteurs relatives au groupe, à partir de 0.
 */
function rowsByBranch(
  group: PlacedItem[],
  ranks: Map<string, number>,
  predecessors: Map<string, string[]>,
): Array<{ p: PlacedItem; rank: number; y: number }> {
  const columns = new Map<number, PlacedItem[]>();
  for (const p of group) {
    const rank = ranks.get(p.item.id) ?? 0;
    if (!columns.has(rank)) columns.set(rank, []);
    columns.get(rank)!.push(p);
  }

  const newY = new Map<string, number>();
  const out: Array<{ p: PlacedItem; rank: number; y: number }> = [];
  for (const rank of [...columns.keys()].sort((a, b) => a - b)) {
    const wanted = new Map<string, number>();
    for (const p of columns.get(rank)!) {
      const predYs = (predecessors.get(p.item.id) ?? []).map((id) => newY.get(id)).filter((y): y is number => y !== undefined);
      wanted.set(p.item.id, predYs.length ? predYs.reduce((s, y) => s + y, 0) / predYs.length : -Infinity);
    }
    const column = columns.get(rank)!.sort((a, b) =>
      wanted.get(a.item.id)! - wanted.get(b.item.id)! || a.y - b.y || a.x - b.x);

    let prevY = -Infinity;
    for (const p of column) {
      const y = Math.max(wanted.get(p.item.id)!, prevY + PROCESS_ROW_GAP, 0);
      newY.set(p.item.id, y);
      prevY = y;
      out.push({ p, rank, y });
    }
  }
  return out;
}

const normalize = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function filterUnplaced(unplaced: Item[], query: string): Item[] {
  const q = normalize(query.trim());
  if (!q) return unplaced;
  return unplaced.filter((i) => normalize(i.title || '').includes(q));
}
