/* Layout de la MindMap : placement radial des nœuds, arêtes, rafraîchissement des callbacks des nœuds (withCurrentCallbacks) — zone fragile (cf. CLAUDE.md).
   Radial unique (décision Thomas 2026-12-06) : UN seul calcul pour toute la carte, refait en entier à chaque changement
   (buildMindmapGraph) — aucune position enregistrée, aucune place libre, aucun ré-éventail local : la même structure donne
   toujours la même carte. L'espace au centre, un anneau par profondeur ; chaque branche a un secteur proportionnel à sa taille
   (radialLayout). Les sous-espaces affichés sont des branches de premier niveau, après les éléments de l'espace (un
   sous-sous-espace est une branche de son espace parent, après ses éléments). La première branche part du haut, sens horaire.
   - mindmapLayoutTree : arbre unique (éléments + nœuds child-space-<id>), branches repliées sans enfants
   - computeMindmapPositions : centres des nœuds (radialLayout, cercle complet)
   - applyManualOffsets : décalages donnés à la main (demande Thomas 2026-12-06, pour réfléchir aux relations) — un nœud
     lâché hors d'une cible garde son décalage par rapport à sa place calculée, et sa branche le suit ; gardés dans le
     navigateur par la vue jusqu'à « Remettre en place ». Seule exception à la règle unique, toujours relative au calcul.
   - calculateLayout / buildPortalNodesAndEdges : nœuds et arêtes React Flow aux positions données
   - radialLayout est aussi utilisé par la Loupe (loupe-scene.ts) : ne pas changer sa signature. */
import { matchesCriteria, matchesStatus, matchesType } from '../../lib/itemHighlight';
import type { Node, Edge } from '@xyflow/react';
import { MarkerType } from '@xyflow/react';
import type { ItemWithRelations, StatusConfig, SpaceWithRole } from '@spok/shared';
import { getRelationMeta } from '../../constants/relationTypes';

// Libellé d'arête : source unique constants/relationTypes.ts (type hors liste → nom brut)
function relationEdgeLabel(type: string, label?: string | null): string {
  const base = getRelationMeta(type).label;
  if (!label) return base;
  const short = label.length > 30 ? label.slice(0, 27) + '…' : label;
  return `${base} · ${short}`;
}
import {
  type TreeItem,
  type PortalState,
  getStatusColor,
  tailwindBgToHex,
  getContrastTextColor,
  buildTree,
  countDescendants,
  maxDepth,
} from './mindmap-utils';

export const SPACE_NODE_ID = '__space__';

const RING_STEP = 300; // distance minimale entre deux anneaux
const RING_MAX_STEP = 1200; // borne : un parent très chargé ne projette pas ses enfants à l'autre bout de la carte
const RING_MIN_SPACING = 160; // écart minimal entre deux voisins d'un même anneau (largeur d'un nœud : 150)

/** Demi-taille d'un nœud élément ou sous-espace : position React Flow (coin haut-gauche) = centre - NODE_HALF. */
const NODE_HALF = { x: 75, y: 20 };

/**
 * Disposition radiale d'un sous-arbre autour d'un centre : les nœuds d'une même profondeur sont sur le même anneau, à
 * intervalles réguliers. Chaque branche reste dans son secteur, dont l'angle dépend de son nombre de feuilles (mêlé à une part
 * égale, pour qu'une grosse branche n'écrase pas ses sœurs) : deux branches voisines ne se croisent pas.
 * L'intervalle entre anneaux s'élargit jusqu'à ce que les voisins les plus serrés ne se recouvrent plus (borné par RING_MAX_STEP).
 * - dirAngle / arc : direction et ouverture du secteur ; arc = 2π pour un cercle complet
 * - childrenOf : enfants VISIBLES d'un nœud (sans les branches repliées)
 */
