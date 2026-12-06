/**
 * Vue Carte mentale (React Flow, disposition radiale).
 * Barre de vue : data-compact="600" (index.css) — icônes seules puis défilement si la place manque ; la légende
 * s'ouvre en portail pour ne pas être coupée par ce défilement.
 * Radial unique (décision Thomas 2026-12-06) : la carte n'a qu'une règle de placement (buildMindmapGraph, mindmap-layout.ts),
 * recalculée en entier à chaque changement de structure (ajout, suppression, déplacement, ordre des frères), de repli,
 * de focus, de sous-espaces ou de portails ; les nœuds glissent de leur ancienne place vers la nouvelle (applyGraph,
 * ANIM_MS, sans animation si l'utilisateur réduit les animations). Aucune position n'est enregistrée : les anciennes clés
 * localStorage (positions, épingles) sont effacées à l'ouverture. Plus de « Réorganiser », d'épingle ni de place libre.
 * Glisser un nœud : déposé sur une cible (nœud, sous-espace, espace central, barre latérale) il y est rangé ; lâché ailleurs,
 * il garde ce déplacement avec sa branche (demande Thomas 2026-12-06 : poser des éléments à part pour réfléchir aux
 * relations). Décalage par rapport à la place calculée (manualOffsets, applyManualOffsets), gardé dans ce navigateur
 * (mindmap-offsets-<espace>) jusqu'à « Remettre en place » (bouton visible seulement s'il y a un décalage). L'espace
 * central et les portails manuels reviennent toujours à leur place.
 * Changement de contenu seul : data patchées en place ; relations seules : arêtes seules (diffRelations).
 * Espaces affichés (2026-11-11) : tous les sous-espaces descendants de l'espace courant, à toute profondeur (childSpaces),
 * chacun relié au nœud de son parent. Bouton « Sous-espaces » (2026-12-03, cmx7c9fnw006b6tl9wi8oe0nz) : les masque avec
 * leurs éléments (childSpaces vide, hiddenSubspaceIds filtre portalItemsBySpace) ; choix par espace en localStorage
 * (mindmap-subspaces-<id>, « 0 » = masqués), affichés par défaut ; bouton grisé sans sous-espace. Les portails manuels restent.
 * Dépôt sous un élément d'un autre espace (2026-11-15) : onMoveUnderItem (branche déplacée dans l'espace de la cible puis
 * rattachée, confirmation si des relations sont coupées) ; onMove ne sert qu'au reparentage dans un même espace.
 * Dépôt sur le nœud de son propre sous-espace = retour à la racine de ce sous-espace (onMove parent null).
 * Dépôt d'un élément de sous-espace sur le nœud central = déplacement à la racine de l'espace courant (onMoveToSpaceDirect).
 * Toggle relations : lastRelationEdgesRef met en cache les edges de relation pour
 * les ajouter/retirer sans déclencher de recalcul de layout.
 * Callbacks des nœuds (onDelete, onMerge…) : rafraîchis dans les data des nœuds existants à chaque
 * changement de layoutCallbacks (withCurrentCallbacks) — sinon handlers périmés (2026-09-28).
 * Cadrage d'ouverture (initialFit, 2026-10-10) : carte entière ; sur mobile, si le zoom tombe
 * sous 0,6, centrage sur le nœud espace à 0,6 pour garder les étiquettes lisibles. Recadré quand des nœuds arrivent juste
 * après l'ouverture (OPENING_FIT_MS), tant que l'utilisateur n'a ni déplacé ni zoomé (onMoveEnd avec événement seulement :
 * sans événement, c'est notre propre cadrage).
 * « Tout voir » : FitViewButton, à droite avant Légende (2026-12-04) — violet (famille recadrage), ne déplace rien.
 * Relations et Sous-espaces : interrupteurs ViewToggle (options oui / non communes à toutes les vues, 2026-12-04).
 * En-tête : chaque commande sous HelpHint (textes : mindmap.help.ts → hints), pas de `title` natif.
 * Zoom au pincement du pad hors macOS : useTrackpadPinchZoom (React Flow ne compense que sur Mac).
 * Modales de relation : composants partagés components/relations/RelationCreateDialog / RelationEditDialog
 * (phrases « A bloque B » + explication du type) ; onConnect / onEdgeClick ne font qu'ouvrir ces modales.
 */
