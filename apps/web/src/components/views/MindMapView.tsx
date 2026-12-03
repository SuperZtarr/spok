/**
 * Vue Carte mentale (React Flow + d3 radial tree).
 * Invariants critiques : savedPositions.current persiste les positions manuelles entre
 * recalculs ; reorganizeRef.current capture le closure courant (pattern obligatoire).
 * Barre de vue : data-compact="600" (index.css) — icônes seules puis défilement si la place manque ; la légende
 * s'ouvre en portail pour ne pas être coupée par ce défilement.
 * Positions figées (demande Thomas 2026-11-04) : toute position calculée est enregistrée (freezePositions, localStorage,
 * donc par navigateur) ; replier, déplier ou rouvrir la carte ne fait plus pivoter les branches. Seul « Réorganiser »
 * recalcule toute la carte. Un nœud jamais positionné suit son parent figé (anchorToSaved).
 * Layout incrémental (spec 2026-07-15) : le layout complet ne s'exécute qu'au premier
 * rendu, sur changement de deps (repli/portails/focus/espaces enfants — ces derniers arrivent souvent après le
 * premier rendu) et au bouton « Réorganiser » ;
 * tout changement structurel (ajout/suppression/reparentage) est traité par diff (mindmap-incremental.ts) : un ajout pose
 * le seul nouvel élément sur une place libre, une suppression ne déplace rien (2026-11-04). Déplacement (2026-10-29) :
 * changer d'espace compte comme un changement de branche ; la branche cible est ré-éventaillée ; à la racine ou en cas
 * d'échec, l'élément est posé sur une place libre (placeMovedRef, freeSpotAround) — il ne reste jamais à l'endroit du lâcher.
 * Espaces affichés (2026-11-11) : tous les sous-espaces descendants de l'espace courant, à toute profondeur (childSpaces),
 * chacun relié au nœud de son parent. Bouton « Sous-espaces » (2026-12-03, cmx7c9fnw006b6tl9wi8oe0nz) : les masque avec
 * leurs éléments (childSpaces vide, hiddenSubspaceIds filtre portalItemsBySpace) ; choix par espace en localStorage
 * (mindmap-subspaces-<id>, « 0 » = masqués), affichés par défaut ; bouton grisé sans sous-espace. Les portails manuels restent.
 * Dépôt sous un élément d'un autre espace (2026-11-15) : onMoveUnderItem (branche déplacée dans l'espace de la cible puis
 * rattachée, confirmation si des relations sont coupées) ; onMove ne sert qu'au reparentage dans un même espace.
 * Dépôt sur le nœud de son propre sous-espace = retour à la racine de ce sous-espace (onMove parent null).
 * Dépôt d'un élément de sous-espace sur le nœud central = déplacement à la racine de l'espace courant (onMoveToSpaceDirect).
 * Fix réorganisation : sauvegarde aussi la position du nœud parent avant réorganisation
 * pour éviter qu'un collapse enfant ne décale le parent.
 * Toggle relations : lastRelationEdgesRef met en cache les edges de relation pour
 * les ajouter/retirer sans déclencher de recalcul de layout.
 * Callbacks des nœuds (onDelete, onMerge…) : rafraîchis dans les data des nœuds existants à chaque
 * changement de layoutCallbacks (withCurrentCallbacks) — sinon handlers périmés (2026-09-28).
 * Cadrage d'ouverture (initialFit, 2026-10-10) : carte entière ; sur mobile, si le zoom tombe
 * sous 0,6, centrage sur le nœud espace à 0,6 pour garder les étiquettes lisibles. Recadré quand des nœuds arrivent juste
 * après l'ouverture (OPENING_FIT_MS), tant que l'utilisateur n'a ni déplacé ni zoomé (onMoveEnd avec événement seulement :
 * sans événement, c'est notre propre cadrage).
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
  countDescendants,
  findTreeNode,
  RADIAL_STEP,
  getStatusColor,
  tailwindBgToHex,
  getContrastTextColor,
} from './mindmap-utils';
import { nodeTypes } from './mindmap-nodes';
import { SPACE_NODE_ID, anchorToSaved, branchArc, calculateLayout, radialLayout, buildPortalNodesAndEdges, buildMindmapNode, buildTreeEdge, buildRelationEdge, withCurrentCallbacks, type MindMapCallbacks, type MindMapLayoutOptions } from './mindmap-layout';

const OPENING_FIT_MS = 5000; // durée après l'ouverture pendant laquelle l'arrivée de nœuds recadre la carte
import { diffItems, diffRelations, initialPositionForNew, freeSpotAround } from './mindmap-incremental';
import { RelationEdge } from './RelationEdge';
import { HelpHint } from '../../help/HelpHint';
import { help as mindmapHelp } from './help/mindmap.help';

/** Infobulles de l'en-tête — textes dans la fiche d'aide (mindmap.help.ts, hints). */
const MH = mindmapHelp.hints!;

const edgeTypes = { relation: RelationEdge };

export interface MindMapViewHandle {
  expandAll: () => void;
  collapseAll: () => void;
  resetLayout: () => void;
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
  onReorder,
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
  const positionsStorageKey = spaceId ? `mindmap-positions-v3-${spaceId}` : null;
  const pinnedStorageKey = spaceId ? `mindmap-pinned-${spaceId}` : null;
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

  // Saved node positions
  const savedPositions = useRef<Record<string, { x: number; y: number }>>({});