export function radialLayout<T extends { id: string }>(
  roots: T[],
  childrenOf: (node: T) => T[],
  center: { x: number; y: number },
  dirAngle: number,
  arc: number,
  minStep = RING_STEP,
): Map<string, { x: number; y: number }> {
  const leavesOf = (node: T): number => {
    const kids = childrenOf(node);
    return kids.length === 0 ? 1 : kids.reduce((sum, k) => sum + leavesOf(k), 0);
  };
  const placed: Array<{ id: string; angle: number; depth: number }> = [];
  const anglesByDepth = new Map<number, number[]>();

  const assign = (nodes: T[], start: number, span: number, depth: number) => {
    const leaves = nodes.map(leavesOf);
    const total = leaves.reduce((s, v) => s + v, 0);
    let cursor = start;
    nodes.forEach((node, i) => {
      const slot = span * (0.5 / nodes.length + 0.5 * (leaves[i] / total));
      const angle = cursor + slot / 2;
      placed.push({ id: node.id, angle, depth });
      anglesByDepth.set(depth, [...(anglesByDepth.get(depth) ?? []), angle]);
      assign(childrenOf(node), cursor, slot, depth + 1);
      cursor += slot;
    });
  };
  assign(roots, dirAngle - arc / 2, arc, 1);

  let step = minStep;
  for (const [depth, angles] of anglesByDepth) {
    const sorted = [...angles].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      step = Math.max(step, RING_MIN_SPACING / (Math.max(sorted[i] - sorted[i - 1], 0.001) * depth));
    }
  }
  step = Math.min(step, RING_MAX_STEP);

  return new Map(placed.map(({ id, angle, depth }) => [id, {
    x: center.x + step * depth * Math.cos(angle),
    y: center.y + step * depth * Math.sin(angle),
  }]));
}

/** Nœud du calcul unique : un élément (id de l'item) ou un sous-espace (child-space-<id>). */
export interface LayoutNode { id: string; children: LayoutNode[] }

/** Sous-espace affiché sur la carte, dans l'ordre d'affichage. */
export interface DisplayedSpace { id: string; parentId: string | null; space: SpaceWithRole | undefined }

/**
 * Sous-espaces à afficher : les sous-espaces descendants (childSpaces, dans leur ordre), puis tout autre espace dont des
 * éléments sont présents. parentId n'est gardé que si l'espace parent est lui-même affiché (sinon branche de la racine).
 */
export function displayedSpaceList(
  childSpaces: SpaceWithRole[],
  portalItemsBySpace: Map<string, ItemWithRelations[]>,
  communitySpaces: SpaceWithRole[],
): DisplayedSpace[] {
  const list: DisplayedSpace[] = childSpaces.map(cs => ({ id: cs.id, parentId: null, space: cs }));
  const ids = new Set(list.map(e => e.id));
  for (const psId of portalItemsBySpace.keys()) {
    if (ids.has(psId)) continue;
    list.push({ id: psId, parentId: null, space: communitySpaces.find(s => s.id === psId) });
    ids.add(psId);
  }
  return list.map(e => {
    const parentId = e.space?.parentId ?? null;
    return { ...e, parentId: parentId && ids.has(parentId) && parentId !== e.id ? parentId : null };
  });
}

/**
 * Arbre unique de la carte : éléments racine de l'espace, puis sous-espaces de premier niveau. Un sous-espace a pour enfants
 * ses éléments racine, puis ses propres sous-espaces affichés. Une branche repliée n'a pas d'enfant.
 */
export function mindmapLayoutTree(
  tree: TreeItem[],
  collapsedIds: Set<string>,
  spaces: DisplayedSpace[],
  portalTrees: Map<string, TreeItem[]>,
): LayoutNode[] {
  const itemNode = (item: TreeItem): LayoutNode => ({
    id: item.id,
    children: collapsedIds.has(item.id) ? [] : item.children.map(itemNode),
  });
  const visited = new Set<string>(); // garde-fou : une boucle de parenté d'espaces ne bloque pas le calcul
  const spaceNode = (s: DisplayedSpace): LayoutNode => {
    visited.add(s.id);
    return {
      id: `child-space-${s.id}`,
      children: [
        ...(portalTrees.get(s.id) ?? []).map(itemNode),
        ...spaces.filter(c => c.parentId === s.id && !visited.has(c.id)).map(spaceNode),
      ],
    };
  };
  return [...tree.map(itemNode), ...spaces.filter(s => !s.parentId).map(spaceNode)];
}