import { matchesCriteria, matchesStatus, matchesType } from '../../lib/itemHighlight';
import { useMemo, useCallback, useEffect, useState, useRef, useImperativeHandle, forwardRef, useContext } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useCollapsedIds } from '../../lib/useCollapsedIds';
import { RelationCreateDialog } from '../relations/RelationCreateDialog';
import { RelationEditDialog } from '../relations/RelationEditDialog';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useTrackpadPinchZoom } from '../../hooks/useTrackpadPinchZoom';
import {
  ReactFlow,
  Node,
  Edge,
  Background,
  Controls,
  MiniMap,
  Panel,
  useNodesState,
  useEdgesState,
  useReactFlow,
  ReactFlowProvider,
  Connection,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { ItemWithRelations, SpaceReferentiels, SpaceWithRole } from '@spok/shared';
import { SidebarDropContext } from '../Layout';
import { DEFAULT_REFERENTIELS } from '@spok/shared';
import { ChevronRight, FolderOpen, FolderTree, ExternalLink, Link2, Maximize2, RotateCcw, Share2 } from 'lucide-react';
import { ACTION_BUTTON_CLASS } from '../../constants/actionColors';
import { ViewToggle } from '../ui/ViewToggle';
import { FitViewButton } from '../ui/FitViewButton';
import { ViewHelpButton } from '../ViewHelpButton';
import { toPng } from 'html-to-image';
import { getViewportForBounds } from '@xyflow/react';
import { jsPDF } from 'jspdf';
import { CollapseToggleButton } from '../ui/CollapseToggleButton';
import { ExportDropdownButton } from '../ui/ExportDropdownButton';
import { buildExportFilename, exportCSV, exportExcel, exportDataPDF } from '../../lib/exportUtils';

import {
  type TreeItem,
  type PortalState,
  RELATION_TYPES,
  buildTree,
  collectVisibleDescendantIds,
  getAbsolutePositions,
  recalculateEdgeHandles,
  findTreeNode,
  getStatusColor,
  tailwindBgToHex,
  getContrastTextColor,
} from './mindmap-utils';
import { nodeTypes } from './mindmap-nodes';
import { SPACE_NODE_ID, buildMindmapGraph, buildRelationEdge, withCurrentCallbacks, type ManualOffsets, type MindMapCallbacks, type MindMapLayoutOptions } from './mindmap-layout';

const OPENING_FIT_MS = 5000; // durée après l'ouverture pendant laquelle l'arrivée de nœuds recadre la carte
const ANIM_MS = 300; // durée du glissement des nœuds vers leur nouvelle place
import { diffRelations } from './mindmap-incremental';
import { RelationEdge } from './RelationEdge';
import { HelpHint } from '../../help/HelpHint';
import { help as mindmapHelp } from './help/mindmap.help';

/** Infobulles de l'en-tête — textes dans la fiche d'aide (mindmap.help.ts, hints). */
const MH = mindmapHelp.hints!;

const edgeTypes = { relation: RelationEdge };

export interface MindMapViewHandle {
  expandAll: () => void;
  collapseAll: () => void;
  hasCollapsedNodes: boolean;
  fitAll: () => void;
}

interface MindMapViewProps {
  items: ItemWithRelations[];
  spaceName?: string;
  spaceId?: string;
  communitySpaces?: SpaceWithRole[];
  highlightType?: string[];
  highlightStatus?: string[];
  searchMatchIds?: Set<string>;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdateStatus: (id: string, status: string) => void;
  onAddChild: (parentId: string) => void;
  onMove?: (id: string, parentId: string | null, position: number) => void;
  onMoveToSpace?: (itemId: string) => void;
  onMoveToSpaceDirect?: (itemId: string, sourceSpaceId: string, targetSpaceId: string) => void;
  /** Dépôt sous un élément d'un autre espace : déplace la branche dans cet espace et la rattache à la cible */
  onMoveUnderItem?: (itemId: string, targetItemId: string) => void;
  onDuplicateToSpace?: (itemId: string) => void;
  onConvertToSpace?: (itemId: string) => void;
  onCreateRelation?: (fromItemId: string, toItemId: string, type: string, label?: string) => void;
  onDeleteRelation?: (itemId: string, relationId: string) => void;
  onUpdateRelation?: (itemId: string, relationId: string, data: { type?: string; label?: string | null }) => void;
  onSelfAssign?: (id: string) => void;
  onMerge?: (id: string) => void;
  onAbsorbChildren?: (id: string) => void;
  onSplitDescription?: (id: string) => void;
  onOpen?: (id: string) => void;
  onOpenInNewTab?: (id: string) => void;
  onReorder?: (spaceId: string, groups: { parentId: string | null; itemIds: string[] }[]) => void;
  referentiels?: SpaceReferentiels;
  canEdit?: boolean;
  canEditItem?: (item: { createdById?: string }) => boolean;
  // Toolbar props
  onStartTour?: () => void;
  pulseHelp?: boolean;
}

const MINDMAP_MIN_ZOOM = 0.01;
const MINDMAP_MAX_ZOOM = 2;

// Inner component that uses useReactFlow
function MindMapViewInner({
  items,
  spaceName = 'Espace',
  spaceId,
  communitySpaces = [],
  highlightType,
  highlightStatus,
  searchMatchIds,
  onEdit,
  onDelete,
  onAddChild,
  onMove,
  onMoveToSpace,
  onMoveToSpaceDirect,
  onMoveUnderItem,
  onDuplicateToSpace,
  onConvertToSpace,
  onCreateRelation,
  onDeleteRelation,
  onUpdateRelation,
  onUpdateStatus,
  onSelfAssign,
  onMerge,
  onAbsorbChildren,
  onSplitDescription,
  onOpen, onOpenInNewTab,
  referentiels,
  canEdit,
  canEditItem,
  onStartTour, pulseHelp,
  innerRef,
}: MindMapViewProps & { innerRef?: React.Ref<MindMapViewHandle> }) {
  // Track previous items to detect content-only vs structural changes
  const userHasInteracted = useRef(false);
  const openedAt = useRef(Date.now());
  useEffect(() => { userHasInteracted.current = false; openedAt.current = Date.now(); }, [spaceId]);
  // Les données de la carte arrivent en plusieurs temps à l'ouverture ; ensuite, une modification ne recadre plus la vue
  const isOpeningFit = () => !userHasInteracted.current && Date.now() - openedAt.current < OPENING_FIT_MS;
  const prevStructureRef = useRef<string>('');
  const prevRelationsRef = useRef<string>('');
  const prevDepsRef = useRef<string>('');
  const prevItemsRef = useRef<ItemWithRelations[]>([]);

  const { collapsedIds, setCollapsedIds } = useCollapsedIds(spaceId ?? '');
  const [focusedProjectId, setFocusedProjectId] = useState<string | null>(null);
  // Modales de relation : RelationCreateDialog / RelationEditDialog (focus, Échap, commentaire gérés par elles)
  const [pendingConnection, setPendingConnection] = useState<{ source: string; target: string } | null>(null);
  const [editingEdge, setEditingEdge] = useState<{ relationId: string; fromItemId: string; toItemId: string; type: string; label: string; sourceName: string; targetName: string } | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [showPortalDialog, setShowPortalDialog] = useState(false);
  useEscapeKey(() => setShowPortalDialog(false), showPortalDialog);
  const [pendingPortalParentId, setPendingPortalParentId] = useState<string | null>(null);
  // Focus du dialogue de portail : panneau, Tab piégé, restauration
  const portalDialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(portalDialogRef, showPortalDialog && !!pendingPortalParentId);
  const { fitView, getIntersectingNodes, getNodes, getNodesBounds: getNodesBoundsHook, getNode, getZoom, setCenter } = useReactFlow();
  const canvasRef = useRef<HTMLDivElement>(null);
  useTrackpadPinchZoom(canvasRef, MINDMAP_MIN_ZOOM, MINDMAP_MAX_ZOOM);

  // Cadrage d'ouverture : carte entière, sauf sur mobile si le texte devient illisible
  // (zoom < MOBILE_MIN_INITIAL_ZOOM) → centré sur le nœud espace à ce zoom (décision 2026-10-10).
  const initialFit = useCallback(() => {
    fitView({ padding: 0.1 });
    if (!window.matchMedia('(max-width: 767px)').matches) return;
    const MOBILE_MIN_INITIAL_ZOOM = 0.6;
    if (getZoom() >= MOBILE_MIN_INITIAL_ZOOM) return;
    const spaceNode = getNode(SPACE_NODE_ID);
    if (!spaceNode) return;
    const w = spaceNode.measured?.width ?? 0;
    const h = spaceNode.measured?.height ?? 0;
    setCenter(spaceNode.position.x + w / 2, spaceNode.position.y + h / 2, { zoom: MOBILE_MIN_INITIAL_ZOOM });
  }, [fitView, getZoom, getNode, setCenter]);
  const { setDropTargetId: setSidebarDropTargetId } = useContext(SidebarDropContext);

  // Helper: trouve l'espace sidebar sous les coordonnées écran
  // Number.isFinite : elementsFromPoint lève une exception sur une coordonnée non finie
  // (NaN/Infinity) — vu en prod sur un drag annulé/tactile (Sentry, Chrome OS).
  const getSidebarSpaceAtPoint = useCallback((x: number, y: number): string | null => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const els = document.elementsFromPoint(x, y);
    for (const el of els) {
      const spaceId = (el as HTMLElement).dataset?.sidebarSpaceId;
      if (spaceId) return spaceId;
    }
    return null;
  }, []);

  // localStorage keys
  const portalsStorageKey = spaceId ? `mindmap-portals-${spaceId}` : null;
  const subspacesStorageKey = spaceId ? `mindmap-subspaces-${spaceId}` : null;
  // Bouton « Sous-espaces » (2026-12-03) : affichés par défaut ; « 0 » enregistré = masqués pour cet espace
  const [showSubspaces, setShowSubspaces] = useState(() => {
    try { return !subspacesStorageKey || localStorage.getItem(subspacesStorageKey) !== '0'; } catch { return true; }
  });
  const toggleSubspaces = useCallback(() => {
    setShowSubspaces(v => {
      const next = !v;
      if (subspacesStorageKey) {
        try { if (next) localStorage.removeItem(subspacesStorageKey); else localStorage.setItem(subspacesStorageKey, '0'); } catch { /* ignore */ }
      }
      return next;
    });
  }, [subspacesStorageKey]);

  // Show/hide relation edges (cross-item arrows) without recalculating layout
  const [showRelations, setShowRelations] = useState(true);
  const lastRelationEdgesRef = useRef<Edge[]>([]);

  // Radial unique (2026-12-06) : les positions et épingles enregistrées par l'ancienne carte ne servent plus — effacées
  useEffect(() => {
    if (!spaceId) return;
    try {
      localStorage.removeItem(`mindmap-positions-v3-${spaceId}`);
      localStorage.removeItem(`mindmap-pinned-${spaceId}`);
    } catch { /* ignore */ }
  }, [spaceId]);

  // Décalages donnés à la main (lâcher hors d'une cible), par espace, jusqu'à « Remettre en place ».
  // Ref lue par buildGraph au moment du calcul ; hasOffsets ne sert qu'à afficher le bouton.
  const offsetsStorageKey = spaceId ? `mindmap-offsets-${spaceId}` : null;
  const offsetsRef = useRef<ManualOffsets>({});
  const [hasOffsets, setHasOffsets] = useState(false);
  useEffect(() => {
    let loaded: ManualOffsets = {};
    try { if (offsetsStorageKey) loaded = JSON.parse(localStorage.getItem(offsetsStorageKey) || '{}'); } catch { loaded = {}; }
    offsetsRef.current = loaded;
    setHasOffsets(Object.keys(loaded).length > 0);
  }, [offsetsStorageKey]);
  const storeOffsets = useCallback((next: ManualOffsets) => {
    offsetsRef.current = next;
    setHasOffsets(Object.keys(next).length > 0);
    if (!offsetsStorageKey) return;
    try {
      if (Object.keys(next).length === 0) localStorage.removeItem(offsetsStorageKey);
      else localStorage.setItem(offsetsStorageKey, JSON.stringify(next));
    } catch { /* ignore */ }
  }, [offsetsStorageKey]);
  /** Ajoute un déplacement au décalage d'un nœud (sa branche suit). */
  const addOffset = useCallback((id: string, delta: { dx: number; dy: number }) => {
    if (Math.abs(delta.dx) < 1 && Math.abs(delta.dy) < 1) return;
    const prev = offsetsRef.current[id] ?? { dx: 0, dy: 0 };
    storeOffsets({ ...offsetsRef.current, [id]: { dx: prev.dx + delta.dx, dy: prev.dy + delta.dy } });
  }, [storeOffsets]);
  /** Oublie le décalage d'un nœud rangé ailleurs (dépôt sur une cible). */
  const dropOffset = useCallback((id: string) => {
    if (!offsetsRef.current[id]) return;
    const { [id]: _removed, ...rest } = offsetsRef.current;
    storeOffsets(rest);
  }, [storeOffsets]);

  // Portals state
  const [portals, setPortals] = useState<PortalState[]>([]);
  const [portalsLoaded, setPortalsLoaded] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  /* Légende en portail (position fixe sous le bouton) : la barre de vue défile quand la place manque et couperait
     un panneau positionné dans la barre. */
  const [legendPos, setLegendPos] = useState<{ top: number; right: number } | null>(null);

  // Filter available spaces (same community, not current space)
  const availableSpaces = useMemo(() => {
    return communitySpaces.filter(s => s.id !== spaceId);
  }, [communitySpaces, spaceId]);

  // Tous les sous-espaces descendants de l'espace courant, à toute profondeur (2026-11-11) — chacun est
  // rattaché au nœud de son parent par buildPortalNodesAndEdges (displayedParentOf)
  const allChildSpaces = useMemo(() => {
    const descendantIds = new Set<string>();
    let frontier = new Set<string>(spaceId ? [spaceId] : []);
    while (frontier.size > 0) {
      const next = new Set<string>();
      for (const s of communitySpaces) {
        if (s.parentId && frontier.has(s.parentId) && !descendantIds.has(s.id) && s.id !== spaceId) {
          descendantIds.add(s.id);
          next.add(s.id);
        }
      }
      frontier = next;
    }
    return communitySpaces.filter(s => descendantIds.has(s.id));
  }, [communitySpaces, spaceId]);
  // Sous-espaces masqués (bouton « Sous-espaces ») : ni leurs nœuds, ni leurs éléments (filtrés de portalItemsBySpace)
  const childSpaces = useMemo(() => (showSubspaces ? allChildSpaces : []), [showSubspaces, allChildSpaces]);
  const hiddenSubspaceIds = useMemo(
    () => new Set(showSubspaces ? [] : allChildSpaces.map(s => s.id)),
    [showSubspaces, allChildSpaces],
  );

  const handleAddPortal = useCallback((parentItemId: string) => {
    setPendingPortalParentId(parentItemId);
    setShowPortalDialog(true);
  }, []);

  const addPortal = useCallback((targetSpaceId: string) => {
    if (!pendingPortalParentId) return;
    const newPortal: PortalState = {
      id: `portal-${Date.now()}`,
      spaceId: targetSpaceId,
      parentItemId: pendingPortalParentId,
    };
    setPortals(prev => [...prev, newPortal]);
    setShowPortalDialog(false);
    setPendingPortalParentId(null);
  }, [pendingPortalParentId]);

  const removePortal = useCallback((portalId: string) => {
    setPortals(prev => prev.filter(p => p.id !== portalId));
  }, []);

  // Load portals from localStorage when spaceId is available
  useEffect(() => {
    if (!portalsStorageKey) return;
    try {
      const saved = localStorage.getItem(portalsStorageKey);
      if (saved) {
        setPortals(JSON.parse(saved));
      }
    } catch { /* ignore */ }
    setPortalsLoaded(true);
  }, [portalsStorageKey]);

  // Save portals to localStorage when they change
  useEffect(() => {
    if (!portalsStorageKey || !portalsLoaded) return;
    localStorage.setItem(portalsStorageKey, JSON.stringify(portals));
  }, [portals, portalsStorageKey, portalsLoaded]);

  const hasPortalSupport = availableSpaces.length > 0;


  const statuses = useMemo(() => {
    return referentiels?.statuses || DEFAULT_REFERENTIELS.statuses;
  }, [referentiels]);

  const statusOptions = useMemo(() => statuses.filter(s => s.visible).sort((a, b) => a.order - b.order), [statuses]);

  const portalSpaceNames = useMemo(() => {
    if (!communitySpaces?.length || !spaceId) return new Map<string, string>();
    return new Map(communitySpaces.filter(s => s.id !== spaceId).map(s => [s.id, s.name]));
  }, [communitySpaces, spaceId]);

  const currentSpaceItems = useMemo(() => {
    if (!spaceId) return items;
    return items.filter(i => i.spaceId === spaceId);
  }, [items, spaceId]);

  // Types actually present in this space


  const portalItemsBySpace = useMemo(() => {
    if (!spaceId) return new Map<string, ItemWithRelations[]>();
    const map = new Map<string, ItemWithRelations[]>();
    for (const item of items) {
      if (item.spaceId && item.spaceId !== spaceId && !hiddenSubspaceIds.has(item.spaceId)) {
        const list = map.get(item.spaceId) || [];
        list.push(item);
        map.set(item.spaceId, list);
      }
    }
    return map;
  }, [items, spaceId, hiddenSubspaceIds]);

  const fullTree = useMemo(() => buildTree(currentSpaceItems), [currentSpaceItems]);

  const tree = useMemo(() => {
    if (!focusedProjectId) return fullTree;
    const focusedNode = findTreeNode(fullTree, focusedProjectId);
    if (!focusedNode) return fullTree;
    return focusedNode.children.length > 0 ? focusedNode.children : [focusedNode];
  }, [fullTree, focusedProjectId]);

  const displayName = useMemo(() => {
    if (!focusedProjectId) return spaceName;
    const item = items.find(i => i.id === focusedProjectId);
    return item?.title || spaceName;
  }, [focusedProjectId, items, spaceName]);

  const toggleCollapse = useCallback((id: string) => {
    setCollapsedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); } else { next.add(id); }
      return next;
    });
  }, []);

  const dragDescendants = useRef<{ ids: string[]; offsets: Map<string, { dx: number; dy: number }>; startPos: { x: number; y: number } } | null>(null);
  const dragStartPos = useRef<{ x: number; y: number } | null>(null);
  // Recalcule et pose la carte (fin d'un glisser, Remettre en place) — closure courante, comme exigé par les callbacks des nœuds
  const relayoutRef = useRef<() => void>(() => {});
  // Poignée lâchée hors de la barre latérale : le nœud garde ce déplacement
  const handleDragRelease = useCallback((id: string, delta: { dx: number; dy: number }) => {
    addOffset(id, delta);
    relayoutRef.current();
  }, [addOffset]);

  // Build callbacks and options objects for layout functions
  const layoutCallbacks: MindMapCallbacks = useMemo(() => ({
    onEdit, onDelete, onUpdateStatus, onAddChild,
    onAddPortal: handleAddPortal,
    onToggleCollapse: toggleCollapse,
    onMoveToSpace, onDuplicateToSpace, onConvertToSpace, onSelfAssign, onMerge, onAbsorbChildren, onSplitDescription, onOpen, onOpenInNewTab,
    onDragRelease: handleDragRelease,
  }), [onEdit, onDelete, onUpdateStatus, onAddChild, handleAddPortal, toggleCollapse, onMoveToSpace, onDuplicateToSpace, onConvertToSpace, onSelfAssign, onMerge, onAbsorbChildren, onSplitDescription, onOpen, onOpenInNewTab, handleDragRelease]);

  const layoutOptions: MindMapLayoutOptions = useMemo(() => ({
    hasPortalSupport, statusOptions,
    highlightType,
    highlightStatus,
    searchMatchIds, canEdit, canEditItem,
    currentSpaceId: spaceId,
    portalSpaceNames,
  }), [hasPortalSupport, statusOptions, highlightType, highlightStatus, searchMatchIds, canEdit, canEditItem, spaceId, portalSpaceNames]);

  // Carte complète en un calcul (radial unique). En vue focalisée sur un projet : ni sous-espaces ni leurs éléments.
  const emptyPortalItems = useMemo(() => new Map<string, ItemWithRelations[]>(), []);
  const buildGraph = useCallback(() => buildMindmapGraph({
    tree, items, statuses, collapsedIds, spaceName: displayName, totalItemCount: items.length,
    callbacks: layoutCallbacks, options: layoutOptions,
    childSpaces: focusedProjectId ? [] : childSpaces,
    portalItemsBySpace: focusedProjectId ? emptyPortalItems : portalItemsBySpace,
    communitySpaces, portalSpaceNames, portals, removePortal,
    offsets: focusedProjectId ? undefined : offsetsRef.current,
  }), [tree, items, statuses, collapsedIds, displayName, layoutCallbacks, layoutOptions, focusedProjectId, childSpaces, emptyPortalItems, portalItemsBySpace, communitySpaces, portalSpaceNames, portals, removePortal]);

  const [nodes, setNodes, onNodesChangeBase] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  // Pose une carte calculée : arêtes aussitôt, nœuds en glissant de leur ancienne place vers la nouvelle (ANIM_MS).
  // Un nouveau nœud part de l'ancienne place de son parent. Les data restent celles du state pendant le glissement
  // (seules les positions sont interpolées) : un changement de contenu ou de cible de dépôt n'est pas écrasé.
  const animFrameRef = useRef<number | null>(null);
  const applyGraph = useCallback((graph: ReturnType<typeof buildMindmapGraph>, animate: boolean) => {
    if (animFrameRef.current !== null) { cancelAnimationFrame(animFrameRef.current); animFrameRef.current = null; }
    const target = new Map(graph.nodes.map(n => [n.id, n.position]));
    lastRelationEdgesRef.current = recalculateEdgeHandles(graph.relationEdges, target);
    setEdges(recalculateEdgeHandles([...graph.treeEdges, ...(showRelations ? graph.relationEdges : [])], target));

    const from = getAbsolutePositions(getNodes());
    const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!animate || reduceMotion || from.size === 0) { setNodes(graph.nodes); return; }

    const parentOf = new Map(graph.treeEdges.map(e => [e.target, e.source]));
    const start = new Map<string, { x: number; y: number }>();
    for (const n of graph.nodes) {
      const parentId = parentOf.get(n.id);
      start.set(n.id, from.get(n.id) ?? (parentId ? from.get(parentId) : undefined) ?? n.position);
    }
    const moves = graph.nodes.some(n => {
      const s = start.get(n.id)!;
      return Math.abs(s.x - n.position.x) > 0.5 || Math.abs(s.y - n.position.y) > 0.5;
    });
    setNodes(graph.nodes.map(n => (moves ? { ...n, position: start.get(n.id)! } : n)));
    if (!moves) return;

    const t0 = performance.now();
    const frame = (now: number) => {
      const t = Math.min(1, (now - t0) / ANIM_MS);
      const ease = 1 - Math.pow(1 - t, 3);
      setNodes(current => current.map(n => {
        const to = target.get(n.id);
        const s = start.get(n.id);
        if (!to || !s) return n;
        return { ...n, position: t >= 1 ? to : { x: s.x + (to.x - s.x) * ease, y: s.y + (to.y - s.y) * ease } };
      }));
      animFrameRef.current = t < 1 ? requestAnimationFrame(frame) : null;
    };
    animFrameRef.current = requestAnimationFrame(frame);
  }, [getNodes, setNodes, setEdges, showRelations]);
  useEffect(() => () => { if (animFrameRef.current !== null) cancelAnimationFrame(animFrameRef.current); }, []);

  relayoutRef.current = () => applyGraph(buildGraph(), true);

  // « Remettre en place » : oublie tous les décalages, la carte reprend sa disposition calculée
  const resetOffsets = useCallback(() => {
    storeOffsets({});
    relayoutRef.current();
  }, [storeOffsets]);

  // Actions des nœuds toujours à jour : les nœuds existants ne sont plus reconstruits (layout
  // incrémental) et gardaient les callbacks de leur construction — ex. onDelete comptant les enfants
  // sur une ancienne liste. Ne touche qu'aux data (ni positions, ni arêtes, ni relayout).
  useEffect(() => {
    setNodes(current => {
      let changed = false;
      const next = current.map(n => {
        const data = withCurrentCallbacks(n.data as Record<string, unknown>, layoutCallbacks);
        if (data === n.data) return n;
        changed = true;
        return { ...n, data };
      });
      return changed ? next : current;
    });
  }, [layoutCallbacks, setNodes]);

  // Wrap onNodesChange to recalculate edge handles when nodes are dragged
  const onNodesChange = useCallback((changes: any) => {
    onNodesChangeBase(changes);
    const hasPositionChange = changes.some((c: any) => c.type === 'position' && c.position);
    if (hasPositionChange) {
      setNodes(currentNodes => {
        const absPositions = getAbsolutePositions(currentNodes);
        setEdges(currentEdges => recalculateEdgeHandles(currentEdges, absPositions));
        return currentNodes;
      });
    }
  }, [onNodesChangeBase, setNodes, setEdges]);

  // Signature structurelle : id + parentId + spaceId + position (les relations ont leur propre signature). spaceId : déposer
  // un élément sur un sous-espace ne change que son espace ; position : l'ordre des frères décide de leur place sur l'anneau.
  const structureSignature = useMemo(
    () => items.map(i => `${i.id}:${i.parentId || ''}:${i.spaceId || ''}:${i.position ?? 0}`).sort().join('|'),
    [items]
  );

  // Relations à part : leur changement ne touche que les arêtes, jamais le layout.
  const relationsSignature = useMemo(
    () => items
      .flatMap(i => (i.relationsFrom || []).map(r => `${r.id}:${r.type}:${r.label || ''}`))
      .sort().join('|'),
    [items]
  );

  // Deps nécessitant aussi un recalcul complet : repli/dépli, focus, portails, sous-espaces affichés.
  // Espaces enfants inclus : la liste des espaces de la communauté arrive souvent APRÈS le premier rendu (elle attend
  // l'espace courant) — sans eux ici, les nœuds d'espaces enfants n'apparaissaient qu'après rechargement (2026-10-28).
  const childSpacesSignature = childSpaces.map(s => `${s.id}:${s.name}`).join(',');
  const depsSignature = `${[...collapsedIds].sort().join(',')}|${displayName}|${portals.map(p => p.id).join(',')}|${childSpacesSignature}`;

  // Mise à jour des nœuds. Trois chemins (radial unique, 2026-12-06) :
  //  1. premier rendu, structure (ajout, suppression, déplacement, ordre) ou deps → carte entière recalculée, glissement
  //  2. contenu seul → patch data en place
  //  3. relations seules → arêtes seules
  useEffect(() => {
    const isFirstRender = prevStructureRef.current === '';
    const isStructuralChange = prevStructureRef.current !== structureSignature;
    const isRelationChange = prevRelationsRef.current !== relationsSignature;
    const isDepsChange = prevDepsRef.current !== depsSignature;
    prevStructureRef.current = structureSignature;
    prevRelationsRef.current = relationsSignature;
    prevDepsRef.current = depsSignature;
    const prevItems = prevItemsRef.current;
    prevItemsRef.current = items;

    // --- Chemin 1 : carte entière (premier rendu, structure, repli/dépli, portails, focus, sous-espaces) ---
    if (isFirstRender || isStructuralChange || isDepsChange) {
      applyGraph(buildGraph(), !isFirstRender);
      if (isOpeningFit()) setTimeout(initialFit, isFirstRender ? 50 : ANIM_MS + 50);
      return;
    }

    const itemMap = new Map(items.map(i => [i.id, i]));

    // --- Chemin 2 : contenu seul (patch en place, positions conservées) ---
    if (!isRelationChange) {
      setNodes(nds => nds.map(n => {
        if (n.type !== 'mindmap') return n;
        const item = itemMap.get(n.id);
        if (!item) return n;
        const statusColor = getStatusColor(item.status, statuses);
        const hexColor = tailwindBgToHex(statusColor);
        return {
          ...n,
          data: {
            ...n.data,
            label: item.title,
            item,
            statusColor,
            hexColor,
            textColor: getContrastTextColor(hexColor),
            isHighlighted: matchesCriteria(layoutOptions.highlightType, layoutOptions.highlightStatus, item.type, item.status),
            isDimmed: (layoutOptions.highlightType ? !matchesType(layoutOptions.highlightType, item.type) : false) || (layoutOptions.highlightStatus ? !matchesStatus(layoutOptions.highlightStatus, item.status) : false) || (layoutOptions.searchMatchIds ? !layoutOptions.searchMatchIds.has(item.id) : false),
            isSearchMatch: !!(layoutOptions.searchMatchIds && layoutOptions.searchMatchIds.has(item.id)),
          },
        };
      }));
      return;
    }

    // --- Chemin 3 : relations seules ---
    const relDiff = diffRelations(prevItems, items);
    setNodes(currentNodes => {
      const absPositions = getAbsolutePositions(currentNodes);
      const relationEdgesToAdd = relDiff.added
        .filter(rel => absPositions.has(rel.fromItemId) && absPositions.has(rel.toItemId))
        .map(rel => buildRelationEdge(rel));
      lastRelationEdgesRef.current = recalculateEdgeHandles(
        [...lastRelationEdgesRef.current.filter(e => !relDiff.removedIds.includes(e.data?.relationId as string)), ...relationEdgesToAdd],
        absPositions,
      );
      setEdges(currentEdges => {
        let nextEdges = currentEdges.filter(e => !relDiff.removedIds.some(rid => e.data?.relationId === rid));
        if (showRelations) nextEdges = [...nextEdges, ...recalculateEdgeHandles(relationEdgesToAdd, absPositions)];
        return nextEdges;
      });
      return currentNodes;
    });
  }, [items, statuses, layoutOptions, setNodes, setEdges, initialFit, structureSignature, relationsSignature, depsSignature, showRelations, applyGraph, buildGraph]);

  // Toggle relation edges without full layout recalculation
  useEffect(() => {
    setEdges(currentEdges => {
      const withoutRelations = currentEdges.filter(e => !e.data?.relationId);
      if (!showRelations) return withoutRelations;
      return [...withoutRelations, ...lastRelationEdgesRef.current];
    });
  }, [showRelations, setEdges]);

  // Update drop target highlight on nodes
  useEffect(() => {
    setNodes(nds => nds.map(n => {
      if (n.type !== 'mindmap' && n.type !== 'space') return n;
      const isTarget = n.id === dropTargetId;
      if (n.data?.isDropTarget === isTarget) return n;
      return { ...n, data: { ...n.data, isDropTarget: isTarget } };
    }));
  }, [dropTargetId, setNodes]);

  // Handle new connection (create relation)
  const onConnect = useCallback(
    (connection: Connection) => {
      if (connection.source && connection.target &&
          connection.source !== '__space__' && connection.target !== '__space__' &&
          !connection.source.startsWith('child-space-') && !connection.target.startsWith('child-space-')) {
        const allAvailableItems = [...items, ...Array.from(portalItemsBySpace.values()).flat()];
        const sourceItem = allAvailableItems.find(i => i.id === connection.source);
        const targetItem = allAvailableItems.find(i => i.id === connection.target);
        if (sourceItem && targetItem && sourceItem.parentId !== connection.target && targetItem.parentId !== connection.source) {
          setPendingConnection({ source: connection.source, target: connection.target });
        }
      }
    },
    [items, portalItemsBySpace]
  );

  const handleRelationTypeSelect = useCallback(
    (type: string, label?: string) => {
      if (pendingConnection) {
        onCreateRelation?.(pendingConnection.source, pendingConnection.target, type, label);
        setPendingConnection(null);
      }
    },
    [pendingConnection, onCreateRelation]
  );

  const pendingSourceItem = pendingConnection ? items.find(i => i.id === pendingConnection.source) : null;
  const pendingTargetItem = pendingConnection ? items.find(i => i.id === pendingConnection.target) : null;

  const onEdgeClick = useCallback(
    (_event: React.MouseEvent, edge: Edge) => {
      if (edge.id.startsWith('relation-') && edge.data?.relationId) {
        const sourceItem = items.find(i => i.id === edge.source);
        const targetItem = items.find(i => i.id === edge.target);
        const relType = (edge.data.type as string) || 'relates';
        const relLabel = (edge.data.label as string) || '';
        setEditingEdge({
          relationId: edge.data.relationId as string,
          fromItemId: edge.source,
          toItemId: edge.target,
          type: relType,
          label: relLabel,
          sourceName: sourceItem?.title || 'Inconnu',
          targetName: targetItem?.title || 'Inconnu',
        });
      }
    },
    [items]
  );

  const onNodeClick = useCallback(
    (event: React.MouseEvent, node: Node) => {
      const target = event.target as HTMLElement;
      if (target.closest('.nodrag')) return;
      if (node.id !== '__space__' && node.type !== 'portal') {
        onEdit(node.id);
      }
    },
    [onEdit]
  );

  const onNodeDoubleClick = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      if (node.type !== 'mindmap') return;
      const item = items.find(i => i.id === node.id);
      if (item?.type === 'PROJECT') {
        const treeNode = findTreeNode(fullTree, node.id);
        if (treeNode && treeNode.children.length > 0) {
          setFocusedProjectId(node.id);
          setTimeout(() => fitView({ padding: 0.1 }), 100);
        }
      }
    },
    [items, fullTree, fitView]
  );

  const exitProjectFocus = useCallback(() => {
    setFocusedProjectId(null);
    setTimeout(() => fitView({ padding: 0.1 }), 100);
  }, [fitView]);

  // Handle node drag start
  const onNodeDragStart = useCallback(
    (_event: React.MouseEvent, draggedNode: Node) => {
      // Place au début du glisser : le déplacement gardé au lâcher est mesuré depuis elle
      dragStartPos.current = getAbsolutePositions(getNodes()).get(draggedNode.id) ?? null;
      if (draggedNode.id === '__space__') return;

      // Portal child-space node: drag all its portal items along
      if (draggedNode.type === 'portal' && draggedNode.id.startsWith('child-space-')) {
        const portalSpaceId = draggedNode.id.replace('child-space-', '');
        const portalItems = portalItemsBySpace.get(portalSpaceId);
        if (!portalItems || portalItems.length === 0) {
          dragDescendants.current = null;
          return;
        }
        const itemIds = portalItems.map(i => i.id);
        const currentNodes = getNodes();
        const absPositions = getAbsolutePositions(currentNodes);
        const draggedAbsPos = absPositions.get(draggedNode.id);
        if (!draggedAbsPos) { dragDescendants.current = null; return; }
        const offsets = new Map<string, { dx: number; dy: number }>();
        for (const id of itemIds) {
          const pos = absPositions.get(id);
          if (pos) offsets.set(id, { dx: pos.x - draggedAbsPos.x, dy: pos.y - draggedAbsPos.y });
        }
        dragDescendants.current = { ids: itemIds, offsets, startPos: { ...draggedAbsPos } };
        return;
      }

      if (draggedNode.type === 'portal') return;

      let treeNode = findTreeNode(fullTree, draggedNode.id);
      if (!treeNode) {
        for (const [, pItems] of portalItemsBySpace.entries()) {
          const portalTree = buildTree(pItems);
          treeNode = findTreeNode(portalTree, draggedNode.id);
          if (treeNode) break;
        }
      }
      if (!treeNode || treeNode.children.length === 0) {
        dragDescendants.current = null;
        return;
      }

      const descendantIds = collectVisibleDescendantIds(treeNode, collapsedIds);
      if (descendantIds.length === 0) { dragDescendants.current = null; return; }

      const currentNodes = getNodes();
      const absPositions = getAbsolutePositions(currentNodes);
      const draggedAbsPos = absPositions.get(draggedNode.id);
      if (!draggedAbsPos) { dragDescendants.current = null; return; }

      const offsets = new Map<string, { dx: number; dy: number }>();
      for (const id of descendantIds) {
        const pos = absPositions.get(id);
        if (pos) offsets.set(id, { dx: pos.x - draggedAbsPos.x, dy: pos.y - draggedAbsPos.y });
      }
      dragDescendants.current = { ids: descendantIds, offsets, startPos: { ...draggedAbsPos } };
    },
    [fullTree, collapsedIds, getNodes, portalItemsBySpace]
  );

  // Handle node drag
  const onNodeDrag = useCallback(
    (event: React.MouseEvent, draggedNode: Node) => {
      if (draggedNode.id === '__space__') return;
      if (dragDescendants.current && dragDescendants.current.offsets.size > 0) {
        const currentNodes = getNodes();
        const absPositions = getAbsolutePositions(currentNodes);
        const draggedAbsPos = absPositions.get(draggedNode.id);
        if (draggedAbsPos) {
          const { offsets } = dragDescendants.current;
          setNodes(prevNodes => prevNodes.map(n => {
            const offset = offsets.get(n.id);
            if (!offset) return n;
            const newAbsX = draggedAbsPos.x + offset.dx;
            const newAbsY = draggedAbsPos.y + offset.dy;
            if (n.parentId) {
              const parentAbs = absPositions.get(n.parentId);
              if (parentAbs) return { ...n, position: { x: newAbsX - parentAbs.x, y: newAbsY - parentAbs.y } };
            }
            return { ...n, position: { x: newAbsX, y: newAbsY } };
          }));
        }
      }
      if (draggedNode.type === 'portal') return;

      // Highlight sidebar space under cursor
      const sidebarSpaceId = getSidebarSpaceAtPoint(event.clientX, event.clientY);
      setSidebarDropTargetId(sidebarSpaceId);

      if (!sidebarSpaceId) {
        const intersecting = getIntersectingNodes(draggedNode);
        const target = intersecting.find(n => n.type !== 'portal' && n.id !== draggedNode.id);
        setDropTargetId(target?.id || null);
      } else {
        setDropTargetId(null);
      }
    },
    [getIntersectingNodes, getNodes, setNodes, getSidebarSpaceAtPoint, setSidebarDropTargetId]
  );

  // Handle node drop
  const onNodeDragStop = useCallback(
    (event: React.MouseEvent, draggedNode: Node) => {
      setSidebarDropTargetId(null);

      // Drop sur la sidebar → déplacer l'item vers cet espace
      if (draggedNode.type === 'mindmap' && canEdit !== false) {
        const targetSidebarSpaceId = getSidebarSpaceAtPoint(event.clientX, event.clientY);
        if (targetSidebarSpaceId && spaceId && targetSidebarSpaceId !== spaceId) {
          const draggedItem = items.find(i => i.id === draggedNode.id);
          const sourceSpaceId = draggedItem?.spaceId || spaceId;
          if (sourceSpaceId !== targetSidebarSpaceId) {
            onMoveToSpaceDirect?.(draggedNode.id, sourceSpaceId, targetSidebarSpaceId);
          }
          dropOffset(draggedNode.id);
          dragStartPos.current = null;
          dragDescendants.current = null;
          setDropTargetId(null);
          relayoutRef.current();
          return;
        }
      }

      // Déplacement depuis le début du glisser (nœud et branche gardent ce décalage s'il est lâché hors d'une cible)
      const startPos = dragStartPos.current;
      dragStartPos.current = null;
      const endPos = getAbsolutePositions(getNodes()).get(draggedNode.id);
      const moved = startPos && endPos ? { dx: endPos.x - startPos.x, dy: endPos.y - startPos.y } : null;

      // Nœud de sous-espace lâché : il garde son déplacement avec ses éléments (pas de dépôt pour lui)
      if (draggedNode.id.startsWith('child-space-')) {
        if (moved) addOffset(draggedNode.id, moved);
        dragDescendants.current = null;
        setDropTargetId(null);
        relayoutRef.current();
        return;
      }

      // Espace central ou portail manuel : aucune position n'est gardée, il revient à sa place
      if (draggedNode.id === '__space__' || draggedNode.type === 'portal') {
        dragDescendants.current = null;
        setDropTargetId(null);
        relayoutRef.current();
        return;
      }

      const intersecting = getIntersectingNodes(draggedNode);

      // Check if dropped on a portal node → move to that space
      const portalTarget = intersecting.find(n => n.type === 'portal' && n.id !== draggedNode.id);
      if (portalTarget && onMoveToSpaceDirect && spaceId && canEdit !== false) {
        // Resolve target space ID from portal data
        const targetSpaceId = (portalTarget.data?.space as { id?: string })?.id
          || (portalTarget.id.startsWith('child-space-') ? portalTarget.id.replace('child-space-', '') : null)
          || portals.find(p => p.id === portalTarget.id)?.spaceId;
        if (targetSpaceId) {
          const draggedItem = items.find(i => i.id === draggedNode.id);
          const sourceSpaceId = draggedItem?.spaceId || spaceId;
          // Nœud de son propre espace : remonter à la racine de cet espace (bulk-move refuse le même espace)
          if (sourceSpaceId === targetSpaceId) {
            if (draggedItem?.parentId) onMove?.(draggedNode.id, null, 0);
          } else {
            onMoveToSpaceDirect(draggedNode.id, sourceSpaceId, targetSpaceId);
          }
          dropOffset(draggedNode.id);
          dragDescendants.current = null;
          setDropTargetId(null);
          relayoutRef.current();
          return;
        }
      }

      // Reparentage : le nœud revient d'abord à sa place (dépôt refusé ou confirmation annulée), puis la carte entière se
      // recalcule quand les éléments reviennent du serveur. Son décalage manuel est oublié : il est rangé ailleurs.
      const target = intersecting.find(n => n.type !== 'portal' && n.id !== draggedNode.id);
      if (target && onMove && canEdit !== false) {
        dropOffset(draggedNode.id);
        if (target.id === '__space__') {
          const draggedItem = items.find(i => i.id === draggedNode.id);
          // Élément d'un sous-espace : il part à la racine de l'espace courant (comme un dépôt sur un nœud de sous-espace)
          if (draggedItem?.spaceId && spaceId && draggedItem.spaceId !== spaceId) {
            onMoveToSpaceDirect?.(draggedNode.id, draggedItem.spaceId, spaceId);
          } else if (draggedItem?.parentId) {
            onMove(draggedNode.id, null, 0);
          }
        } else {
          const isDescendant = (parentId: string, childId: string): boolean => {
            const child = items.find(i => i.id === childId);
            if (!child || !child.parentId) return false;
            if (child.parentId === parentId) return true;
            return isDescendant(parentId, child.parentId);
          };
          if (!isDescendant(draggedNode.id, target.id)) {
            const draggedSpace = items.find(i => i.id === draggedNode.id)?.spaceId || spaceId;
            const targetSpace = items.find(i => i.id === target.id)?.spaceId || spaceId;
            if (draggedSpace !== targetSpace) onMoveUnderItem?.(draggedNode.id, target.id);
            else onMove(draggedNode.id, target.id, 0);
          }
        }
      } else if (moved) {
        // Lâché hors d'une cible : il garde ce déplacement avec sa branche, jusqu'à « Remettre en place »
        addOffset(draggedNode.id, moved);
      }
      dragDescendants.current = null;
      setDropTargetId(null);
      relayoutRef.current();
    },
    [getIntersectingNodes, getNodes, onMove, onMoveToSpaceDirect, onMoveUnderItem, items, spaceId, portals, canEdit, getSidebarSpaceAtPoint, setSidebarDropTargetId, addOffset, dropOffset]
  );

  // Get all node IDs that have children
  const getParentIds = useCallback((items: TreeItem[]): Set<string> => {
    const parentIds = new Set<string>();
    function traverse(items: TreeItem[]) {
      items.forEach(item => {
        if (item.children.length > 0) { parentIds.add(item.id); traverse(item.children); }
      });
    }
    traverse(items);
    return parentIds;
  }, []);

  const expandAll = useCallback(() => {
    setCollapsedIds(new Set());
    setTimeout(() => fitView({ padding: 0.1 }), ANIM_MS + 100);
  }, [fitView]);

  const collapseAll = useCallback(() => {
    const parentIds = getParentIds(tree);
    setCollapsedIds(parentIds);
    setTimeout(() => fitView({ padding: 0.1 }), ANIM_MS + 100);
  }, [tree, getParentIds, fitView]);

  const hasCollapsedNodes = collapsedIds.size > 0;

  const fitAll = useCallback(() => {
    fitView({ padding: 0.1 });
  }, [fitView]);

  const [exporting, setExporting] = useState(false);

  const captureGraph = useCallback(async (padding = 40) => {
    const nodes = getNodes();
    if (nodes.length === 0) return null;
    const bounds = getNodesBoundsHook(nodes);
    const imageWidth = Math.round(bounds.width + padding * 2);
    const imageHeight = Math.round(bounds.height + padding * 2);
    const viewport = getViewportForBounds(bounds, imageWidth, imageHeight, 0.01, 4, padding / Math.max(imageWidth, imageHeight));
    const flowEl = document.querySelector('.react-flow__viewport') as HTMLElement;
    if (!flowEl) return null;
    return toPng(flowEl, {
      backgroundColor: '#ffffff',
      width: imageWidth,
      height: imageHeight,
      skipFonts: true,
      filter: (node) => {
        // Ignorer les images externes (favicons, etc.) qui bloquent sur CORS
        if (node instanceof HTMLImageElement && node.src && !node.src.startsWith(window.location.origin) && !node.src.startsWith('data:')) {
          return false;
        }
        return true;
      },
      style: {
        width: String(imageWidth),
        height: String(imageHeight),
        transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
        transformOrigin: 'top left',
      },
    }).then(dataUrl => ({ dataUrl, imageWidth, imageHeight }));
  }, [getNodes]);

  const sanitizedName = `${spaceName} - Carte mentale`.replace(/[<>:"/\\|?*]/g, '_').slice(0, 100);

  const exportPNG = useCallback(async () => {
    setExporting(true);
    try {
      const result = await captureGraph();
      if (!result) return;
      const a = document.createElement('a');
      a.href = result.dataUrl;
      a.download = `${sanitizedName}.png`;
      a.click();
    } finally {
      setExporting(false);
    }
  }, [captureGraph, sanitizedName]);

  const exportPDF = useCallback(async () => {
    setExporting(true);
    try {
      const result = await captureGraph();
      if (!result) return;
      const { dataUrl, imageWidth, imageHeight } = result;
      const isLandscape = imageWidth > imageHeight;
      const doc = new jsPDF({
        orientation: isLandscape ? 'landscape' : 'portrait',
        unit: 'px',
        format: [imageWidth, imageHeight],
      });
      doc.addImage(dataUrl, 'PNG', 0, 0, imageWidth, imageHeight);
      doc.save(`${sanitizedName}.pdf`);
    } finally {
      setExporting(false);
    }
  }, [captureGraph, sanitizedName]);

  useImperativeHandle(innerRef, () => ({
    expandAll, collapseAll, hasCollapsedNodes, fitAll,
  }), [expandAll, collapseAll, hasCollapsedNodes, fitAll]);

  return (
    <div className="flex flex-col h-full">
      {/* ViewHeader */}
      <div id="view-header" data-compact="600" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
        <CollapseToggleButton
          isCollapsed={collapsedIds.size > 0}
          onToggle={() => collapsedIds.size > 0 ? expandAll() : collapseAll()}
        />
        {hasOffsets && (
          <HelpHint text={MH.remettre}>
            <button
              type="button"
              onClick={resetOffsets}
              data-tour="mindmap-remettre"
              aria-label="Remettre en place"
              className={ACTION_BUTTON_CLASS.reorganize}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline vh-label">Remettre en place</span>
            </button>
          </HelpHint>
        )}
        <ViewToggle
          checked={showRelations}
          onChange={setShowRelations}
          label="Relations"
          icon={Share2}
          hint={showRelations ? MH.relationsOn : MH.relationsOff}
          data-tour="mindmap-relations"
        />
        <ViewToggle
          checked={showSubspaces && allChildSpaces.length > 0}
          onChange={() => toggleSubspaces()}
          disabled={allChildSpaces.length === 0}
          label="Sous-espaces"
          icon={FolderTree}
          hint={allChildSpaces.length === 0 ? MH.subspacesNone : showSubspaces ? MH.subspacesOn : MH.subspacesOff}
          data-tour="mindmap-subspaces"
        />
        <div className="flex-1" />
        <FitViewButton onClick={fitAll} hint={MH.fit} data-tour="mindmap-fit" />
        <div className="relative">
          <HelpHint text={legendOpen ? MH.legendOn : MH.legendOff}>
            <button
              type="button"
              className="inline-flex items-center gap-1 h-7 px-2 rounded text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setLegendPos({ top: r.bottom + 4, right: window.innerWidth - r.right });
                setLegendOpen(v => !v);
              }}
              data-tour="mindmap-legend"
              aria-label="Légende"
              aria-expanded={legendOpen}
            >
              <ChevronRight className={`w-3.5 h-3.5 transition-transform ${legendOpen ? 'rotate-90' : ''}`} />
              <span className="hidden sm:inline vh-label">Légende</span>
            </button>
          </HelpHint>
          {legendOpen && legendPos && createPortal(
            <div className="fixed bg-card border rounded-lg shadow-lg p-3 text-xs min-w-[200px] z-50" style={{ top: legendPos.top, right: legendPos.right }}>
              <div className="space-y-1.5 mb-3 text-muted-foreground">
                <div className="flex items-center gap-2">
                  <Link2 className="w-3 h-3 text-purple-500 flex-shrink-0" />
                  <span>Glissez pour créer une relation</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-4 h-0.5 flex-shrink-0" style={{ backgroundImage: 'repeating-linear-gradient(90deg, #8b5cf6 0, #8b5cf6 3px, transparent 3px, transparent 6px)' }} />
                  <span>Cliquez pour supprimer</span>
                </div>
                <div className="flex items-center gap-2">
                  <ExternalLink className="w-3 h-3 text-indigo-500 flex-shrink-0" />
                  <span>Portail : autre espace</span>
                </div>
              </div>
              <div className="font-semibold text-foreground mb-1.5 pt-2 border-t">Relations</div>
              <div className="flex flex-wrap gap-1">
                {RELATION_TYPES.map((type) => (
                  <div
                    key={type.id}
                    className="group relative p-1.5 rounded-md hover:bg-accent cursor-help transition-colors"
                    title={`${type.label} — ${type.description}`}
                  >
                    <type.Icon className={`w-4 h-4 ${type.color}`} />
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1.5 bg-gray-900 text-white text-xs rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 shadow-lg">
                      <div className="font-medium">{type.label}</div>
                      <div className="text-gray-300 text-[10px]">{type.description}</div>
                      <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900" />
                    </div>
                  </div>
                ))}
              </div>
            </div>,
            document.body
          )}
        </div>
        <ViewHelpButton viewMode="mindmap" onStartTour={onStartTour} pulse={pulseHelp} />
        <ExportDropdownButton
          disabled={exporting}
          groups={[
            { options: [
              { label: 'CSV (.csv)', fieldsExport: { format: 'CSV', run: f => exportCSV(items, buildExportFilename(spaceName, 'mindmap'), f) } },
              { label: 'Excel (.xlsx)', fieldsExport: { format: 'Excel', run: f => exportExcel(items, buildExportFilename(spaceName, 'mindmap'), f) } },
              { label: 'PDF — données (.pdf)', fieldsExport: { format: 'PDF', run: f => exportDataPDF(items, buildExportFilename(spaceName, 'mindmap'), spaceName ?? '', f) } },
            ]},
            { options: [
              { label: 'PNG — schéma complet (.png)', onClick: exportPNG },
              { label: 'PDF — schéma complet (.pdf)', onClick: exportPDF },
            ]},
          ]}
        />
      </div>
      <div ref={canvasRef} className="flex-1 min-h-0" data-help-zone="mindmap:canevas">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick}
        onNodeDoubleClick={onNodeDoubleClick}
        onEdgeClick={canEdit !== false ? onEdgeClick : undefined}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onConnect={canEdit !== false ? onConnect : undefined}
        nodesDraggable={canEdit !== false}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onInit={() => {
          setTimeout(() => {
            setEdges(currentEdges => {
              const posMap = new Map(getNodes().map(n => [n.id, n.position]));
              return recalculateEdgeHandles(currentEdges, posMap);
            });
            initialFit();
          }, 50);
        }}
        fitView
        fitViewOptions={{ padding: 0.1 }}
        minZoom={MINDMAP_MIN_ZOOM}
        maxZoom={MINDMAP_MAX_ZOOM}
        connectOnClick={false}
        onMoveEnd={(event) => { if (event) userHasInteracted.current = true; }}
        defaultEdgeOptions={{
          type: 'default',
          style: { stroke: '#94a3b8', strokeWidth: 2 },
        }}
      >
        <Background color="#e2e8f0" gap={20} className="dark:hidden" />
        <Background color="#334155" gap={20} className="hidden dark:block" />
        <Controls className="hidden sm:flex" position="bottom-right" />
        <MiniMap
          className="hidden md:block"
          nodeColor={(node) => node.data?.hexColor as string || '#f3f4f6'}
          maskColor="rgba(0, 0, 0, 0.1)"
        />
        {focusedProjectId && (
          <Panel position="top-right" className="flex gap-1 sm:gap-2">
            <button
              onClick={exitProjectFocus}
              className="flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-2 bg-primary text-primary-foreground border rounded-lg shadow-sm hover:bg-primary/90 transition-colors"
              title="Revenir à la vue complète"
            >
              <Maximize2 className="w-4 h-4" />
              <span className="text-sm hidden sm:inline">Vue complète</span>
            </button>
          </Panel>
        )}
      </ReactFlow>
      </div>

      {/* Relation type selection dialog */}
      {pendingConnection && (
        <RelationCreateDialog
          source={{ title: pendingSourceItem?.title ?? '', status: pendingSourceItem?.status }}
          target={{ title: pendingTargetItem?.title ?? '', status: pendingTargetItem?.status }}
          statusOptions={statuses}
          onSelect={handleRelationTypeSelect}
          onCancel={() => setPendingConnection(null)}
        />
      )}

      {/* Edit relation dialog */}
      {editingEdge && (
        <RelationEditDialog
          source={{ title: editingEdge.sourceName, status: items.find(i => i.id === editingEdge.fromItemId)?.status }}
          target={{ title: editingEdge.targetName, status: items.find(i => i.id === editingEdge.toItemId)?.status }}
          statusOptions={statuses}
          type={editingEdge.type}
          label={editingEdge.label}
          onSave={onUpdateRelation ? (type, label) => {
            onUpdateRelation(editingEdge.fromItemId, editingEdge.relationId, { type, label: label || null });
            setEditingEdge(null);
          } : undefined}
          onDelete={onDeleteRelation ? () => {
            onDeleteRelation(editingEdge.fromItemId, editingEdge.relationId);
            setEditingEdge(null);
          } : undefined}
          onCancel={() => setEditingEdge(null)}
        />
      )}

      {/* Portal selection dialog */}
      {showPortalDialog && pendingPortalParentId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div ref={portalDialogRef} className="outline-none bg-white rounded-lg shadow-xl p-4 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
              <ExternalLink className="w-5 h-5 text-indigo-600" />
              Ajouter un portail
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              Depuis <span className="font-medium">{items.find(i => i.id === pendingPortalParentId)?.title}</span>, ouvrir :
            </p>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {availableSpaces.map((space) => (
                <button
                  key={space.id}
                  onClick={() => addPortal(space.id)}
                  className="w-full flex items-center gap-3 px-3 py-2 border rounded-lg hover:bg-indigo-50 hover:border-indigo-300 transition-colors text-left"
                >
                  <FolderOpen className="w-4 h-4 text-indigo-500" />
                  <div className="flex-1 min-w-0">
                    <span className="text-sm font-medium block truncate">{space.name}</span>
                    <span className="text-xs text-muted-foreground">{space.role}</span>
                  </div>
                </button>
              ))}
              {availableSpaces.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">
                  Aucun autre espace disponible dans cette communauté
                </p>
              )}
            </div>
            <button
              onClick={() => { setShowPortalDialog(false); setPendingPortalParentId(null); }}
              className="mt-4 w-full px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
            >
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export const MindMapView = forwardRef<MindMapViewHandle, MindMapViewProps>(function MindMapView({
  items, spaceName = 'Espace', spaceId, communitySpaces, highlightType, highlightStatus, searchMatchIds,
  onEdit, onDelete, onUpdateStatus, onAddChild, onMove, onMoveToSpace, onMoveToSpaceDirect, onMoveUnderItem, onDuplicateToSpace, onConvertToSpace,
  onSelfAssign, onMerge, onAbsorbChildren, onSplitDescription, onOpen, onOpenInNewTab, onReorder, onCreateRelation, onDeleteRelation, onUpdateRelation, referentiels, canEdit, canEditItem,
  onStartTour, pulseHelp,
}, ref) {
  return (
    <div className="h-full w-full flex flex-col">
      <ReactFlowProvider>
        <MindMapViewInner
          items={items} spaceName={spaceName} spaceId={spaceId} communitySpaces={communitySpaces}
          highlightType={highlightType} highlightStatus={highlightStatus} searchMatchIds={searchMatchIds}
          onEdit={onEdit} onDelete={onDelete} onUpdateStatus={onUpdateStatus} onAddChild={onAddChild}
          onMove={onMove} onMoveToSpace={onMoveToSpace} onMoveToSpaceDirect={onMoveToSpaceDirect} onMoveUnderItem={onMoveUnderItem} onDuplicateToSpace={onDuplicateToSpace}
          onConvertToSpace={onConvertToSpace} onSelfAssign={onSelfAssign} onMerge={onMerge} onAbsorbChildren={onAbsorbChildren} onSplitDescription={onSplitDescription} onOpen={onOpen}
 onOpenInNewTab={onOpenInNewTab} onReorder={onReorder} onCreateRelation={onCreateRelation}
          onDeleteRelation={onDeleteRelation} onUpdateRelation={onUpdateRelation}
          referentiels={referentiels} canEdit={canEdit} canEditItem={canEditItem}
          onStartTour={onStartTour} pulseHelp={pulseHelp}
          innerRef={ref}
        />
      </ReactFlowProvider>
    </div>
  );
});