  // Pinned node IDs (protected from reorganization)
  const pinnedIds = useRef<Set<string>>(new Set());

  // Show/hide relation edges (cross-item arrows) without recalculating layout
  const [showRelations, setShowRelations] = useState(true);
  const lastRelationEdgesRef = useRef<Edge[]>([]);

  // Load saved positions from localStorage (clear if no data for this space)
  useEffect(() => {
    if (!positionsStorageKey) return;
    try {
      const stored = localStorage.getItem(positionsStorageKey);
      savedPositions.current = stored ? JSON.parse(stored) : {};
    } catch { savedPositions.current = {}; }
  }, [positionsStorageKey]);

  // Load pinned IDs from localStorage
  useEffect(() => {
    if (!pinnedStorageKey) return;
    try {
      const stored = localStorage.getItem(pinnedStorageKey);
      if (stored) {
        pinnedIds.current = new Set(JSON.parse(stored));
      }
    } catch { /* ignore */ }
  }, [pinnedStorageKey]);

  const savePositions = useCallback(() => {
    if (!positionsStorageKey) return;
    localStorage.setItem(positionsStorageKey, JSON.stringify(savedPositions.current));
  }, [positionsStorageKey]);

  // Fige les positions qui viennent d'être calculées, sauf en vue focalisée (disposition d'une seule branche).
  // Éléments et nœuds de sous-espace seulement : un portail manuel suit son parent, le nœud espace reste au centre.
  const freezePositions = useCallback((placed: Node[]) => {
    if (focusedProjectId) return;
    let changed = false;
    for (const n of placed) {
      if ((n.type !== 'mindmap' && !n.id.startsWith('child-space-')) || savedPositions.current[n.id]) continue;
      savedPositions.current[n.id] = n.position;
      changed = true;
    }
    if (changed) savePositions();
  }, [focusedProjectId, savePositions]);

  const savePinned = useCallback(() => {
    if (!pinnedStorageKey) return;
    localStorage.setItem(pinnedStorageKey, JSON.stringify([...pinnedIds.current]));
  }, [pinnedStorageKey]);

  // Portals state
  const [portals, setPortals] = useState<PortalState[]>([]);
  const [portalsLoaded, setPortalsLoaded] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  /* Légende en portail (position fixe sous le bouton) : la barre de vue défile quand la place manque et couperait
     un panneau positionné dans la barre. */
  const [legendPos, setLegendPos] = useState<{ top: number; right: number } | null>(null);

  const togglePin = useCallback((id: string) => {
    if (pinnedIds.current.has(id)) {
      pinnedIds.current.delete(id);
    } else {
      pinnedIds.current.add(id);
    }
    savePinned();
    setNodesRef.current(nds => nds.map(n => {
      if (n.type !== 'mindmap') return n;
      const isPinned = pinnedIds.current.has(n.id);
      if (n.data?.isPinned === isPinned) return n;
      return { ...n, data: { ...n.data, isPinned } };
    }));
  }, [savePinned]);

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

  const setNodesRef = useRef<React.Dispatch<React.SetStateAction<Node[]>>>(() => {});
  const setEdgesRef = useRef<React.Dispatch<React.SetStateAction<Edge[]>>>(() => {});
  const reorganizeRef = useRef<(id: string) => boolean>(() => false);
  const dragDescendants = useRef<{ ids: string[]; offsets: Map<string, { dx: number; dy: number }>; startPos: { x: number; y: number } } | null>(null);
  const handleReorganizeChildren = useCallback((id: string) => reorganizeRef.current(id), []);

  const applyPositions = useCallback((nodes: Node[]): Node[] => {
    const sp = savedPositions.current;
    if (!sp || Object.keys(sp).length === 0) return nodes;
    return nodes.map(n => {
      const saved = sp[n.id];
      return saved ? { ...n, position: saved } : n;
    });
  }, []);

  // Callback pour sauvegarder la position après un drag HTML5 depuis le grip
  // Utilise des refs stables pour éviter la dépendance à setNodes/setEdges (déclarés plus bas)
  const handleSavePosition = useCallback((id: string, pos: { x: number; y: number }) => {
    savedPositions.current[id] = pos;
    savePositions();
    setNodesRef.current(currentNodes => {
      const absPositions = getAbsolutePositions(currentNodes);
      setEdgesRef.current(currentEdges => recalculateEdgeHandles(currentEdges, absPositions));
      return currentNodes;
    });
  }, [savePositions]);

  // Build callbacks and options objects for layout functions
  const layoutCallbacks: MindMapCallbacks = useMemo(() => ({
    onEdit, onDelete, onUpdateStatus, onAddChild,
    onAddPortal: handleAddPortal,
    onToggleCollapse: toggleCollapse,
    onReorganizeChildren: handleReorganizeChildren,
    onMoveToSpace, onDuplicateToSpace, onConvertToSpace, onSelfAssign, onMerge, onAbsorbChildren, onSplitDescription, onOpen, onOpenInNewTab,
    onTogglePin: togglePin,
    onSavePosition: handleSavePosition,
  }), [onEdit, onDelete, onUpdateStatus, onAddChild, handleAddPortal, toggleCollapse, handleReorganizeChildren, onMoveToSpace, onDuplicateToSpace, onConvertToSpace, onSelfAssign, onMerge, onAbsorbChildren, onSplitDescription, onOpen, onOpenInNewTab, togglePin, handleSavePosition]);