/** Centres de tous les nœuds de l'arbre unique : cercle complet autour de l'espace (0,0), première branche en haut. */
export function computeMindmapPositions(roots: LayoutNode[]): Map<string, { x: number; y: number }> {
  if (roots.length === 0) return new Map();
  // Secteur de départ à -π/2 (haut de l'écran), cercle complet dans le sens horaire
  return radialLayout(roots, n => n.children, { x: 0, y: 0 }, Math.PI / 2, 2 * Math.PI);
}

/** Décalage donné à la main à un nœud, par rapport à sa place calculée. */
export type ManualOffsets = Record<string, { dx: number; dy: number }>;

/**
 * Applique les décalages manuels : un nœud décalé l'est avec toute sa branche (les décalages d'un parent et de ses
 * enfants s'additionnent). Un décalage d'un nœud absent (masqué, supprimé) est sans effet.
 */
export function applyManualOffsets(
  roots: LayoutNode[],
  positions: Map<string, { x: number; y: number }>,
  offsets: ManualOffsets | undefined,
): Map<string, { x: number; y: number }> {
  if (!offsets || Object.keys(offsets).length === 0) return positions;
  const out = new Map(positions);
  const walk = (node: LayoutNode, inherited: { dx: number; dy: number }) => {
    const own = offsets[node.id];
    const d = own ? { dx: inherited.dx + own.dx, dy: inherited.dy + own.dy } : inherited;
    const p = positions.get(node.id);
    if (p && (d.dx !== 0 || d.dy !== 0)) out.set(node.id, { x: p.x + d.dx, y: p.y + d.dy });
    node.children.forEach(child => walk(child, d));
  };
  roots.forEach(root => walk(root, { dx: 0, dy: 0 }));
  return out;
}

const topLeft = (center: { x: number; y: number }) => ({ x: center.x - NODE_HALF.x, y: center.y - NODE_HALF.y });

// Helper: get best edge handles from dx/dy between two positions
function getBestHandles(parentPos: { x: number; y: number }, childPos: { x: number; y: number }) {
  const dx = childPos.x - parentPos.x;
  const dy = childPos.y - parentPos.y;
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx > 0
      ? { sourceHandle: 'right-source', targetHandle: 'left' }
      : { sourceHandle: 'left-source', targetHandle: 'right' };
  }
  return dy > 0
    ? { sourceHandle: 'bottom-source', targetHandle: 'top' }
    : { sourceHandle: 'top-source', targetHandle: 'bottom' };
}

// Node data callbacks interface (to avoid passing 15+ individual params)
export interface MindMapCallbacks {
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdateStatus: (id: string, status: string) => void;
  onAddChild: (id: string) => void;
  onAddPortal: (id: string) => void;
  onToggleCollapse: (id: string) => void;
  onMoveToSpace?: (id: string) => void;
  onDuplicateToSpace?: (id: string) => void;
  onConvertToSpace?: (id: string) => void;
  onSelfAssign?: (id: string) => void;
  onMerge?: (id: string) => void;
  onAbsorbChildren?: (id: string) => void;
  onSplitDescription?: (id: string) => void;
  onOpenInNewTab?: (id: string) => void;
  /** Fin d'un glisser par la poignée hors de la barre latérale : le nœud garde ce déplacement (delta en coordonnées de la carte). */
  onDragRelease?: (id: string, delta: { dx: number; dy: number }) => void;
}

const NODE_CALLBACK_KEYS = [
  'onEdit', 'onDelete', 'onUpdateStatus', 'onAddChild', 'onAddPortal', 'onToggleCollapse',
  'onMoveToSpace', 'onDuplicateToSpace', 'onConvertToSpace', 'onSelfAssign',
  'onMerge', 'onAbsorbChildren', 'onSplitDescription', 'onOpenInNewTab', 'onDragRelease',
] as const satisfies readonly (keyof MindMapCallbacks)[];

/**
 * Remplace, dans les data d'un nœud déjà construit, les actions par leur version COURANTE.
 * Les nœuds stockent leurs callbacks à la construction ; un simple changement de contenu ne les reconstruit pas
 * → sans ça, un onDelete/onMerge/onConvertToSpace… gardait un handler de SpacePage
 * capturant une liste d'items ancienne (ex. « N descendants » à la suppression d'un parent vidé).
 * Ne touche qu'aux clés déjà présentes ; renvoie `data` inchangé si rien ne change.
 */
export function withCurrentCallbacks<T extends Record<string, unknown>>(data: T, callbacks: MindMapCallbacks): T {
  let next: T | null = null;
  for (const key of NODE_CALLBACK_KEYS) {
    if (!(key in data)) continue;
    const current = callbacks[key];
    if (data[key] !== current) {
      next = next ?? { ...data };
      (next as Record<string, unknown>)[key] = current;
    }
  }
  return next ?? data;
}

export interface MindMapLayoutOptions {
  hasPortalSupport: boolean;
  statusOptions: Array<{ id: string; label: string }>;
  highlightType?: string[];
  highlightStatus?: string[];
  searchMatchIds?: Set<string>;
  canEdit?: boolean;
  canEditItem?: (item: { createdById?: string }) => boolean;
  currentSpaceId?: string;
  portalSpaceNames?: Map<string, string>;
}

/** Fabrique un nœud mindmap ReactFlow pour un item (éléments de l'espace ET des sous-espaces). `position` = coin haut-gauche. */
export function buildMindmapNode(
  item: TreeItem,
  position: { x: number; y: number },
  statuses: StatusConfig[],
  collapsedIds: Set<string>,
  callbacks: MindMapCallbacks,
  options: MindMapLayoutOptions,
  isRoot: boolean,
): Node {
  const { onEdit, onDelete, onUpdateStatus, onAddChild, onAddPortal, onToggleCollapse, onMoveToSpace, onDuplicateToSpace, onConvertToSpace, onSelfAssign, onMerge, onAbsorbChildren, onSplitDescription, onOpenInNewTab, onDragRelease } = callbacks;
  const { hasPortalSupport, statusOptions, highlightType, highlightStatus, searchMatchIds, canEdit, canEditItem, currentSpaceId, portalSpaceNames } = options;
  const statusColor = getStatusColor(item.status, statuses);
  const hexColor = tailwindBgToHex(statusColor);
  const isPortal = !!(currentSpaceId && item.spaceId && item.spaceId !== currentSpaceId);
  return {
    id: item.id,
    type: 'mindmap',
    position,
    data: {
      label: item.title,
      item,
      statusColor,
      hexColor,
      textColor: getContrastTextColor(hexColor),
      onEdit,
      onDelete,
      onUpdateStatus,
      onAddChild,
      onAddPortal,
      onToggleCollapse,
      onMoveToSpace,
      onDuplicateToSpace,
      onConvertToSpace,
      onSelfAssign,
      onMerge,
      onAbsorbChildren,
      onSplitDescription,
      onOpenInNewTab,
      onDragRelease,
      statusOptions,
      isRoot,
      hasChildren: item.children.length > 0,
      isCollapsed: collapsedIds.has(item.id),
      childCount: countDescendants(item),
      hasPortalSupport: hasPortalSupport && !isPortal,
      isHighlighted: matchesCriteria(highlightType, highlightStatus, item.type, item.status),
      isDimmed: (highlightType ? !matchesType(highlightType, item.type) : false) || (highlightStatus ? !matchesStatus(highlightStatus, item.status) : false) || (searchMatchIds ? !searchMatchIds.has(item.id) : false),
      isSearchMatch: !!(searchMatchIds && searchMatchIds.has(item.id)),
      isDropTarget: false,
      canEdit: canEdit !== false && (canEditItem ? canEditItem(item) : true),
      isPortal,
      portalSpaceName: isPortal ? portalSpaceNames?.get(item.spaceId!) : undefined,
    },
  };
}