  const layoutOptions: MindMapLayoutOptions = useMemo(() => ({
    hasPortalSupport, statusOptions,
    highlightType,
    highlightStatus,
    searchMatchIds, canEdit, canEditItem,
    pinnedIdsSet: pinnedIds.current,
    currentSpaceId: spaceId,
    portalSpaceNames,
  }), [hasPortalSupport, statusOptions, highlightType, highlightStatus, searchMatchIds, canEdit, canEditItem, spaceId, portalSpaceNames]);

  const { initialNodes, initialEdges } = useMemo(() => {
    const { nodes, edges, relationEdges } = calculateLayout(tree, items, statuses, collapsedIds, displayName, items.length, layoutCallbacks, layoutOptions);
    const positionedNodes = applyPositions(nodes);
    const posMap = new Map(positionedNodes.map(n => [n.id, n.position]));
    const allEdges = recalculateEdgeHandles([...edges, ...relationEdges], posMap);
    return { initialNodes: positionedNodes, initialEdges: allEdges };
  }, [tree, items, statuses, collapsedIds, displayName, items.length, layoutCallbacks, layoutOptions, applyPositions]);

  const [nodes, setNodes, onNodesChangeBase] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  setNodesRef.current = setNodes;
  setEdgesRef.current = setEdges;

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

  // Reorganize children implementation
  reorganizeRef.current = (parentId: string) => {
    const currentNodes = getNodes();
    const absPositions = getAbsolutePositions(currentNodes);

    let visibleChildren: TreeItem[] = [];
    let parentPos: { x: number; y: number };
    let baseAngle: number;

    // Case 1: Portal node
    if (parentId.startsWith('child-space-')) {
      const portalSpaceId = parentId.replace('child-space-', '');
      const portalItems = portalItemsBySpace.get(portalSpaceId);
      if (!portalItems || portalItems.length === 0) return false;
      const portalTree = buildTree(portalItems);
      if (portalTree.length === 0) return false;
      visibleChildren = portalTree;
      const parentPosRaw = absPositions.get(parentId);
      if (!parentPosRaw) return false;
      parentPos = { x: parentPosRaw.x, y: parentPosRaw.y };
      savedPositions.current[parentId] = parentPos;
      const spacePos = absPositions.get('__space__') || { x: 0, y: 0 };
      baseAngle = Math.atan2(parentPos.y - spacePos.y, parentPos.x - spacePos.x);
    } else {
      // Case 2/3: Tree node (current space or portal)
      let treeNode = findTreeNode(fullTree, parentId);
      if (!treeNode) {
        for (const [, pItems] of portalItemsBySpace.entries()) {
          const portalTree = buildTree(pItems);
          treeNode = findTreeNode(portalTree, parentId);
          if (treeNode) break;
        }
      }
      if (!treeNode || treeNode.children.length === 0) return false;
      visibleChildren = collapsedIds.has(parentId) ? [] : treeNode.children;
      if (visibleChildren.length === 0) return false;
      const parentPosRaw = absPositions.get(parentId);
      if (!parentPosRaw) return false;
      parentPos = { x: parentPosRaw.x, y: parentPosRaw.y };
      savedPositions.current[parentId] = parentPos;
      const parentItem = items.find(i => i.id === parentId);
      const grandParentId = parentItem?.parentId || '__space__';
      const portalNodeId = parentItem?.spaceId && parentItem.spaceId !== spaceId
        ? `child-space-${parentItem.spaceId}` : null;
      const anchorId = grandParentId !== '__space__' ? grandParentId
        : portalNodeId && absPositions.has(portalNodeId) ? portalNodeId : '__space__';
      const grandParentPos = absPositions.get(anchorId) || { x: 0, y: 0 };
      baseAngle = Math.atan2(parentPos.y - grandParentPos.y, parentPos.x - grandParentPos.x);
    }

    const modifiedIds = new Set<string>();

    const isPinned = (k: TreeItem) => pinnedIds.current.has(k.id);
    const visibleKids = (k: TreeItem) => (collapsedIds.has(k.id) ? [] : k.children);

    // Même étalement que le calcul complet (radialLayout) ; un nœud épinglé garde sa place et sa branche se dispose autour de lui
    function placeBranch(kids: TreeItem[], center: { x: number; y: number }, dirAngle: number) {
      const unpinned = kids.filter(k => !isPinned(k));
      radialLayout(unpinned, k => visibleKids(k).filter(c => !isPinned(c)), center, dirAngle, branchArc(unpinned.length))
        .forEach((pos, id) => { savedPositions.current[id] = pos; modifiedIds.add(id); });
      const placePinned = (list: TreeItem[], listCenter: { x: number; y: number }) => {
        for (const kid of list) {
          if (isPinned(kid)) {
            const pinnedPos = absPositions.get(kid.id);
            if (!pinnedPos) continue;
            savedPositions.current[kid.id] = pinnedPos;
            modifiedIds.add(kid.id);
            placeBranch(visibleKids(kid), pinnedPos, Math.atan2(pinnedPos.y - listCenter.y, pinnedPos.x - listCenter.x));
          } else {
            placePinned(visibleKids(kid), savedPositions.current[kid.id]);
          }
        }
      };
      placePinned(kids, center);
    }

    placeBranch(visibleChildren, parentPos, baseAngle);
    savePositions();

    setNodes(currentNodes => {
      const updated = currentNodes.map(n => {
        if (!modifiedIds.has(n.id)) return n;
        const saved = savedPositions.current[n.id];
        if (!saved) return n;
        if (n.parentId) {
          const parentNode = currentNodes.find(p => p.id === n.parentId);
          if (parentNode) {
            const parentAbs = absPositions.get(n.parentId) || parentNode.position;
            return { ...n, position: { x: saved.x - parentAbs.x, y: saved.y - parentAbs.y } };
          }
        }
        return { ...n, position: saved };
      });
      const newAbsPositions = getAbsolutePositions(updated);
      setEdges(currentEdges => recalculateEdgeHandles(currentEdges, newAbsPositions));
      return updated;
    });
    return true;
  };

  // Élément déplacé (reparentage) que le ré-éventail de sa nouvelle branche n'a pas repositionné — racine de l'espace,
  // branche introuvable ou position inconnue : posé sur une place libre autour de son nouveau parent (freeSpotAround,
  // côté du grand-parent évité), puis ses propres enfants ré-éventaillés autour de lui. Il ne reste jamais à l'endroit
  // du lâcher (demande Thomas 2026-10-29). Pattern closure courant (lit getNodes()), comme reorganizeRef.
  const placeMovedRef = useRef<(movedId: string, parentNodeId: string) => void>(() => {});
  placeMovedRef.current = (movedId: string, parentNodeId: string) => {
    const absPositions = getAbsolutePositions(getNodes());
    if (!absPositions.has(movedId)) return; // masqué (branche repliée) : rien à placer
    // Position enregistrée d'abord : plusieurs éléments placés d'affilée (ajout groupé) ne prennent pas la même place
    const posOf = (id: string) => savedPositions.current[id] ?? absPositions.get(id);
    const center = posOf(parentNodeId);
    if (!center) return;
    const siblingIds = parentNodeId === '__space__'
      ? fullTree.map(t => t.id)
      : (findTreeNode(fullTree, parentNodeId)?.children.map(c => c.id) ?? []);
    const neighbours = siblingIds
      .filter(id => id !== movedId)
      .map(posOf)
      .filter((p): p is { x: number; y: number } => !!p);
    if (parentNodeId !== '__space__') {
      const grandParentId = items.find(i => i.id === parentNodeId)?.parentId || '__space__';
      const gp = posOf(grandParentId);
      if (gp) neighbours.push(gp);
    }
    const pos = freeSpotAround(center, neighbours, parentNodeId === '__space__' ? RADIAL_STEP : RADIAL_STEP * 0.8);
    savedPositions.current[movedId] = pos;
    savePositions();
    setNodes(currentNodes => {
      const updated = currentNodes.map(n => {
        if (n.id !== movedId) return n;
        const parentAbs = n.parentId ? absPositions.get(n.parentId) : undefined;
        return { ...n, position: parentAbs ? { x: pos.x - parentAbs.x, y: pos.y - parentAbs.y } : pos };
      });
      const newAbsPositions = getAbsolutePositions(updated);
      setEdges(currentEdges => recalculateEdgeHandles(currentEdges, newAbsPositions));
      return updated;
    });
    setTimeout(() => reorganizeRef.current(movedId), 0);
  };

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

  // Signature structurelle : id + parentId + spaceId (les relations ont leur propre signature, le nombre d'enfants
  // est couvert par les ids des enfants eux-mêmes). spaceId depuis 2026-10-29 : déposer un élément sur un sous-espace
  // ne change que son espace — sans lui, aucun changement n'était vu et rien ne bougeait avant rechargement.
  const structureSignature = useMemo(
    () => items.map(i => `${i.id}:${i.parentId || ''}:${i.spaceId || ''}`).sort().join('|'),
    [items]
  );

  // Relations à part : leur changement ne touche que les arêtes, jamais le layout.
  const relationsSignature = useMemo(
    () => items
      .flatMap(i => (i.relationsFrom || []).map(r => `${r.id}:${r.type}:${r.label || ''}`))
      .sort().join('|'),
    [items]
  );

  // Deps nécessitant un recalcul complet : repli/dépli, focus, portails.
  // items.length en est RETIRÉ : ajout/suppression passe par le chemin incrémental.
  // Espaces enfants inclus : la liste des espaces de la communauté arrive souvent APRÈS le premier rendu (elle attend
  // l'espace courant) — sans eux ici, les nœuds d'espaces enfants n'apparaissaient qu'après rechargement (2026-10-28).
  const childSpacesSignature = childSpaces.map(s => `${s.id}:${s.name}`).join(',');
  const depsSignature = `${[...collapsedIds].sort().join(',')}|${displayName}|${portals.map(p => p.id).join(',')}|${childSpacesSignature}`;

  // Mise à jour des nœuds. Quatre chemins (spec 2026-07-15-mindmap-incremental-layout) :
  //  1. premier rendu OU deps (repli, focus, portails) → layout complet, positions enregistrées prioritaires, puis figées
  //  2. changement structurel (ajout/suppression/reparentage) → INCRÉMENTAL : seul l'élément ajouté se place, seule
  //     la branche cible d'un déplacement se ré-éventaille — la carte ne bouge jamais globalement
  //  3. changement de relations seules → arêtes seules
  //  4. contenu seul → patch data en place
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