/** Arête hiérarchique parent→enfant, style dégressif selon la profondeur du sous-arbre. Les positions sont celles des nœuds. */
export function buildTreeEdge(
  effectiveParentId: string,
  item: TreeItem,
  parentPos: { x: number; y: number },
  childPos: { x: number; y: number },
): Edge {
  const { sourceHandle, targetHandle } = getBestHandles(parentPos, childPos);
  const depth = maxDepth(item);
  const isRootEdge = effectiveParentId === SPACE_NODE_ID;
  return {
    id: `${effectiveParentId}-${item.id}`,
    source: effectiveParentId,
    target: item.id,
    sourceHandle,
    targetHandle,
    type: 'default',
    style: {
      stroke: isRootEdge ? 'hsl(var(--primary))' : '#94a3b8',
      strokeWidth: isRootEdge ? 4 : Math.max(1.5, Math.min(4, 1.5 + depth * 0.8)),
      opacity: isRootEdge ? 0.9 : Math.max(0.5, Math.min(0.9, 0.5 + depth * 0.15)),
    },
  };
}

/** Arête de relation (pointillé violet). `handles` optionnels — recalculés ensuite par recalculateEdgeHandles. */
export function buildRelationEdge(
  relation: { id: string; type: string; label?: string | null; fromItemId: string; toItemId: string; fromItem?: { title?: string }; toItem?: { title?: string } },
  handles: { sourceHandle: string; targetHandle: string } = { sourceHandle: 'right-source', targetHandle: 'left' },
): Edge {
  return {
    id: `relation-${relation.id}`,
    source: relation.fromItemId,
    target: relation.toItemId,
    ...handles,
    type: 'relation',
    animated: true,
    style: { stroke: '#8b5cf6', strokeWidth: 2, strokeDasharray: '5,5' },
    markerEnd: { type: MarkerType.ArrowClosed, color: '#8b5cf6' },
    data: {
      relationId: relation.id,
      type: relation.type,
      label: relation.label || '',
      fromItemId: relation.fromItemId,
      fromTitle: relation.fromItem?.title || relation.fromItemId,
      toTitle: relation.toItem?.title || relation.toItemId,
    },
    label: relation.label ? undefined : relationEdgeLabel(relation.type, relation.label),
    labelStyle: { fontSize: 10, fill: '#8b5cf6' },
    labelBgStyle: { fill: 'white', fillOpacity: 0.8 },
  };
}

/**
 * Nœuds et arêtes des éléments de l'espace courant, aux centres donnés par `positions` (computeMindmapPositions).
 * Un élément sans position (branche repliée au-dessus) n'est pas affiché.
 */
export function calculateLayout(
  tree: TreeItem[],
  items: ItemWithRelations[],
  statuses: StatusConfig[],
  collapsedIds: Set<string>,
  spaceName: string,
  totalItemCount: number,
  callbacks: MindMapCallbacks,
  options: MindMapLayoutOptions,
  positions: Map<string, { x: number; y: number }>,
): { nodes: Node[]; edges: Edge[]; relationEdges: Edge[] } {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const spaceTopLeft = { x: -70, y: -25 };

  // Space node at center
  nodes.push({
    id: SPACE_NODE_ID,
    type: 'space',
    position: spaceTopLeft,
    data: { label: spaceName, spaceName, itemCount: totalItemCount },
  });
  const placedPos = new Map<string, { x: number; y: number }>([[SPACE_NODE_ID, spaceTopLeft]]);

  const place = (item: TreeItem, parentNodeId: string) => {
    const center = positions.get(item.id);
    if (!center) return;
    const pos = topLeft(center);
    placedPos.set(item.id, pos);
    nodes.push(buildMindmapNode(item, pos, statuses, collapsedIds, callbacks, options, parentNodeId === SPACE_NODE_ID));
    edges.push(buildTreeEdge(parentNodeId, item, placedPos.get(parentNodeId)!, pos));
    if (!collapsedIds.has(item.id)) item.children.forEach(child => place(child, item.id));
  };
  tree.forEach(root => place(root, SPACE_NODE_ID));

  // Create relation edges
  const relationEdges: Edge[] = [];
  items.forEach(item => {
    item.relationsFrom?.forEach(relation => {
      const sourcePos = placedPos.get(relation.fromItemId);
      const targetPos = placedPos.get(relation.toItemId);
      if (sourcePos && targetPos) relationEdges.push(buildRelationEdge(relation as any, getBestHandles(sourcePos, targetPos)));
    });
  });

  return { nodes, edges, relationEdges };
}