    // --- Chemin 1 : layout complet (premier rendu, repli/dépli, portails, focus) ---
    if (isFirstRender || isDepsChange) {
      const { nodes: newNodes, edges: newEdges, relationEdges, rootArcEnd, arcStart } = calculateLayout(tree, items, statuses, collapsedIds, displayName, items.length, layoutCallbacks, layoutOptions);
      const positionedNodes = anchorToSaved(newNodes, newEdges, savedPositions.current);

      const { portalNodes: computedPortalNodes, portalEdges, portalRelationEdges } = buildPortalNodesAndEdges({
        positionedNodes, portals, portalItemsBySpace, childSpaces, communitySpaces,
        portalSpaceNames, statuses, collapsedIds, items, callbacks: layoutCallbacks,
        options: layoutOptions, removePortal, savedPositions: savedPositions.current, rootArcEnd, arcStart,
      }, relationEdges);
      const portalNodes = anchorToSaved(computedPortalNodes, portalEdges, savedPositions.current);

      const allNodes = [...positionedNodes, ...portalNodes];
      freezePositions(allNodes);
      const edgePosMap = new Map(allNodes.map(n => [n.id, n.position]));
      const currentRelationEdges = [...relationEdges, ...portalRelationEdges];
      lastRelationEdgesRef.current = recalculateEdgeHandles(currentRelationEdges, edgePosMap);
      const allEdges = recalculateEdgeHandles([...newEdges, ...(showRelations ? currentRelationEdges : []), ...portalEdges], edgePosMap);
      setNodes(allNodes);
      setEdges(allEdges);
      if (isOpeningFit()) setTimeout(initialFit, 50);
      return;
    }

    const itemMap = new Map(items.map(i => [i.id, i]));

    // --- Chemin 4 : contenu seul (patch en place, positions conservées) ---
    if (!isStructuralChange && !isRelationChange) {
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

    // --- Chemins 2 et 3 : incrémental ---
    const relDiff = diffRelations(prevItems, items);

    // Résolution d'un TreeItem dans l'arbre de l'espace courant OU dans les arbres de portail
    // (les badges hasChildren/childCount des items de portail doivent rester corrects).
    const portalTrees = new Map<string, TreeItem[]>();
    for (const [psId, pItems] of portalItemsBySpace.entries()) portalTrees.set(psId, buildTree(pItems));
    const findAnyTreeNode = (id: string): TreeItem | null => {
      const item = itemMap.get(id);
      if (item && item.spaceId && item.spaceId !== spaceId) {
        const t = portalTrees.get(item.spaceId);
        return t ? findTreeNode(t, id) : null;
      }
      return findTreeNode(fullTree, id);
    };

    if (isStructuralChange) {
      const diff = diffItems(prevItems, items, spaceId);
      const deletedSet = new Set(diff.deletedIds);

      // Purge des positions sauvegardées des items supprimés
      let positionsDirty = false;
      for (const id of diff.deletedIds) {
        if (savedPositions.current[id]) { delete savedPositions.current[id]; positionsDirty = true; }
      }
      if (positionsDirty) savePositions();

      setNodes(currentNodes => {
        const absPositions = getAbsolutePositions(currentNodes);
        const existingIds = new Set(currentNodes.map(n => n.id));

        // 1. Retirer les nœuds supprimés
        let nextNodes = currentNodes.filter(n => !deletedSet.has(n.id));

        // 2. Créer les nœuds ajoutés (si visibles : parent présent et non replié)
        const rootCount = fullTree.length;
        const addedNodes: Node[] = [];
        for (const id of diff.addedIds) {
          if (existingIds.has(id)) continue;
          const item = itemMap.get(id);
          if (!item) continue;
          if (item.parentId && collapsedIds.has(item.parentId)) continue; // caché sous un repli
          const treeNode = findAnyTreeNode(id);
          if (!treeNode) continue;
          const parentNodeId = item.parentId
            || (item.spaceId && item.spaceId !== spaceId ? `child-space-${item.spaceId}` : '__space__');
          if (parentNodeId !== '__space__' && !absPositions.has(parentNodeId)) continue; // parent hors canevas
          const siblingIndex = fullTree.findIndex(r => r.id === id);
          const pos = initialPositionForNew(parentNodeId, absPositions.get(parentNodeId), Math.max(siblingIndex, 0), Math.max(rootCount, 1));
          addedNodes.push(buildMindmapNode(treeNode, pos, statuses, collapsedIds, layoutCallbacks, layoutOptions, parentNodeId === '__space__'));
        }
        nextNodes = [...nextNodes, ...addedNodes];

        // 3. Rafraîchir les data de tous les nœuds (item à jour, badges enfants…)
        nextNodes = nextNodes.map(n => {
          if (n.type === 'space') {
            return n.data?.itemCount === items.length ? n : { ...n, data: { ...n.data, itemCount: items.length } };
          }
          if (n.type !== 'mindmap') return n;
          const item = itemMap.get(n.id);
          if (!item) return n;
          const treeNode = findAnyTreeNode(n.id);
          const statusColor = getStatusColor(item.status, statuses);
          const hexColor = tailwindBgToHex(statusColor);
          return {
            ...n,
            data: {
              ...n.data,
              label: item.title,
              item: treeNode ?? item,
              statusColor,
              hexColor,
              textColor: getContrastTextColor(hexColor),
              hasChildren: treeNode ? treeNode.children.length > 0 : false,
              childCount: treeNode ? countDescendants(treeNode) : 0,
              isCollapsed: collapsedIds.has(item.id),
              isHighlighted: matchesCriteria(layoutOptions.highlightType, layoutOptions.highlightStatus, item.type, item.status),
              isDimmed: (layoutOptions.highlightType ? !matchesType(layoutOptions.highlightType, item.type) : false) || (layoutOptions.highlightStatus ? !matchesStatus(layoutOptions.highlightStatus, item.status) : false) || (layoutOptions.searchMatchIds ? !layoutOptions.searchMatchIds.has(item.id) : false),
              isSearchMatch: !!(layoutOptions.searchMatchIds && layoutOptions.searchMatchIds.has(item.id)),
            },
          };
        });

        // 4. Arêtes : supprimées, reparentées, ajoutées, relations
        const newAbsPositions = getAbsolutePositions(nextNodes);
        setEdges(currentEdges => {
          let nextEdges = currentEdges.filter(e =>
            !deletedSet.has(e.source) && !deletedSet.has(e.target)
            && !relDiff.removedIds.some(rid => e.data?.relationId === rid));

          // Reparentés : l'id d'arête encode le parent → retirer l'ancienne, créer la nouvelle
          for (const r of diff.reparented) {
            nextEdges = nextEdges.filter(e => !(e.target === r.id && !e.data?.relationId));
            const treeNode = findAnyTreeNode(r.id);
            const childPos = newAbsPositions.get(r.id);
            if (!treeNode || !childPos) continue;
            const movedItem = itemMap.get(r.id);
            const parentNodeId = r.newParentId && newAbsPositions.has(r.newParentId) ? r.newParentId
              : movedItem?.spaceId && movedItem.spaceId !== spaceId && newAbsPositions.has(`child-space-${movedItem.spaceId}`)
                ? `child-space-${movedItem.spaceId}` : '__space__';
            const parentPos = newAbsPositions.get(parentNodeId);
            if (parentPos) nextEdges.push(buildTreeEdge(parentNodeId, treeNode, parentPos, childPos));
          }

          // Ajoutés : arête depuis le parent
          for (const n of addedNodes) {
            const treeNode = findAnyTreeNode(n.id);
            if (!treeNode) continue;
            const item = itemMap.get(n.id)!;
            const parentNodeId = item.parentId
              || (item.spaceId && item.spaceId !== spaceId ? `child-space-${item.spaceId}` : '__space__');
            const parentPos = newAbsPositions.get(parentNodeId);
            const childPos = newAbsPositions.get(n.id);
            if (parentPos && childPos) nextEdges.push(buildTreeEdge(parentNodeId, treeNode, parentPos, childPos));
          }

          // Relations ajoutées + mise à jour du cache du toggle Relations
          const relationEdgesToAdd = relDiff.added
            .filter(rel => newAbsPositions.has(rel.fromItemId) && newAbsPositions.has(rel.toItemId))
            .map(rel => buildRelationEdge(rel));
          lastRelationEdgesRef.current = recalculateEdgeHandles(
            [...lastRelationEdgesRef.current.filter(e => !relDiff.removedIds.includes(e.data?.relationId as string)
              && !deletedSet.has(e.source) && !deletedSet.has(e.target)), ...relationEdgesToAdd],
            newAbsPositions,
          );
          if (showRelations) nextEdges = [...nextEdges, ...relationEdgesToAdd];

          return recalculateEdgeHandles(nextEdges, newAbsPositions);
        });
        return nextNodes;
      });

      // 5. Placement différé (après commit du state ; reorganizeRef et placeMovedRef lisent getNodes() — pattern closure
      //    courant obligatoire). Déplacé : ré-éventail de sa branche cible seule (demande Thomas, tâche « réorganiser la
      //    branche cible »), sinon place libre (racine, échec). Ajouté : place libre, ses frères ne bougent pas.
      //    Supprimé : rien ne bouge (décision Thomas 2026-11-04 : plus de resserrement des frères).
      if (diff.addedIds.length > 0 || diff.reparented.length > 0) {
        const parentNodeOf = (id: string) => {
          const it = itemMap.get(id);
          return it?.parentId || (it?.spaceId && it.spaceId !== spaceId ? `child-space-${it.spaceId}` : '__space__');
        };
        setTimeout(() => {
          const refanned = new Set<string>();
          for (const r of diff.reparented) {
            const parentNodeId = parentNodeOf(r.id);
            if (refanned.has(parentNodeId)) continue;
            if (reorganizeRef.current(parentNodeId)) refanned.add(parentNodeId);
            else placeMovedRef.current(r.id, parentNodeId);
          }
          for (const id of diff.addedIds) {
            const parentNodeId = parentNodeOf(id);
            if (!refanned.has(parentNodeId)) placeMovedRef.current(id, parentNodeId);
          }
        }, 0);
      }
      if (isOpeningFit()) setTimeout(initialFit, 50);
      return;
    }

    // --- Chemin 3 : relations seules ---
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
  }, [tree, items, statuses, collapsedIds, displayName, layoutCallbacks, layoutOptions, setNodes, setEdges, portals, communitySpaces, childSpaces, removePortal, freezePositions, portalItemsBySpace, portalSpaceNames, spaceId, fitView, initialFit, structureSignature, relationsSignature, depsSignature, fullTree, showRelations, savePositions]);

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
          dragDescendants.current = null;
          setDropTargetId(null);
          return;
        }
      }

      if (draggedNode.id === '__space__' || draggedNode.type === 'portal') {
        savedPositions.current[draggedNode.id] = draggedNode.position;
        const portalDescIds = dragDescendants.current?.ids;
        dragDescendants.current = null;
        if (portalDescIds && portalDescIds.length > 0) {
          setNodes(currentNodes => {
            const absPositions = getAbsolutePositions(currentNodes);
            for (const id of portalDescIds) {
              const descAbsPos = absPositions.get(id);
              if (descAbsPos) savedPositions.current[id] = descAbsPos;
            }
            savePositions();
            return currentNodes;
          });
        } else {
          savePositions();
        }
        setDropTargetId(null);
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
          dragDescendants.current = null;
          setDropTargetId(null);
          return;
        }
      }

      // Reparentage : plus AUCUN effacement de positions de branches (spec 2026-07-15) —
      // le diff structurel de l'effect déclenche un ré-éventail local de l'ancien et du
      // nouveau parent quand les items reviennent du serveur.
      const target = intersecting.find(n => n.type !== 'portal' && n.id !== draggedNode.id);
      if (target && onMove && canEdit !== false) {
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
      } else {
        setNodes(currentNodes => {
          const absPositions = getAbsolutePositions(currentNodes);
          const absPos = absPositions.get(draggedNode.id);
          if (absPos) savedPositions.current[draggedNode.id] = absPos;
          if (dragDescendants.current) {
            for (const id of dragDescendants.current.ids) {
              const descAbsPos = absPositions.get(id);
              if (descAbsPos) savedPositions.current[id] = descAbsPos;
            }
          }
          savePositions();

          // Angular sibling reorder: persist new order in DB
          // Include portal items in angular calculation but only persist same-space items
          if (onReorder && canEdit !== false) {
            const draggedItem = items.find(i => i.id === draggedNode.id);
            if (draggedItem) {
              const parentId = draggedItem.parentId || null;
              const isPortalItem = draggedItem.spaceId !== spaceId;
              // All visual siblings (including portals) for angular sort
              const allSiblings = items.filter(i => (i.parentId || null) === parentId);
              const sameSpaceSiblings = allSiblings.filter(i => i.spaceId === draggedItem.spaceId);

              if (sameSpaceSiblings.length >= 2) {
                const parentNodeId = parentId
                  || (isPortalItem ? `child-space-${draggedItem.spaceId}` : '__space__');
                const parentPos = absPositions.get(parentNodeId);

                if (parentPos) {
                  // Calculate angles for ALL siblings (portals included)
                  const allAngles = allSiblings.map(sib => {
                    const sibPos = absPositions.get(sib.id);
                    if (!sibPos) return { id: sib.id, angle: 0, spaceId: sib.spaceId };
                    return {
                      id: sib.id,
                      angle: Math.atan2(sibPos.y - parentPos.y, sibPos.x - parentPos.x),
                      spaceId: sib.spaceId,
                    };
                  });

                  allAngles.sort((a, b) => a.angle - b.angle);
                  // Extract only same-space items in their new visual order
                  const newOrder = allAngles
                    .filter(s => s.spaceId === draggedItem.spaceId)
                    .map(s => s.id);

                  const currentOrder = [...sameSpaceSiblings]
                    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
                    .map(s => s.id);

                  const orderChanged = newOrder.some((id, i) => id !== currentOrder[i]);
                  if (orderChanged) {
                    onReorder(draggedItem.spaceId, [{ parentId, itemIds: newOrder }]);
                  }
                }
              }
            }
          }

          return currentNodes;
        });
      }
      dragDescendants.current = null;
      setDropTargetId(null);
    },
    [getIntersectingNodes, onMove, onMoveToSpaceDirect, onMoveUnderItem, items, savePositions, setNodes, spaceId, portals, canEdit, onReorder, getSidebarSpaceAtPoint, setSidebarDropTargetId]
  );

  // Reset layout function
  const resetLayout = useCallback(() => {
    // Save pinned positions before clearing
    const pinnedPositions: Record<string, { x: number; y: number }> = {};
    const currentNodes = getNodes();
    const currentAbsPositions = getAbsolutePositions(currentNodes);
    for (const id of pinnedIds.current) {
      const saved = savedPositions.current[id] || (currentAbsPositions.get(id) ? { x: currentAbsPositions.get(id)!.x, y: currentAbsPositions.get(id)!.y } : null);
      if (saved) pinnedPositions[id] = saved;
    }
    savedPositions.current = {};
    if (positionsStorageKey) localStorage.removeItem(positionsStorageKey);

    const { nodes: newNodes, edges: newEdges, relationEdges, rootArcEnd, arcStart } = calculateLayout(tree, items, statuses, collapsedIds, displayName, items.length, layoutCallbacks, layoutOptions);

    // Restore pinned positions and shift descendants
    const d3PosMap = new Map(newNodes.map(n => [n.id, { x: n.position.x, y: n.position.y }]));

    function getDescendantIds(nodeId: string, treeItems: TreeItem[]): string[] {
      const node = findTreeNode(treeItems, nodeId);
      if (!node) return [];
      function collectIds(item: TreeItem): string[] {
        const ids: string[] = [];
        for (const child of item.children) { ids.push(child.id); ids.push(...collectIds(child)); }
        return ids;
      }
      return collectIds(node);
    }

    const offsetMap = new Map<string, { dx: number; dy: number }>();
    for (const [id, pinnedPos] of Object.entries(pinnedPositions)) {
      const d3Pos = d3PosMap.get(id);
      if (!d3Pos) continue;
      const dx = pinnedPos.x - d3Pos.x;
      const dy = pinnedPos.y - d3Pos.y;
      if (Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1) continue;
      const descIds = getDescendantIds(id, fullTree);
      for (const descId of descIds) {
        if (!pinnedPositions[descId] && !offsetMap.has(descId)) offsetMap.set(descId, { dx, dy });
      }
    }

    Object.assign(savedPositions.current, pinnedPositions);
    const repositionedNodes = newNodes.map(n => {
      const pinned = pinnedPositions[n.id];
      if (pinned) return { ...n, position: pinned };
      const offset = offsetMap.get(n.id);
      if (offset) {
        const shifted = { x: n.position.x + offset.dx, y: n.position.y + offset.dy };
        savedPositions.current[n.id] = shifted;
        return { ...n, position: shifted };
      }
      return n;
    });
    savePositions();

    // Build portal nodes using shared function
    const { portalNodes, portalEdges, portalRelationEdges } = buildPortalNodesAndEdges({
      positionedNodes: repositionedNodes, portals, portalItemsBySpace, childSpaces, communitySpaces,
      portalSpaceNames, statuses, collapsedIds, items, callbacks: layoutCallbacks,
      options: layoutOptions, removePortal, savedPositions: {}, rootArcEnd, arcStart,  // Don't apply saved positions in reset
    }, relationEdges);

    const allNodes = [...repositionedNodes, ...portalNodes];
    freezePositions(allNodes);
    const resetEdgePosMap = new Map(allNodes.map(n => [n.id, n.position]));
    const currentRelationEdges = [...relationEdges, ...portalRelationEdges];
    lastRelationEdgesRef.current = recalculateEdgeHandles(currentRelationEdges, resetEdgePosMap);
    setNodes(allNodes);
    setEdges(recalculateEdgeHandles([...newEdges, ...(showRelations ? currentRelationEdges : []), ...portalEdges], resetEdgePosMap));
    setTimeout(() => fitView({ padding: 0.1 }), 50);
  }, [tree, items, statuses, collapsedIds, displayName, items.length, layoutCallbacks, layoutOptions, setNodes, setEdges, fitView, portals, communitySpaces, removePortal, savePositions, freezePositions, childSpaces, portalItemsBySpace, portalSpaceNames, spaceId, fullTree, showRelations]);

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
    setTimeout(() => fitView({ padding: 0.1 }), 100);
  }, [fitView]);

  const collapseAll = useCallback(() => {
    const parentIds = getParentIds(tree);
    setCollapsedIds(parentIds);
    setTimeout(() => fitView({ padding: 0.1 }), 100);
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
    expandAll, collapseAll, resetLayout, hasCollapsedNodes, fitAll,
  }), [expandAll, collapseAll, resetLayout, hasCollapsedNodes, fitAll]);

  return (
    <div className="flex flex-col h-full">
      {/* ViewHeader */}
      <div id="view-header" data-compact="600" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
        <CollapseToggleButton
          isCollapsed={collapsedIds.size > 0}
          onToggle={() => collapsedIds.size > 0 ? expandAll() : collapseAll()}
        />
        <HelpHint text={MH.reset}>
          <button
            type="button"
            onClick={resetLayout}
            data-tour="mindmap-reset"
            aria-label="Réorganiser"
            className="inline-flex items-center gap-1 h-7 px-2 rounded text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline vh-label">Réorganiser</span>
          </button>
        </HelpHint>
        <HelpHint text={MH.fit}>
          <button
            type="button"
            onClick={fitAll}
            data-tour="mindmap-fit"
            aria-label="Tout voir"
            className="inline-flex items-center gap-1 h-7 px-2 rounded text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline vh-label">Tout voir</span>
          </button>
        </HelpHint>
        <HelpHint text={showRelations ? MH.relationsOn : MH.relationsOff}>
          <button
            type="button"
            onClick={() => setShowRelations(v => !v)}
            data-tour="mindmap-relations"
            aria-label="Relations"
            aria-pressed={showRelations}
            className={`inline-flex items-center gap-1 h-7 px-2 rounded text-xs font-medium transition-colors ${showRelations ? 'bg-accent text-foreground font-semibold' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}
          >
            <Share2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline vh-label">Relations</span>
          </button>
        </HelpHint>
        <HelpHint text={allChildSpaces.length === 0 ? MH.subspacesNone : showSubspaces ? MH.subspacesOn : MH.subspacesOff}>
          <button
            type="button"
            onClick={toggleSubspaces}
            disabled={allChildSpaces.length === 0}
            data-tour="mindmap-subspaces"
            aria-label="Sous-espaces"
            aria-pressed={showSubspaces}
            className={`inline-flex items-center gap-1 h-7 px-2 rounded text-xs font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${showSubspaces && allChildSpaces.length > 0 ? 'bg-accent text-foreground font-semibold' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}
          >
            <FolderTree className="w-3.5 h-3.5" />
            <span className="hidden sm:inline vh-label">Sous-espaces</span>
          </button>
        </HelpHint>
        <div className="flex-1" />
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