// ===================================================================
// Nœuds des sous-espaces, de leurs éléments et des portails manuels
// ===================================================================

export interface PortalBuildContext {
  positionedNodes: Node[];
  positions: Map<string, { x: number; y: number }>;
  spaces: DisplayedSpace[];
  portalTrees: Map<string, TreeItem[]>;
  portals: PortalState[];
  communitySpaces: SpaceWithRole[];
  portalSpaceNames: Map<string, string>;
  statuses: StatusConfig[];
  collapsedIds: Set<string>;
  items: ItemWithRelations[];
  portalItems: ItemWithRelations[];
  callbacks: MindMapCallbacks;
  options: MindMapLayoutOptions;
  removePortal: (id: string) => void;
}

export function buildPortalNodesAndEdges(
  ctx: PortalBuildContext,
  relationEdges: Edge[],
): { portalNodes: Node[]; portalEdges: Edge[]; portalRelationEdges: Edge[] } {
  const { positionedNodes, positions, spaces, portalTrees, portals, communitySpaces, portalSpaceNames, statuses, collapsedIds, items, portalItems, callbacks, options, removePortal } = ctx;

  const nodePos = new Map(positionedNodes.map(n => [n.id, n.position]));
  const portalNodes: Node[] = [];
  const portalEdges: Edge[] = [];

  // 1. Portails ajoutés à la main : à côté de leur élément parent
  portals.forEach((portal, index) => {
    const targetSpace = communitySpaces.find(s => s.id === portal.spaceId);
    const parentPos = nodePos.get(portal.parentItemId);
    if (!targetSpace || !parentPos) return;
    portalNodes.push({
      id: portal.id,
      type: 'portal',
      position: { x: parentPos.x + 200, y: parentPos.y + 50 + index * 80 },
      data: { space: targetSpace, onRemove: removePortal, portalId: portal.id },
    });
    portalEdges.push({
      id: `edge-${portal.parentItemId}-${portal.id}`,
      source: portal.parentItemId,
      target: portal.id,
      sourceHandle: 'right-source',
      targetHandle: 'left',
      type: 'default',
      style: { stroke: '#818cf8', strokeWidth: 1.5 },
    });
  });

  // 2. Nœuds des sous-espaces, reliés au nœud de leur espace parent affiché, sinon à la racine
  for (const entry of spaces) {
    const nodeId = `child-space-${entry.id}`;
    const center = positions.get(nodeId);
    if (!center) continue;
    const pos = topLeft(center);
    nodePos.set(nodeId, pos);
    const spaceData = entry.space || { id: entry.id, name: portalSpaceNames.get(entry.id) || entry.id, type: 'FOLDER' as any, createdAt: '', updatedAt: '', role: 'MEMBER' as any };
    portalNodes.push({
      id: nodeId,
      type: 'portal',
      position: pos,
      data: { space: spaceData, onRemove: () => {}, portalId: nodeId, isChildSpace: true },
    });
    portalEdges.push({
      id: `edge-space-${nodeId}`,
      source: entry.parentId ? `child-space-${entry.parentId}` : SPACE_NODE_ID,
      target: nodeId,
      sourceHandle: 'bottom-source',
      targetHandle: 'top',
      type: 'default',
      style: { stroke: '#6366f1', strokeWidth: 1.5 },
    });
  }

  // 3. Éléments des sous-espaces, aux positions du calcul unique
  for (const entry of spaces) {
    const placeItem = (item: TreeItem, parentNodeId: string, isRoot: boolean) => {
      const center = positions.get(item.id);
      if (!center) return;
      const pos = topLeft(center);
      nodePos.set(item.id, pos);
      portalNodes.push(buildMindmapNode(item, pos, statuses, collapsedIds, callbacks, options, isRoot));
      portalEdges.push({
        id: `portal-edge-${parentNodeId}-${item.id}`,
        source: parentNodeId,
        target: item.id,
        type: 'default',
        style: { stroke: '#818cf8', strokeWidth: 1.5 },
      });
      if (!collapsedIds.has(item.id)) item.children.forEach(child => placeItem(child, item.id, false));
    };
    (portalTrees.get(entry.id) ?? []).forEach(root => placeItem(root, `child-space-${entry.id}`, true));
  }

  // 4. Relations qui touchent un élément de sous-espace
  const allNodeIds = new Set([...positionedNodes.map(n => n.id), ...portalNodes.map(n => n.id)]);
  const portalRelationEdges: Edge[] = [];
  const existingRelationIds = new Set(relationEdges.map(e => e.data?.relationId));
  [...items, ...portalItems].forEach(item => {
    item.relationsFrom?.forEach(relation => {
      if (existingRelationIds.has(relation.id)) return;
      if (allNodeIds.has(relation.fromItemId) && allNodeIds.has(relation.toItemId)) {
        portalRelationEdges.push({
          id: `relation-${relation.id}`,
          source: relation.fromItemId,
          target: relation.toItemId,
          type: 'default',
          animated: true,
          style: { stroke: '#8b5cf6', strokeWidth: 2, strokeDasharray: '5,5' },
          markerEnd: { type: MarkerType.ArrowClosed, color: '#8b5cf6' },
          data: { relationId: relation.id, type: relation.type, label: relation.label || '', fromItemId: relation.fromItemId },
          label: relationEdgeLabel(relation.type, relation.label),
          labelStyle: { fontSize: 10, fill: '#8b5cf6' },
          labelBgStyle: { fill: 'white', fillOpacity: 0.8 },
        });
        existingRelationIds.add(relation.id);
      }
    });
  });

  return { portalNodes, portalEdges, portalRelationEdges };
}

export interface MindmapGraphInput {
  tree: TreeItem[];
  items: ItemWithRelations[];
  statuses: StatusConfig[];
  collapsedIds: Set<string>;
  spaceName: string;
  totalItemCount: number;
  callbacks: MindMapCallbacks;
  options: MindMapLayoutOptions;
  childSpaces: SpaceWithRole[];
  portalItemsBySpace: Map<string, ItemWithRelations[]>;
  communitySpaces: SpaceWithRole[];
  portalSpaceNames: Map<string, string>;
  portals: PortalState[];
  removePortal: (id: string) => void;
  /** Décalages donnés à la main (applyManualOffsets) ; absent = carte calculée seule. */
  offsets?: ManualOffsets;
}

/**
 * Carte complète en un seul calcul : arbre unique → positions → nœuds et arêtes (arbre, sous-espaces, relations).
 * Fonction pure : la vue l'appelle à chaque changement de structure, de repli ou d'affichage.
 */
export function buildMindmapGraph(input: MindmapGraphInput): { nodes: Node[]; treeEdges: Edge[]; relationEdges: Edge[] } {
  const { tree, items, statuses, collapsedIds, spaceName, totalItemCount, callbacks, options, childSpaces, portalItemsBySpace, communitySpaces, portalSpaceNames, portals, removePortal, offsets } = input;
  const spaces = displayedSpaceList(childSpaces, portalItemsBySpace, communitySpaces);
  const portalTrees = new Map(spaces.map(s => [s.id, buildTree(portalItemsBySpace.get(s.id) ?? [])]));
  const layoutRoots = mindmapLayoutTree(tree, collapsedIds, spaces, portalTrees);
  const positions = applyManualOffsets(layoutRoots, computeMindmapPositions(layoutRoots), offsets);

  const { nodes, edges, relationEdges } = calculateLayout(tree, items, statuses, collapsedIds, spaceName, totalItemCount, callbacks, options, positions);
  const { portalNodes, portalEdges, portalRelationEdges } = buildPortalNodesAndEdges({
    positionedNodes: nodes, positions, spaces, portalTrees, portals, communitySpaces, portalSpaceNames, statuses,
    collapsedIds, items, portalItems: [...portalItemsBySpace.values()].flat(), callbacks, options, removePortal,
  }, relationEdges);

  return {
    nodes: [...nodes, ...portalNodes],
    treeEdges: [...edges, ...portalEdges],
    relationEdges: [...relationEdges, ...portalRelationEdges],
  };
}
