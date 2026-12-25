/**
 * TimelineView — Vue Gantt interactive.
 * Affiche les items avec dates sous forme de barres horizontales sur une frise temporelle.
 * « Tout voir » (FitViewButton, à droite avant « ? », 2026-12-04 ; ex-« Tout le projet ») : échelle et période ajustées
 *   à tous les éléments datés.
 * Options « Éléments sans date » et « Chemin critique » : interrupteurs ViewToggle (présentation commune des options
 * oui / non des vues, 2026-12-04 ; « Éléments sans date » activé = affichés, compactMode = masqués).
 * Barre de vue : data-compact="1400" (index.css) — sous ce seuil de largeur de BARRE, la plage de dates et le compteur
 * (vh-info) disparaissent d'abord, puis les libellés (vh-label) → icônes seules ; ensuite défilement. Disposition stable (25cf263a).
 * Gère : zoom (échelles de timeline-constants, de Jour à Décennies), navigation centerDate, DnD repositionnement dates,
 * DnD réordonnancement arborescence panneau gauche (RootDropZone pour remonter un item à la racine),
 * création de relations par glisser-déposer, chemin critique, export, scrollbar de navigation temporelle en bas de vue.
 * Échéance (losange rouge) : clic droit sur la zone chronologique d'une ligne = poser/déplacer au jour
 * sous le curseur ; glisser le losange = déplacer ; clic droit sur le losange = supprimer (onUpdateDueDate,
 * helpers lib/timelineDueDate.ts). Jamais de cascade "Entraîne" sur l'échéance. Inactif sur les lignes
 * à dates dérivées des enfants et sans droit d'édition. Sur écran tactile (isTouchDevice), ces clics droits sont
 * ignorés : l'appui long les déclenche sous Android et il ne doit jamais modifier une échéance (2026-11-06).
 * Barre pointillée (parent sans dates, période dérivée des enfants) : glisser = décaler le groupe via
 * CascadeShiftConfirmModal (anchorWithoutDates, enfants cochés par défaut) — le parent n'est jamais daté.
 * Sa fin : la plus tardive des enfants ; un enfant commencé sans fin compte jusqu'à aujourd'hui (rollupEnd).
 * Flèches de relation : même position de barre que le dessin (rowBarStyle), barre pointillée et aperçu compris.
 * Barre d'un item sans endDate : se déplace telle qu'affichée (fin = aujourd'hui, cf. moveInitialEnd).
 * Poignées d'étirement : partent de la position affichée et enregistrent ce qu'on voit — la date manquante (fin
 * d'une barre ouverte, début d'une barre sans date) prend sa valeur affichée (displayedBarDates, 2026-11-18).
 * Déplacement de barre au jour près dans tous les zooms ; seul le resize (poignées) s'aimante au calendrier.
 * Props clés : items, relations, onUpdateDates, onUpdateDueDate, onCascadeShift, onCreateRelation, onDeleteRelation, spaceId.
 * Ne pas modifier la logique de relationDrag sans vérifier timelineAreaRef et les offsets de coordonnées.
 * Cible d'une relation glissée : itemIdAtY (en-têtes d'espace de HEADER_HEIGHT compris) — jamais y / ROW_HEIGHT,
 * qui visait l'élément suivant dès qu'un espace lié ajoutait un en-tête (bug 2026-12-03).
 * Ligne « aujourd'hui » (trait rouge, todayX) dans l'entête et les lignes, à tous les zooms (2026-12-03).
 * En-tête : chaque commande sous HelpHint (textes : timeline.help.ts → hints), pas de `title` natif.
 * Libellé de plage et sélecteur d'échelle à largeur fixe : naviguer ou zoomer ne décale pas la barre (2026-11-11).
 * Bouton « Tout le projet » (icône seule, groupe zoom, 2026-11-20) : échelle et plage ajustées à la période des éléments
 * affichés, avec marge (fitProjectZoom) ; désactivé si aucun élément n'est daté.
 * Échelle en boutons d'options tirés de ZOOM_ORDER / ZOOM_CONFIGS (liste déroulante sous md) ; boutons de l'en-tête
 * avec icône ET texte (texte masqué sous lg), libellés fixes pour que la barre ne bouge pas (2026-11-20).
 * Modales de relation : composants partagés components/relations/RelationCreateDialog / RelationEditDialog
 * (phrases « A bloque B » + explication du type) — ne pas recréer de modale inline ici.
 * Colonne des éléments : GANTT_LABEL_WIDTH (400 px), badge de l'assigné sur chaque ligne (2026-11-05).
 * « Réordonner chronologiquement » : violet, famille « réorganisation » de constants/actionColors (décision Thomas 2026-12-04).
 * « Aujourd'hui » : violet (même famille, recadrage) ; aujourd'hui placé aux 2/3 de la frise, au chargement comme au clic
 *   (centerForToday, demande Thomas 2026-12-22 ; ex-1/4).
 */
import { matchesCriteria, matchesStatus, matchesType } from '../../lib/itemHighlight';
import React, { useMemo, useState, useRef, useCallback, useEffect } from 'react';

import { ChevronLeft, ChevronRight, ChevronDown, CalendarOff, ArrowUpDown, GitBranch } from 'lucide-react';
import { FitViewButton } from '../ui/FitViewButton';
import { ACTION_COLOR } from '../../constants/actionColors';
import { ViewToggle } from '../ui/ViewToggle';

import { ViewHelpButton } from '../ViewHelpButton';
import { CollapseToggleButton } from '../ui/CollapseToggleButton';
import { ExportDropdownButton } from '../ui/ExportDropdownButton';

import { type TreeSort, applyTreeSort } from '../../lib/treeSort';
import { useTreeDropPosition } from '../../lib/useTreeDropPosition';
import { buildExportFilename, exportCSV, exportExcel, exportDataPDF, exportContainerPNG } from '../../lib/exportUtils';
import {
  DndContext, DragOverlay, pointerWithin,
  useSensors, useSensor, PointerSensor,
  type DragStartEvent, type DragOverEvent, type DragEndEvent,
} from '@dnd-kit/core';
import { useQueryClient } from '@tanstack/react-query';
import type { Item, ItemRelation, SpaceReferentiels } from '@spok/shared';
import { DEFAULT_REFERENTIELS } from '@spok/shared';
import { itemsApi } from '../../lib/api';
import { computeCascadeDependents, computeCascadeDescendants, type CascadeDependent } from '../../lib/cascadeShift';
import { dayAtLaneX, dueDateForDay } from '../../lib/timelineDueDate';
import { isTouchDevice } from '../../help/touch';
import { CascadeShiftConfirmModal } from '../CascadeShiftConfirmModal';
import { RelationCreateDialog } from '../relations/RelationCreateDialog';
import { RelationEditDialog } from '../relations/RelationEditDialog';
import { Button } from '../ui/Button';
import { ZoomLevel, ZOOM_CONFIGS, ZOOM_ORDER } from './timeline-constants';
import { RELATION_TYPE_LIST, getRelationMeta, isOfficialRelationType } from '../../constants/relationTypes';
import { startOfDay, addDays, differenceInDays, formatDateShort, formatDateFull, getWeekNumber, getMonthName, getStatusColor, computeCriticalPath, moveInitialEnd, rollupEnd, displayedBarDates, fitProjectZoom } from './timeline-utils';
import { buildTree, flattenTree, type TreeItem } from './timeline-tree';
import { RelationCommentIconSvg } from '../RelationCommentIcon';
import { TreeItemRow, RootDropZone } from './TreeItemRow';
import { useCollapsedIds } from '../../lib/useCollapsedIds';
import { EmptyHelp } from '../../help/EmptyHelp';
import { HelpHint } from '../../help/HelpHint';
import { help as timelineHelp } from './help/timeline.help';

/** Date centrale qui place aujourd'hui aux 2/3 de la frise (début = centre − V/2, donc centre = aujourd'hui − V/6). */
function centerForToday(visibleDays: number): Date {
  return startOfDay(addDays(new Date(), -Math.floor(visibleDays / 6)));
}

// Largeur de la colonne des éléments (élargie à 400 px le 2026-11-05 pour laisser la place au badge de l'assigné)
const GANTT_LABEL_WIDTH = 400;

/** Infobulles des commandes de l'en-tête — textes dans la fiche d'aide (timeline.help.ts, hints). */
const TH = timelineHelp.hints!;

const ROW_HEIGHT = 40;
const HEADER_HEIGHT = 24;

interface PortalGroup {
  spaceId: string;
  spaceName: string;
  parentSpaceId?: string | null;
  items: Item[];
}

interface TimelineViewProps {
  items: Item[];
  relations?: ItemRelation[];
  currentSpaceId?: string;
  portalGroups?: PortalGroup[];
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdateStatus: (id: string, status: string) => void;
  onUpdateDates?: (id: string, startDate: string | null, endDate: string | null) => void;
  /** Pose/déplace (ISO) ou supprime (null) l'échéance — clic droit sur la ligne, glisser/clic droit sur le losange. */
  onUpdateDueDate?: (id: string, dueDate: string | null) => void;
  onCascadeShift?: (id: string, deltaDays: number, dependentIds: string[]) => void;
  onCreateRelation?: (fromItemId: string, toItemId: string, type: string, label?: string) => void;
  onDeleteRelation?: (itemId: string, relationId: string) => void;
  onUpdateRelation?: (itemId: string, relationId: string, data: { type?: string; label?: string | null }) => void;
  onAddChild: (parentId: string) => void;
  onMoveToSpace?: (id: string) => void;
  onDuplicateToSpace?: (id: string) => void;
  onConvertToSpace?: (id: string) => void;
  onSelfAssign?: (id: string) => void;
  onMerge?: (id: string) => void;
  onAbsorbChildren?: (id: string) => void;
  onSplitDescription?: (id: string) => void;
  onOpen?: (id: string) => void;
  onOpenInNewTab?: (id: string) => void;
  spaceId?: string;
  referentiels?: SpaceReferentiels;
  highlightType?: string[];
  highlightStatus?: string[];
  highlightColor?: { border: string; bg: string };
  searchMatchIds?: Set<string>;
  onMove?: (id: string, parentId: string | null, position: number) => void;
  canEdit?: boolean;
  canEditItem?: (item: { createdById?: string }) => boolean;
  spaceName?: string;
  onStartTour?: () => void;
  pulseHelp?: boolean;
  treeSort?: TreeSort;
  onTreeSortChange?: (sort: TreeSort) => void;
}


export function TimelineView({ items, relations, currentSpaceId, portalGroups, onEdit, onDelete, onUpdateStatus, onUpdateDates, onUpdateDueDate, onCascadeShift, onCreateRelation, onDeleteRelation, onUpdateRelation, onAddChild, onMoveToSpace, onDuplicateToSpace, onConvertToSpace, onSelfAssign, onMerge, onAbsorbChildren, onSplitDescription, onOpen, onOpenInNewTab, onMove, spaceId, referentiels, highlightType, highlightStatus, highlightColor, searchMatchIds, canEdit = true, canEditItem, spaceName = '',
onStartTour, pulseHelp,
treeSort: treeSortProp,
}: TimelineViewProps) {
  const queryClient = useQueryClient();
  const containerRef = useRef<HTMLDivElement>(null);
  const viewContainerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const initialOffsetApplied = useRef(false);
  const [zoomLevel, setZoomLevel] = useState<ZoomLevel>(() => {
    const saved = spaceId ? sessionStorage.getItem(`gantt-zoom-${spaceId}`) : null;
    return (saved as ZoomLevel | null) ?? 'month';
  });
  const hasSavedCenter = spaceId ? !!sessionStorage.getItem(`gantt-center-${spaceId}`) : false;
  const [centerDate, setCenterDate] = useState<Date>(() => {
    const saved = spaceId ? sessionStorage.getItem(`gantt-center-${spaceId}`) : null;
    return saved ? startOfDay(new Date(saved)) : startOfDay(new Date());
  });
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  useEffect(() => {
    if (spaceId) sessionStorage.setItem(`gantt-zoom-${spaceId}`, zoomLevel);
  }, [spaceId, zoomLevel]);

  useEffect(() => {
    if (spaceId) sessionStorage.setItem(`gantt-center-${spaceId}`, centerDate.toISOString());
  }, [spaceId, centerDate]);

  const { collapsedIds, setCollapsedIds, toggleCollapse: toggleCollapseFromHook } = useCollapsedIds(spaceId ?? '');
  const [compactMode, setCompactMode] = useState(false);
  const [showCriticalPath, setShowCriticalPath] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [editingRelation, setEditingRelation] = useState<{
    relationId: string; fromItemId: string; toItemId: string;
    type: string; label: string; sourceName: string; targetName: string;
  } | null>(null);
  const [collapsedSpaces, setCollapsedSpaces] = useState<Set<string>>(new Set());
  const toggleSpaceCollapse = useCallback((sid: string) => {
    setCollapsedSpaces(prev => {
      const next = new Set(prev);
      if (next.has(sid)) next.delete(sid); else next.add(sid);
      return next;
    });
  }, []);

  // Drag state for resizing (start/end) et de déplacement du corps de barre (move)
  const [dragging, setDragging] = useState<{
    itemId: string;
    type: 'start' | 'end' | 'move';
    initialX: number;
    initialDate: Date;       // start/end : la date du champ concerné. move : startDate (ou dueDate/aujourd'hui à défaut) au début du drag
    initialEndDate?: Date;   // move uniquement : endDate au début du drag
    lastDeltaDays: number;
    anchorWithoutDates?: boolean; // move d'une barre pointillée (parent sans dates) : seuls enfants/liés bougent
  } | null>(null);

  // Cascade "Entraîne" en attente de confirmation après un drag de déplacement (type 'move')
  const [pendingCascade, setPendingCascade] = useState<{
    itemId: string;
    startDate: string | null;
    endDate: string | null;
    deltaDays: number;
    dependents: CascadeDependent[];
    descendants: CascadeDependent[];
    anchorWithoutDates?: boolean; // ancre jamais datée : ni onUpdateDates à l'application, ni à l'annulation
  } | null>(null);
  const dragMovedRef = useRef(false);

  // Preview local pendant le drag (aucun appel API) + confirmation après save
  const [dragPreview, setDragPreview] = useState<{ itemId: string; startDate: string | null; endDate: string | null } | null>(null);
  const [savedItemId, setSavedItemId] = useState<string | null>(null);

  // Glisser du losange d'échéance : jour survolé (aperçu local), enregistré au relâchement
  const [dueDrag, setDueDrag] = useState<{ itemId: string; day: Date } | null>(null);

  // Drag state for creating relations
  const [relationDrag, setRelationDrag] = useState<{
    fromItemId: string;
    fromX: number;
    fromY: number;
    currentX: number;
    currentY: number;
  } | null>(null);

  // Pending connection awaiting type selection
  // (modale de type : RelationCreateDialog, qui gère focus, Échap et commentaire)
  const [pendingConnection, setPendingConnection] = useState<{ source: string; target: string } | null>(null);

  // DnD state for left-panel reordering
  const [ganttActiveId, setGanttActiveId] = useState<string | null>(null);
  const [ganttOverId, setGanttOverId] = useState<string | null>(null);
  // Position recalculée à chaque mouvement du pointeur (useTreeDropPosition) — pas dans onDragOver
  const ganttDropPosition = useTreeDropPosition(ganttActiveId, ganttOverId, (id) => `[data-gantt-item-id="${id}"]`);

  const ganttSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const preDragCollapsedRef = useRef<Set<string>>(new Set());

  const zoomConfig = ZOOM_CONFIGS[zoomLevel];
  const visibleDays = containerWidth > GANTT_LABEL_WIDTH
    ? Math.max(7, Math.floor((containerWidth - GANTT_LABEL_WIDTH) / zoomConfig.dayWidth))
    : zoomConfig.days;

  // visibleStartDate est calculé depuis centerDate — se recale automatiquement au resize
  const visibleStartDate = useMemo(
    () => startOfDay(addDays(centerDate, -Math.floor(visibleDays / 2))),
    [centerDate, visibleDays]
  );

  const statuses = useMemo(() => {
    return referentiels?.statuses || DEFAULT_REFERENTIELS.statuses;
  }, [referentiels]);

  const statusOptions = useMemo(() => statuses.filter(s => s.visible).sort((a, b) => a.order - b.order), [statuses]);

  // Map portal spaceId → spaceName for quick lookup
  const portalSpaceNames = useMemo(() => {
    if (!portalGroups?.length) return new Map<string, string>();
    return new Map(portalGroups.map(g => [g.spaceId, g.spaceName]));
  }, [portalGroups]);

  // Sorted space order: current space first, then portal spaces sorted hierarchically + alphabetically
  const spaceOrder = useMemo(() => {
    if (!portalGroups?.length || !currentSpaceId) return currentSpaceId ? [currentSpaceId] : [];
    const portalIds = new Set(portalGroups.map(g => g.spaceId));
    const nameOf = new Map(portalGroups.map(g => [g.spaceId, g.spaceName]));
    const childrenOf = new Map<string | null, string[]>();
    for (const g of portalGroups) {
      const parent = portalIds.has(g.parentSpaceId ?? '') ? g.parentSpaceId! : null;
      if (!childrenOf.has(parent)) childrenOf.set(parent, []);
      childrenOf.get(parent)!.push(g.spaceId);
    }
    for (const [, children] of childrenOf) {
      children.sort((a, b) => (nameOf.get(a) ?? '').localeCompare(nameOf.get(b) ?? '', 'fr'));
    }
    const result: string[] = [];
    function visit(id: string) {
      result.push(id);
      for (const child of (childrenOf.get(id) ?? [])) visit(child);
    }
    for (const rootId of (childrenOf.get(null) ?? [])) visit(rootId);
    return [currentSpaceId, ...result];
  }, [portalGroups, currentSpaceId]);

  const [localTreeSort] = useState<TreeSort>('manual');
  const treeSort = treeSortProp ?? localTreeSort;
  const visibleItems = useMemo(() => items, [items]);
  const sortedItems = useMemo(() => {
    const sorted = applyTreeSort(visibleItems, treeSort);
    if (!portalGroups?.length || !currentSpaceId) return sorted;
    const sortedIds = new Set(sorted.map(i => i.id));
    const rootIds = new Set(sorted.filter(i => !i.parentId || !sortedIds.has(i.parentId)).map(i => i.id));
    const bySpace = new Map<string, Item[]>();
    for (const item of sorted) {
      if (!rootIds.has(item.id)) continue;
      const sid = item.spaceId ?? currentSpaceId;
      const arr = bySpace.get(sid) ?? [];
      arr.push(item);
      bySpace.set(sid, arr);
    }
    const children = sorted.filter(i => !rootIds.has(i.id));
    const orderedRoots = spaceOrder.flatMap(sid => bySpace.get(sid) ?? []);
    return [...orderedRoots, ...children];
  }, [visibleItems, treeSort, portalGroups, currentSpaceId, spaceOrder]);
  // Break cross-space parent-child links so each space forms its own independent tree
  const treeItems = useMemo(() => {
    if (!portalGroups?.length || !currentSpaceId) return sortedItems;
    const itemSpaceMap = new Map(sortedItems.map(i => [i.id, i.spaceId ?? currentSpaceId]));
    return sortedItems.map(item => {
      if (!item.parentId) return item;
      const parentSpace = itemSpaceMap.get(item.parentId);
      const itemSpace = item.spaceId ?? currentSpaceId;
      if (parentSpace && parentSpace !== itemSpace) return { ...item, parentId: null };
      return item;
    });
  }, [sortedItems, portalGroups, currentSpaceId]);

  const tree = useMemo(() => {
    const sortFn = treeSort !== 'manual'
      ? (a: TreeItem, b: TreeItem) => a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' })
      : undefined;
    const rawTree = buildTree(treeItems, sortFn);
    if (!portalGroups?.length || !currentSpaceId) return rawTree;
    return [...rawTree].sort((a, b) => {
      const ai = spaceOrder.indexOf(a.spaceId ?? currentSpaceId);
      const bi = spaceOrder.indexOf(b.spaceId ?? currentSpaceId);
      return ai - bi;
    });
  }, [treeItems, treeSort, portalGroups, currentSpaceId, spaceOrder]);
  const flatItems = useMemo(() => flattenTree(tree, collapsedIds, compactMode), [tree, collapsedIds, compactMode]);

  type FlatRow =
    | { kind: 'header'; spaceId: string; spaceName: string; isCollapsed: boolean }
    | { kind: 'item'; item: TreeItem; itemIndex: number };

  const flatRows = useMemo((): FlatRow[] => {
    if (!portalGroups?.length || !currentSpaceId) {
      return flatItems.map((item, itemIndex) => ({ kind: 'item', item, itemIndex }));
    }
    const rows: FlatRow[] = [];
    const seenSpaces = new Set<string>();
    let idx = 0;
    for (const item of flatItems) {
      const sid = item.spaceId ?? currentSpaceId;
      if (item.depth === 0 && !seenSpaces.has(sid)) {
        const name = sid === currentSpaceId
          ? (spaceName || 'Espace courant')
          : (portalSpaceNames.get(sid) ?? sid);
        rows.push({ kind: 'header', spaceId: sid, spaceName: name, isCollapsed: collapsedSpaces.has(sid) });
        seenSpaces.add(sid);
      }
      if (collapsedSpaces.has(sid)) continue;
      rows.push({ kind: 'item', item, itemIndex: idx++ });
    }
    return rows;
  }, [flatItems, portalGroups, currentSpaceId, spaceName, portalSpaceNames, collapsedSpaces]);

  // Y pixel offset for each item, accounting for space headers
  const itemYOffset = useMemo(() => {
    const map = new Map<string, number>();
    let y = 0;
    for (const row of flatRows) {
      if (row.kind === 'header') { y += HEADER_HEIGHT; }
      else { map.set(row.item.id, y); y += ROW_HEIGHT; }
    }
    return map;
  }, [flatRows]);

  // Ligne d'élément sous une ordonnée de la zone des lignes (en-têtes d'espace compris) — glisser une relation.
  // Jamais `y / ROW_HEIGHT` : les en-têtes d'espace (HEADER_HEIGHT) décaleraient la cible d'une ligne (bug 2026-12-03).
  const itemIdAtY = useCallback((y: number): string | null => {
    let top = 0;
    for (const row of flatRows) {
      const h = row.kind === 'header' ? HEADER_HEIGHT : ROW_HEIGHT;
      if (y >= top && y < top + h) return row.kind === 'item' ? row.item.id : null;
      top += h;
    }
    return null;
  }, [flatRows]);

  // Compute effective dates for parents without own dates — derived from descendants
  const effectiveDates = useMemo(() => {
    const result = new Map<string, { start: string; end: string }>();

    function computeDates(item: TreeItem): { start: Date | null; end: Date | null } {
      const ownStart = item.startDate || item.dueDate ? new Date(item.startDate || item.dueDate!) : null;
      const ownEnd   = rollupEnd(item); // enfant commencé sans fin : le parent va jusqu'à aujourd'hui

      if (item.children.length === 0) return { start: ownStart, end: ownEnd };

      let minStart: Date | null = ownStart;
      let maxEnd:   Date | null = ownEnd;

      for (const child of item.children) {
        const c = computeDates(child);
        if (c.start && (!minStart || c.start < minStart)) minStart = c.start;
        if (c.end   && (!maxEnd   || c.end   > maxEnd))   maxEnd   = c.end;
      }

      // Only store if the item has no own dates but descendants do
      if (!ownStart && !ownEnd && (minStart || maxEnd)) {
        result.set(item.id, {
          start: (minStart ?? maxEnd!).toISOString(),
          end:   (maxEnd   ?? minStart!).toISOString(),
        });
      }

      return { start: minStart, end: maxEnd };
    }

    for (const root of tree) computeDates(root);
    return result;
  }, [tree]);

  // Gantt left-panel DnD handlers — defined after flatItems
  const handleGanttDragStart = useCallback((event: DragStartEvent) => {
    const id = event.active.id as string;
    setGanttActiveId(id);
    preDragCollapsedRef.current = new Set(collapsedIds);
    setCollapsedIds(prev => { const s = new Set(prev); s.add(id); return s; });
  }, [collapsedIds]);

  const handleGanttDragOver = useCallback((event: DragOverEvent) => {
    setGanttOverId((event.over?.id as string | null) ?? null);
  }, []);

  const handleGanttDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    const activeId = active.id as string;
    const pos = ganttDropPosition;
    const wasCollapsed = preDragCollapsedRef.current.has(activeId);
    setGanttActiveId(null);
    setGanttOverId(null);
    if (!over || activeId === over.id || !onMove) {
      if (!wasCollapsed) setCollapsedIds(prev => { const s = new Set(prev); s.delete(activeId); return s; });
      return;
    }
    if (over.id === 'root') {
      onMove(activeId, null, 0);
      if (!wasCollapsed) setCollapsedIds(prev => { const s = new Set(prev); s.delete(activeId); return s; });
      return;
    }
    const overItem = flatItems.find(i => i.id === over.id);
    if (!overItem) {
      if (!wasCollapsed) setCollapsedIds(prev => { const s = new Set(prev); s.delete(activeId); return s; });
      return;
    }
    if (pos === 'nest') {
      onMove(activeId, over.id as string, 0);
      setCollapsedIds(prev => {
        const s = new Set(prev);
        s.delete(over.id as string);
        if (!wasCollapsed) s.delete(activeId);
        return s;
      });
    } else {
      const siblings = flatItems.filter(i => i.parentId === overItem.parentId);
      const overIndex = siblings.findIndex(i => i.id === over.id);
      const targetPos = pos === 'after' ? overIndex + 1 : overIndex;
      onMove(activeId, overItem.parentId ?? null, targetPos >= 0 ? targetPos : 0);
      if (!wasCollapsed) setCollapsedIds(prev => { const s = new Set(prev); s.delete(activeId); return s; });
    }
  }, [ganttDropPosition, flatItems, onMove]);

  const handleGanttDragCancel = useCallback(() => {
    const id = ganttActiveId;
    setGanttActiveId(null);
    setGanttOverId(null);
    if (id && !preDragCollapsedRef.current.has(id)) {
      setCollapsedIds(prev => { const s = new Set(prev); s.delete(id); return s; });
    }
  }, [ganttActiveId]);

  const itemsWithDatesCount = useMemo(() => {
    return items.filter(item => item.startDate || item.dueDate).length;
  }, [items]);

  const criticalPathIds = useMemo(() => {
    if (!showCriticalPath || !relations || relations.length === 0) return new Set<string>();
    return computeCriticalPath(items, relations);
  }, [showCriticalPath, items, relations]);

  const parentIds = useMemo(() => {
    const ids: string[] = [];
    function collect(nodes: typeof tree) { for (const n of nodes) { if (n.children.length > 0) { ids.push(n.id); collect(n.children); } } }
    collect(tree);
    return ids;
  }, [tree]);

  // Generate days array
  const days = useMemo(() => {
    const result: Date[] = [];
    for (let i = 0; i < visibleDays; i++) {
      result.push(addDays(visibleStartDate, i));
    }
    return result;
  }, [visibleStartDate, visibleDays]);

  // Group days by week
  const weeks = useMemo(() => {
    const result: { weekNum: number; year: number; days: Date[] }[] = [];
    let currentWeek: { weekNum: number; year: number; days: Date[] } | null = null;

    days.forEach(day => {
      const weekNum = getWeekNumber(day);
      const year = day.getFullYear();

      if (!currentWeek || currentWeek.weekNum !== weekNum || currentWeek.year !== year) {
        currentWeek = { weekNum, year, days: [] };
        result.push(currentWeek);
      }
      currentWeek.days.push(day);
    });

    return result;
  }, [days]);

  // Group days by month
  const months = useMemo(() => {
    const result: { month: number; year: number; name: string; days: Date[] }[] = [];
    let currentMonth: { month: number; year: number; name: string; days: Date[] } | null = null;

    days.forEach(day => {
      const month = day.getMonth();
      const year = day.getFullYear();

      if (!currentMonth || currentMonth.month !== month || currentMonth.year !== year) {
        currentMonth = { month, year, name: getMonthName(day), days: [] };
        result.push(currentMonth);
      }
      currentMonth.days.push(day);
    });

    return result;
  }, [days]);

  // Group days by quarter (T1-T4) — utilisé pour l'entête et les lignes de grille en zoom Multi-années
  const quarters = useMemo(() => {
    const result: { quarter: number; year: number; days: Date[] }[] = [];
    let current: { quarter: number; year: number; days: Date[] } | null = null;

    days.forEach(day => {
      const quarter = Math.floor(day.getMonth() / 3) + 1;
      const year = day.getFullYear();

      if (!current || current.quarter !== quarter || current.year !== year) {
        current = { quarter, year, days: [] };
        result.push(current);
      }
      current.days.push(day);
    });

    return result;
  }, [days]);

  // Group days by year — entête du zoom Multi-années
  const years = useMemo(() => {
    const result: { year: number; days: Date[] }[] = [];
    let current: { year: number; days: Date[] } | null = null;

    days.forEach(day => {
      const year = day.getFullYear();

      if (!current || current.year !== year) {
        current = { year, days: [] };
        result.push(current);
      }
      current.days.push(day);
    });

    return result;
  }, [days]);

  // Group years by decade — entête du zoom Décennies (nombre de jours visibles par décennie)
  const decades = useMemo(() => {
    const result: { decade: number; days: number }[] = [];
    for (const y of years) {
      const decade = Math.floor(y.year / 10) * 10;
      const last = result[result.length - 1];
      if (last && last.decade === decade) last.days += y.days.length;
      else result.push({ decade, days: y.days.length });
    }
    return result;
  }, [years]);

  const dayWidth = zoomConfig.dayWidth;

  // Ligne « aujourd'hui » : abscisse (dans la frise) du milieu du jour courant, à tous les zooms ; null hors plage.
  const todayIdx = differenceInDays(new Date(), visibleStartDate);
  const todayX = todayIdx >= 0 && todayIdx < visibleDays ? (todayIdx + 0.5) * dayWidth : null;

  // Navigation — déplace centerDate, visibleStartDate se recalcule
  const goToPrevious = () => setCenterDate(prev => addDays(prev, -zoomConfig.navStep));
  const goToNext = () => setCenterDate(prev => addDays(prev, zoomConfig.navStep));

  // Scrollbar horizontale — plage ±4 ans autour d'aujourd'hui, élargie à 3 fenêtres visibles (zoom Décennies)
  const SCROLL_RANGE_DAYS = Math.max(365 * 8, visibleDays * 3);
  const scrollRangeStart = useMemo(() => startOfDay(addDays(new Date(), -Math.floor(SCROLL_RANGE_DAYS / 2))), [SCROLL_RANGE_DAYS]);
  const scrollValue = differenceInDays(centerDate, scrollRangeStart);
  const handleScrollbarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCenterDate(addDays(scrollRangeStart, Number(e.target.value)));
  };
  // Largeur du thumb proportionnelle à la fenêtre visible vs plage totale
  const thumbPercent = Math.max(2, Math.round((visibleDays / SCROLL_RANGE_DAYS) * 100));
  const goToToday = () => setCenterDate(centerForToday(visibleDays));

  // « Tout le projet » : niveau le plus détaillé où tous les éléments datés affichés tiennent, centré sur la période
  // (fitProjectZoom). Jours visibles d'un niveau : même calcul que visibleDays.
  const projectFit = useMemo(() => fitProjectZoom(items, ZOOM_ORDER, (level) => containerWidth > GANTT_LABEL_WIDTH
    ? Math.max(7, Math.floor((containerWidth - GANTT_LABEL_WIDTH) / ZOOM_CONFIGS[level].dayWidth))
    : ZOOM_CONFIGS[level].days), [items, containerWidth]);
  const fitProject = () => {
    if (!projectFit) return;
    setZoomLevel(projectFit.level);
    setCenterDate(projectFit.center);
  };


  const toggleCollapse = toggleCollapseFromHook;

  const handleChronoReorder = useCallback(async () => {
    if (!spaceId || reordering) return;
    // Build groups of siblings sorted by date
    function collectGroups(treeItems: TreeItem[], parentId: string | null): { parentId: string | null; itemIds: string[] }[] {
      const sorted = [...treeItems].sort((a, b) => {
        const dateA = a.startDate || a.dueDate;
        const dateB = b.startDate || b.dueDate;
        if (!dateA && !dateB) return 0;
        if (!dateA) return 1;
        if (!dateB) return -1;
        return new Date(dateA).getTime() - new Date(dateB).getTime();
      });
      const groups: { parentId: string | null; itemIds: string[] }[] = [
        { parentId, itemIds: sorted.map(i => i.id) },
      ];
      for (const item of sorted) {
        if (item.children.length > 0) {
          groups.push(...collectGroups(item.children, item.id));
        }
      }
      return groups;
    }
    const groups = collectGroups(tree, null);
    setReordering(true);
    try {
      await itemsApi.reorder(spaceId, groups);
      queryClient.invalidateQueries({ queryKey: ['items'] });
    } finally {
      setReordering(false);
    }
  }, [spaceId, tree, reordering, queryClient]);

  // Handle drag start for resizing
  const handleDragStart = useCallback((
    e: React.MouseEvent,
    itemId: string,
    type: 'start' | 'end',
    currentDate: Date
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging({
      itemId,
      type,
      initialX: e.clientX,
      initialDate: currentDate,
      lastDeltaDays: 0,
    });
  }, []);

  // Mousedown sur le corps de la barre : clic simple = ouvrir la modale (comportement existant),
  // mouvement > 4px = démarre un drag de déplacement (type 'move'), distinct du resize des poignées.
  // derivedRange : barre pointillée d'un parent sans dates (période de ses enfants) — le glisser
  // décale alors ses enfants/liés via la cascade, le parent n'est jamais daté (décision 2026-09-28).
  const handleBodyMouseDown = useCallback((e: React.MouseEvent, itemId: string, derivedRange?: { start: string; end: string }) => {
    if (!canEdit || (derivedRange ? !onCascadeShift : !onUpdateDates)) return;
    const item = items.find(i => i.id === itemId);
    if (!item) return;
    const startX = e.clientX;
    const startY = e.clientY;
    dragMovedRef.current = false;

    const initialDate = derivedRange
      ? new Date(derivedRange.start)
      : item.startDate ? new Date(item.startDate) : (item.dueDate ? new Date(item.dueDate) : new Date());
    // Fin AFFICHÉE (aujourd'hui si pas de endDate) : la barre se déplace telle qu'on la voit
    const initialEndDate = derivedRange ? new Date(derivedRange.end) : moveInitialEnd(item);

    const onMove = (ev: MouseEvent) => {
      if (!dragMovedRef.current && (Math.abs(ev.clientX - startX) > 4 || Math.abs(ev.clientY - startY) > 4)) {
        dragMovedRef.current = true;
        setDragging({ itemId, type: 'move', initialX: startX, initialDate, initialEndDate, lastDeltaDays: 0, anchorWithoutDates: !!derivedRange });
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [canEdit, onUpdateDates, onCascadeShift, items]);

  // ── Échéance : clic droit sur la ligne (poser/déplacer), glisser ou clic droit sur le losange ──
  // Jamais de cascade "Entraîne" : poser une échéance n'est pas un déplacement de l'item.
  const canEditDueDate = useCallback((item: Item) =>
    canEdit && !!onUpdateDueDate && (canEditItem ? canEditItem(item) : true),
  [canEdit, onUpdateDueDate, canEditItem]);

  const commitDueDate = useCallback((itemId: string, dueDate: string | null) => {
    if (!onUpdateDueDate) return;
    onUpdateDueDate(itemId, dueDate);
    setSavedItemId(itemId);
    setTimeout(() => setSavedItemId(prev => prev === itemId ? null : prev), 1500);
  }, [onUpdateDueDate]);

  // Clic droit sur la zone chronologique d'une ligne : échéance au jour sous le curseur
  const handleLaneContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>, item: Item) => {
    if (dragging || dueDrag || relationDrag || !canEditDueDate(item)) return; // menu natif conservé
    e.preventDefault();
    if (isTouchDevice()) return; // cet événement vient d'un appui long : il ne doit pas poser d'échéance
    const rect = e.currentTarget.getBoundingClientRect();
    const day = dayAtLaneX(e.clientX - rect.left, dayWidth, visibleStartDate);
    if (item.dueDate && startOfDay(new Date(item.dueDate)).getTime() === day.getTime()) return;
    commitDueDate(item.id, dueDateForDay(day, item.dueDate));
  }, [dragging, dueDrag, relationDrag, canEditDueDate, dayWidth, visibleStartDate, commitDueDate]);

  // Glisser du losange (seuil 4px comme les barres) : aperçu au jour près, un seul appel API au relâchement
  const handleDueMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>, item: Item) => {
    if (e.button !== 0 || !item.dueDate) return;
    e.preventDefault();
    e.stopPropagation();
    const lane = e.currentTarget.parentElement;
    if (!lane) return;
    const startX = e.clientX;
    const originalDay = startOfDay(new Date(item.dueDate)).getTime();
    let moved = false;
    let lastDay: Date | null = null;
    const onMove = (ev: MouseEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) <= 4) return;
      moved = true;
      lastDay = dayAtLaneX(ev.clientX - lane.getBoundingClientRect().left, dayWidth, visibleStartDate);
      setDueDrag({ itemId: item.id, day: lastDay });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setDueDrag(null);
      if (moved && lastDay && lastDay.getTime() !== originalDay) {
        commitDueDate(item.id, dueDateForDay(lastDay, item.dueDate));
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [dayWidth, visibleStartDate, commitDueDate]);

  // Handle drag move — mise à jour visuelle locale uniquement, pas d'appel API
  const handleDragMove = useCallback((e: MouseEvent) => {
    if (!dragging) return;

    const deltaX = e.clientX - dragging.initialX;
    const rawDays = deltaX / dayWidth;
    const snap = zoomConfig.snapDays;

    // Date brute avec précision fractionnaire (addDays tronque, on utilise les ms)
    const rawMs = dragging.initialDate.getTime() + rawDays * 86400000;
    const raw = new Date(rawMs);

    let newDate: Date;
    if (dragging.type === 'move') {
      // Déplacement du corps de barre : suit la souris au jour près dans TOUS les zooms (décision
      // 2026-09-28). L'ancien snap calendaire (lundi / 1er du mois / pas de 90 j) alignait la date
      // elle-même : petit glisser sans effet, ou barre qui recule/saute d'un mois. Resize : snap conservé.
      newDate = addDays(dragging.initialDate, Math.round(rawDays));
    } else if (snap === 7) {
      const dow = raw.getDay(); // 0=dim, 1=lun…6=sam
      if (dragging.type === 'end') {
        // Snap au dimanche le plus proche
        const daysFromSunday = dow === 0 ? 0 : dow;
        newDate = addDays(raw, daysFromSunday <= 3.5 ? -daysFromSunday : 7 - daysFromSunday);
      } else {
        // Snap au lundi le plus proche
        const daysFromMonday = dow === 0 ? 6 : dow - 1;
        newDate = addDays(raw, daysFromMonday <= 3.5 ? -daysFromMonday : 7 - daysFromMonday);
      }
    } else if (snap === 365) {
      // Décennies : début au 1er janvier, fin au 31 décembre de l'année la plus proche
      const y = raw.getFullYear() + (raw.getMonth() >= 6 ? 1 : 0);
      newDate = dragging.type === 'end' ? new Date(y - 1, 11, 31) : new Date(y, 0, 1);
    } else if (snap === 30) {
      if (dragging.type === 'end') {
        // Snap au dernier jour du mois le plus proche
        const d1 = new Date(raw.getFullYear(), raw.getMonth() + 1, 0); // fin mois courant
        const d2 = new Date(raw.getFullYear(), raw.getMonth(), 0);      // fin mois précédent
        newDate = (raw.getDate() / d1.getDate()) >= 0.5 ? d1 : d2;
      } else {
        // Snap au 1er du mois le plus proche
        const d1 = new Date(raw.getFullYear(), raw.getMonth(), 1);
        const d2 = new Date(raw.getFullYear(), raw.getMonth() + 1, 1);
        newDate = raw.getDate() <= 15 ? d1 : d2;
      }
    } else {
      newDate = addDays(dragging.initialDate, Math.round(rawDays / snap) * snap);
    }

    const deltaDays = Math.round((newDate.getTime() - dragging.initialDate.getTime()) / 86400000);
    if (deltaDays === dragging.lastDeltaDays) return;
    const item = items.find(i => i.id === dragging.itemId);
    if (!item) return;

    // Étirement = ce qu'on voit (signalement 2026-11-18) : la date manquante prend sa valeur affichée
    // (displayedBarDates), donc on enregistre toujours début ET fin, début ≤ fin.
    const shown = displayedBarDates(item);
    const ownPreview = dragPreview?.itemId === item.id ? dragPreview : null;
    const currentStart = ownPreview?.startDate ? new Date(ownPreview.startDate) : shown.start;
    const currentEnd = ownPreview?.endDate ? new Date(ownPreview.endDate) : shown.end;

    if (dragging.type === 'start') {
      if (newDate <= currentEnd) {
        setDragPreview({
          itemId: dragging.itemId,
          startDate: newDate.toISOString(),
          endDate: currentEnd.toISOString(),
        });
        setDragging(prev => prev ? { ...prev, lastDeltaDays: deltaDays } : null);
      }
    } else if (dragging.type === 'end') {
      if (newDate >= currentStart) {
        setDragPreview({
          itemId: dragging.itemId,
          startDate: currentStart.toISOString(),
          endDate: newDate.toISOString(),
        });
        setDragging(prev => prev ? { ...prev, lastDeltaDays: deltaDays } : null);
      }
    } else {
      // type === 'move' : translation du corps de barre, start et end décalés du même delta
      const movedStart = addDays(dragging.initialDate, deltaDays);
      const movedEnd = addDays(dragging.initialEndDate ?? dragging.initialDate, deltaDays);
      setDragPreview({
        itemId: dragging.itemId,
        startDate: movedStart.toISOString(),
        endDate: movedEnd.toISOString(),
      });
      setDragging(prev => prev ? { ...prev, lastDeltaDays: deltaDays } : null);
    }
  }, [dragging, dragPreview, dayWidth, items]);

  // Handle drag end — un seul appel API avec la position finale
  const handleDragEnd = useCallback(() => {
    const preview = dragPreview;
    const dragType = dragging?.type;
    const deltaDays = dragging?.lastDeltaDays ?? 0;
    const anchorWithoutDates = !!dragging?.anchorWithoutDates;
    setDragging(null);
    setDragPreview(null);
    if (!preview) return;

    // Barre pointillée (parent sans dates) : on ne date jamais l'ancre, on propose toujours le
    // décalage du groupe (enfants cochés par défaut dans la modale). Rien à décaler → rien.
    if (anchorWithoutDates) {
      if (deltaDays === 0 || !onCascadeShift) return;
      const dependents = computeCascadeDependents(preview.itemId, deltaDays, items);
      const descendants = computeCascadeDescendants(preview.itemId, deltaDays, items);
      if (dependents.length > 0 || descendants.length > 0) {
        setPendingCascade({ itemId: preview.itemId, startDate: null, endDate: null, deltaDays, dependents, descendants, anchorWithoutDates: true });
      }
      return;
    }

    if (dragType === 'move' && deltaDays !== 0 && onCascadeShift) {
      const dependents = computeCascadeDependents(preview.itemId, deltaDays, items);
      const descendants = computeCascadeDescendants(preview.itemId, deltaDays, items);
      if (dependents.length > 0 || descendants.length > 0) {
        setPendingCascade({ itemId: preview.itemId, startDate: preview.startDate, endDate: preview.endDate, deltaDays, dependents, descendants });
        return; // attend la confirmation avant d'appeler onUpdateDates
      }
    }

    if (onUpdateDates) {
      onUpdateDates(preview.itemId, preview.startDate, preview.endDate);
      const itemId = preview.itemId;
      setSavedItemId(itemId);
      setTimeout(() => setSavedItemId(prev => prev === itemId ? null : prev), 1500);
    }
  }, [dragPreview, dragging, onUpdateDates, onCascadeShift, items]);

  const applyTimelineCascade = useCallback((includeDescendants: boolean) => {
    if (!pendingCascade) return;
    if (onUpdateDates && !pendingCascade.anchorWithoutDates) {
      onUpdateDates(pendingCascade.itemId, pendingCascade.startDate, pendingCascade.endDate);
      setSavedItemId(pendingCascade.itemId);
      setTimeout(() => setSavedItemId(prev => prev === pendingCascade.itemId ? null : prev), 1500);
    }
    const ids = [
      ...pendingCascade.dependents.map(d => d.id),
      ...(includeDescendants ? pendingCascade.descendants.map(d => d.id) : []),
    ];
    if (ids.length > 0 && onCascadeShift) {
      onCascadeShift(pendingCascade.itemId, pendingCascade.deltaDays, ids);
    }
    setPendingCascade(null);
  }, [pendingCascade, onUpdateDates, onCascadeShift]);

  const skipTimelineCascade = useCallback(() => {
    if (!pendingCascade) return;
    if (onUpdateDates && !pendingCascade.anchorWithoutDates) { // ancre sans dates : « Annuler » = rien
      onUpdateDates(pendingCascade.itemId, pendingCascade.startDate, pendingCascade.endDate);
      setSavedItemId(pendingCascade.itemId);
      setTimeout(() => setSavedItemId(prev => prev === pendingCascade.itemId ? null : prev), 1500);
    }
    setPendingCascade(null);
  }, [pendingCascade, onUpdateDates]);

  // Effect for drag listeners
  useEffect(() => {
    if (dragging) {
      const moveHandler = (e: MouseEvent) => handleDragMove(e);
      const upHandler = () => handleDragEnd();
      window.addEventListener('mousemove', moveHandler);
      window.addEventListener('mouseup', upHandler);
      return () => {
        window.removeEventListener('mousemove', moveHandler);
        window.removeEventListener('mouseup', upHandler);
      };
    }
  }, [dragging, handleDragMove, handleDragEnd]);

  // Ref for the scrollable timeline area (used for relation drag coordinate calculations)
  const timelineAreaRef = useRef<HTMLDivElement>(null);

  // Handle relation drag start (barLeft & barWidth passed from template to avoid getBarStyle dependency)
  const handleRelationDragStart = useCallback((e: React.MouseEvent, itemId: string, barLeft: number, barWidth: number) => {
    e.preventDefault();
    e.stopPropagation();
    const idx = flatItems.findIndex(i => i.id === itemId);
    if (idx === -1) return;

    const centerX = barLeft + barWidth / 2;
    const centerY = (itemYOffset.get(itemId) ?? idx * ROW_HEIGHT) + ROW_HEIGHT / 2;
    setRelationDrag({
      fromItemId: itemId,
      fromX: centerX,
      fromY: centerY,
      currentX: centerX,
      currentY: centerY,
    });
  }, [flatItems, itemYOffset]);

  // Handle relation drag move
  const handleRelationDragMove = useCallback((e: MouseEvent) => {
    if (!relationDrag) return;
    const area = timelineAreaRef.current;
    if (!area) return;
    const rect = area.getBoundingClientRect();
    // Coordinates relative to the timeline area, offset by the label column for the label column
    setRelationDrag(prev => prev ? {
      ...prev,
      currentX: e.clientX - rect.left - GANTT_LABEL_WIDTH,
      currentY: e.clientY - rect.top,
    } : null);
  }, [relationDrag]);

  // Handle relation drag end - open type selection modal
  const handleRelationDragEnd = useCallback((e: MouseEvent) => {
    if (!relationDrag || !onCreateRelation) {
      setRelationDrag(null);
      return;
    }

    const area = timelineAreaRef.current;
    if (!area) { setRelationDrag(null); return; }
    const rect = area.getBoundingClientRect();
    const relY = e.clientY - rect.top;
    const targetId = itemIdAtY(relY);

    if (targetId && targetId !== relationDrag.fromItemId) {
      setPendingConnection({ source: relationDrag.fromItemId, target: targetId });
    }

    setRelationDrag(null);
  }, [relationDrag, onCreateRelation, itemIdAtY]);

  // Handle relation type selection from modal
  const handleRelationTypeSelect = useCallback((type: string, label?: string) => {
    if (pendingConnection) {
      onCreateRelation?.(pendingConnection.source, pendingConnection.target, type, label);
      setPendingConnection(null);
    }
  }, [pendingConnection, onCreateRelation]);

  // Get item titles for relation dialog
  const pendingSourceItem = pendingConnection ? items.find(i => i.id === pendingConnection.source) : null;
  const pendingTargetItem = pendingConnection ? items.find(i => i.id === pendingConnection.target) : null;

  // Effect for relation drag listeners
  useEffect(() => {
    if (relationDrag) {
      window.addEventListener('mousemove', handleRelationDragMove);
      window.addEventListener('mouseup', handleRelationDragEnd);
      return () => {
        window.removeEventListener('mousemove', handleRelationDragMove);
        window.removeEventListener('mouseup', handleRelationDragEnd);
      };
    }
  }, [relationDrag, handleRelationDragMove, handleRelationDragEnd]);

  // Auto-scroll when dragging a relation near edges
  const mousePosRef = useRef({ x: 0, y: 0 });
  useEffect(() => {
    if (!relationDrag) return;
    const EDGE = 80;
    const SPEED = 10;
    // Find the actual scrollable ancestor at drag start
    function findScrollParent(el: HTMLElement | null): HTMLElement | null {
      if (!el) return null;
      const { overflowY } = window.getComputedStyle(el);
      if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) return el;
      return findScrollParent(el.parentElement);
    }
    const scrollEl = findScrollParent(timelineAreaRef.current);
    if (!scrollEl) return;
    const onMove = (e: MouseEvent) => { mousePosRef.current = { x: e.clientX, y: e.clientY }; };
    window.addEventListener('mousemove', onMove);
    let raf: number;
    const tick = () => {
      const rect = scrollEl.getBoundingClientRect();
      const { y } = mousePosRef.current;
      if (y < rect.top + EDGE && scrollEl.scrollTop > 0) scrollEl.scrollTop -= SPEED;
      else if (y > rect.bottom - EDGE) scrollEl.scrollTop += SPEED;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('mousemove', onMove);
      cancelAnimationFrame(raf);
    };
  }, [!!relationDrag]);

  // Track container width via ResizeObserver — visibleStartDate se recale automatiquement
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(entries => {
      const w = entries[0].contentRect.width;
      setContainerWidth(w);
      // Au premier rendu sans valeur sauvegardée : positionne aujourd'hui aux 2/3 (centerForToday)
      if (!initialOffsetApplied.current && !hasSavedCenter && w > GANTT_LABEL_WIDTH) {
        initialOffsetApplied.current = true;
        const days = Math.max(7, Math.floor((w - GANTT_LABEL_WIDTH) / ZOOM_CONFIGS[zoomLevel].dayWidth));
        setCenterDate(centerForToday(days));
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Compute hovered row index during relation drag
  const relationDragTargetId = relationDrag ? itemIdAtY(relationDrag.currentY) : null;

  const getBarStyle = (item: Item, overrideStartDate?: string | null, overrideEndDate?: string | null) => {
    const rawStart = overrideStartDate !== undefined ? overrideStartDate : item.startDate;
    const rawEnd = overrideEndDate !== undefined ? overrideEndDate : item.endDate;
    const itemStartDate = rawStart || item.dueDate;
    const hasDate = !!itemStartDate;

    // Si pas de date, utiliser aujourd'hui
    const today = startOfDay(new Date());
    const itemStart = hasDate ? startOfDay(new Date(itemStartDate)) : today;
    const itemEnd = hasDate
      ? startOfDay(new Date(rawEnd || today))
      : today;

    const startOffset = differenceInDays(itemStart, visibleStartDate);
    const duration = differenceInDays(itemEnd, itemStart) + 1;

    if (startOffset + duration < 0 || startOffset > visibleDays) {
      return null;
    }

    const left = Math.max(0, startOffset) * dayWidth;
    const adjustedDuration = Math.min(
      duration - Math.max(0, -startOffset),
      visibleDays - Math.max(0, startOffset)
    );
    const width = Math.max(adjustedDuration * dayWidth - 2, Math.min(dayWidth, 20));

    return { left, width, hasDate };
  };

  const isToday = (date: Date) => {
    const today = new Date();
    return date.toDateString() === today.toDateString();
  };

  const isWeekend = (date: Date) => {
    const day = date.getDay();
    return day === 0 || day === 6;
  };

  const visibleEndDate = addDays(visibleStartDate, visibleDays);

  // Barre d'une ligne telle qu'elle est dessinée : aperçu de glisser, sinon période déduite des enfants (barre pointillée
  // d'un parent sans dates), sinon dates de l'élément. Seule source pour le dessin des barres ET les flèches de relation
  // (signalement 2026-11-23 : les flèches visaient aujourd'hui au lieu de la barre pointillée).
  const rowBarStyle = (item: Item) => {
    if (dragPreview?.itemId === item.id) return getBarStyle(item, dragPreview.startDate, dragPreview.endDate);
    const derived = effectiveDates.get(item.id);
    return derived ? getBarStyle(item, derived.start, derived.end) : getBarStyle(item);
  };

  // Compute dependency arrows between related items
  const dependencyArrows = useMemo(() => {
    if (!relations || relations.length === 0) return [];

    const arrows: { fromX: number; fromY: number; toX: number; toY: number; type: string; relationId: string; fromItemId: string; toItemId: string; label: string; fromTitle: string; toTitle: string }[] = [];
    const rowIndexMap = new Map<string, number>();
    flatItems.forEach((item, idx) => rowIndexMap.set(item.id, idx));

    for (const rel of relations) {
      const fromIdx = rowIndexMap.get(rel.fromItemId);
      const toIdx = rowIndexMap.get(rel.toItemId);
      if (fromIdx === undefined || toIdx === undefined) continue;

      const fromItem = flatItems[fromIdx];
      const toItem = flatItems[toIdx];

      const fromBar = rowBarStyle(fromItem);
      const toBar = rowBarStyle(toItem);
      if (!fromBar || !toBar) continue;

      // Arrow: always from end of source bar to start of target bar
      const fromX = fromBar.left + fromBar.width;
      const toX = toBar.left;
      const fromY = (itemYOffset.get(fromItem.id) ?? fromIdx * ROW_HEIGHT) + ROW_HEIGHT / 2;
      const toY = (itemYOffset.get(toItem.id) ?? toIdx * ROW_HEIGHT) + ROW_HEIGHT / 2;

      arrows.push({ fromX, fromY, toX, toY, type: rel.type, relationId: rel.id, fromItemId: rel.fromItemId, toItemId: rel.toItemId, label: rel.label ?? '', fromTitle: fromItem.title, toTitle: toItem.title });
    }

    return arrows;
  }, [relations, flatItems, itemYOffset, visibleStartDate, visibleDays, zoomConfig, dayWidth, effectiveDates, dragPreview]);

  // Determine which header rows to show based on zoom level
  // Année : Trimestre + Mois ; Multi-années : Année + Trimestre ; Décennies : Décennie + Année
  const showDecadeRow = zoomLevel === 'decade';
  const showYearRow = zoomLevel === 'multiyear' || zoomLevel === 'decade';
  const showQuarterRow = zoomLevel === 'multiyear' || zoomLevel === 'year';
  const showMonthRow = zoomLevel !== 'multiyear' && zoomLevel !== 'decade';
  const showWeekRow = zoomLevel === 'day' || zoomLevel === 'week' || zoomLevel === 'month' || zoomLevel === 'quarter';

  return (
    <div className="flex flex-col h-full" ref={viewContainerRef}>
      {/* ViewHeader */}
      <div id="view-header" data-compact="1400" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
        {/* Navigation */}
        <HelpHint text={TH.previous}>
          <Button variant="bordered" size="sm" onClick={goToPrevious} aria-label="Précédent" className="gap-1">
            <ChevronLeft className="w-4 h-4" />
            <span className="vh-label">Précédent</span>
          </Button>
        </HelpHint>
        <HelpHint text={TH.today}>
          <Button variant="bordered" size="sm" onClick={goToToday} data-tour="timeline-today" className={ACTION_COLOR.reorganize}>
            Aujourd'hui
          </Button>
        </HelpHint>
        <HelpHint text={TH.next}>
          <Button variant="bordered" size="sm" onClick={goToNext} aria-label="Suivant" className="gap-1">
            <span className="vh-label">Suivant</span>
            <ChevronRight className="w-4 h-4" />
          </Button>
        </HelpHint>
        {/* Largeur fixe : le libellé varie selon les jours/mois (« mer. »/« sept. ») et ne doit pas décaler la barre */}
        <div className="vh-info text-sm text-muted-foreground hidden sm:block w-[19rem] flex-shrink-0 text-center whitespace-nowrap tabular-nums">
          {formatDateFull(visibleStartDate)} - {formatDateFull(addDays(visibleEndDate, -1))}
        </div>
        <div className="h-4 w-px bg-border mx-1" />
        {/* Timeline-specific controls */}
        <span className="vh-info text-xs text-muted-foreground flex-shrink-0">
          {itemsWithDatesCount} planifiés
        </span>
        {canEdit && spaceId && (
          <HelpHint text={TH.chronoReorder}>
            <Button variant="bordered" size="sm" onClick={handleChronoReorder} disabled={reordering} aria-label="Réordonner chronologiquement" data-tour="timeline-reorder" className={`gap-1 ${ACTION_COLOR.reorganize}`}>
              <ArrowUpDown className="w-4 h-4" />
              <span className="vh-label">Réordonner</span>
            </Button>
          </HelpHint>
        )}
        {/* compactMode = éléments sans date MASQUÉS ; l'interrupteur dit l'inverse (activé = affichés) */}
        <ViewToggle
          checked={!compactMode}
          onChange={(show) => setCompactMode(!show)}
          label="Éléments sans date"
          icon={CalendarOff}
          hint={compactMode ? TH.compactOn : TH.compactOff}
          data-tour="timeline-compact"
        />
        {parentIds.length > 0 && (
          <CollapseToggleButton
            isCollapsed={collapsedIds.size > 0}
            onToggle={() => collapsedIds.size > 0 ? setCollapsedIds(new Set()) : setCollapsedIds(new Set(parentIds))}
          />
        )}
        <ViewToggle
          checked={showCriticalPath}
          onChange={setShowCriticalPath}
          label="Chemin critique"
          icon={GitBranch}
          hint={showCriticalPath ? TH.criticalOn : TH.criticalOff}
          data-tour="timeline-critical"
        />
        <div data-tour="timeline-zoom" className="flex items-center gap-1 border rounded-md">
          {/* Échelle : boutons d'options (libellés de ZOOM_CONFIGS) ; liste déroulante sous md, faute de place */}
          <HelpHint text={TH.zoomLevel} className="hidden md:inline-flex">
            <div role="radiogroup" aria-label="Échelle" className="flex items-center">
              {ZOOM_ORDER.map((level) => (
                <button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={zoomLevel === level}
                  onClick={() => setZoomLevel(level)}
                  className={`h-8 px-2 text-xs font-medium whitespace-nowrap transition-colors ${zoomLevel === level ? 'bg-accent text-foreground font-semibold' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}
                >
                  {ZOOM_CONFIGS[level].label}
                </button>
              ))}
            </div>
          </HelpHint>
          <HelpHint text={TH.zoomLevel} className="md:hidden inline-flex">
            <select
              className="text-sm bg-transparent px-2 py-1 border-0 focus:ring-0 w-[120px] text-center"
              value={zoomLevel}
              onChange={(e) => setZoomLevel(e.target.value as ZoomLevel)}
              aria-label="Échelle"
            >
              {ZOOM_ORDER.map((level) => <option key={level} value={level}>{ZOOM_CONFIGS[level].label}</option>)}
            </select>
          </HelpHint>
        </div>
        <div className="flex-1" />
        <FitViewButton onClick={fitProject} disabled={!projectFit} hint={TH.fitProject} data-tour="timeline-fit" />
        <ViewHelpButton viewMode="timeline" onStartTour={onStartTour} pulse={pulseHelp} />
        <ExportDropdownButton
          groups={[
            { options: [
              { label: 'CSV (.csv)',    fieldsExport: { format: 'CSV', run: f => exportCSV(items, buildExportFilename(spaceName, 'timeline'), f) } },
              { label: 'Excel (.xlsx)', fieldsExport: { format: 'Excel', run: f => exportExcel(items, buildExportFilename(spaceName, 'timeline'), f) } },
            ]},
            { options: [
              { label: 'PDF — données (.pdf)', fieldsExport: { format: 'PDF', run: f => exportDataPDF(items, buildExportFilename(spaceName, 'timeline'), spaceName, f) } },
            ]},
            { options: [
              { label: 'PNG — vue (.png)', onClick: () => viewContainerRef.current ? exportContainerPNG(viewContainerRef.current, buildExportFilename(spaceName, 'timeline')) : Promise.resolve() },
            ]},
          ]}
        />
      </div>

      {/* Timeline content */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden" ref={containerRef}>
        <div>
          {/* Header */}
          <div className="sticky top-0 bg-background z-10 border-b" data-help-zone="timeline:dates">
            {/* Decade row (decade zoom) */}
            {showDecadeRow && (
              <div className="flex border-b">
                <div style={{ width: GANTT_LABEL_WIDTH }} className="flex-shrink-0 px-3 py-1 text-xs font-medium text-muted-foreground border-r bg-muted/50 sticky left-0 z-20">
                  Décennie
                </div>
                <div className="flex">
                  {decades.map((d, idx) => (
                    <div
                      key={`${d.decade}-${idx}`}
                      className="text-xs font-semibold text-center py-1 border-r bg-muted/30 overflow-hidden whitespace-nowrap"
                      style={{ width: d.days * dayWidth }}
                    >
                      {d.decade}–{d.decade + 9}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Year row (multiyear / decade zoom) */}
            {showYearRow && (
              <div className="flex border-b">
                <div style={{ width: GANTT_LABEL_WIDTH }} className="flex-shrink-0 px-3 py-1 text-xs font-medium text-muted-foreground border-r bg-muted/50 sticky left-0 z-20">
                  Année
                </div>
                <div className="flex">
                  {years.map((y, idx) => (
                    <div
                      key={`${y.year}-${idx}`}
                      className="text-xs font-semibold text-center py-1 border-r bg-muted/30 overflow-hidden whitespace-nowrap"
                      style={{ width: y.days.length * dayWidth }}
                    >
                      {y.year}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Quarter row (multiyear zoom) */}
            {showQuarterRow && (
              <div className="flex border-b">
                <div style={{ width: GANTT_LABEL_WIDTH }} className="flex-shrink-0 px-3 py-1 text-xs font-medium text-muted-foreground border-r bg-muted/50 sticky left-0 z-20">
                  Trimestre
                </div>
                <div className="flex">
                  {quarters.map((q, idx) => (
                    <div
                      key={`${q.year}-${q.quarter}-${idx}`}
                      className="text-xs font-medium text-center py-1 border-r bg-muted/30"
                      style={{ width: q.days.length * dayWidth }}
                    >
                      T{q.quarter}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Month row (for month/quarter/year zoom) */}
            {showMonthRow && (
              <div className="flex border-b">
                <div style={{ width: GANTT_LABEL_WIDTH }} className="flex-shrink-0 px-3 py-1 text-xs font-medium text-muted-foreground border-r bg-muted/50 sticky left-0 z-20">
                  Mois
                </div>
                <div className="flex">
                  {months.map((month, idx) => (
                    <div
                      key={`${month.year}-${month.month}-${idx}`}
                      className="text-xs font-medium text-center py-1 border-r bg-muted/30"
                      style={{ width: month.days.length * dayWidth }}
                    >
                      {month.name} {month.year}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Week row (for day/week/month zoom) */}
            {showWeekRow && (
              <div className="flex border-b">
                <div style={{ width: GANTT_LABEL_WIDTH }} className="flex-shrink-0 px-3 py-1 text-xs font-medium text-muted-foreground border-r bg-muted/50 sticky left-0 z-20">
                  Semaine
                </div>
                <div className="flex">
                  {weeks.map((week, idx) => (
                    <div
                      key={`${week.year}-${week.weekNum}-${idx}`}
                      className="text-xs font-medium text-center py-1 border-r bg-muted/30"
                      style={{ width: week.days.length * dayWidth }}
                    >
                      S{week.weekNum}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Days row */}
            <div className="flex">
              <div style={{ width: GANTT_LABEL_WIDTH }} className="flex-shrink-0 px-3 py-2 text-sm font-medium border-r bg-muted/50 sticky left-0 z-20">
                Élément
              </div>
              <div className="flex">
                {zoomConfig.showDayNumbers ? (
                  days.map((day, idx) => (
                    <div
                      key={idx}
                      className={`text-xs text-center border-r ${
                        isToday(day) ? 'bg-primary/20 font-bold' : isWeekend(day) ? 'bg-muted/50' : ''
                      } py-2`}
                      style={{ width: dayWidth }}
                    >
                      <div>{day.getDate()}</div>
                      {zoomConfig.showWeekdays && (
                        <div className="text-muted-foreground">
                          {day.toLocaleDateString('fr-FR', { weekday: 'narrow' })}
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  // quarter/year : cellule vide de la bonne largeur totale
                  <div style={{ width: visibleDays * dayWidth }} />
                )}
              </div>
            </div>
            {todayX !== null && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-red-500/80 pointer-events-none z-30"
                style={{ left: GANTT_LABEL_WIDTH + todayX - 1 }}
                aria-hidden
              />
            )}
          </div>

          {/* Items rows */}
          {flatItems.length === 0 ? (
            <EmptyHelp mode="timeline" title="Aucun élément daté" className="p-8" />
          ) : (<div className="relative" ref={timelineAreaRef} data-help-zone="timeline:lignes">
            <DndContext
              sensors={ganttSensors}
              collisionDetection={pointerWithin}
              onDragStart={handleGanttDragStart}
              onDragOver={handleGanttDragOver}
              onDragEnd={handleGanttDragEnd}
              onDragCancel={handleGanttDragCancel}
            >
            {flatRows.map((row) => {
              if (row.kind === 'header') {
                return (
                  <div
                    key={`header-${row.spaceId}-${flatRows.indexOf(row)}`}
                    className="flex border-b bg-muted/40 cursor-pointer hover:bg-muted/60 select-none"
                    style={{ height: HEADER_HEIGHT }}
                    onClick={() => toggleSpaceCollapse(row.spaceId)}
                  >
                    <div
                      className="px-2 flex items-center gap-1 text-xs font-semibold text-muted-foreground truncate"
                      style={{ width: GANTT_LABEL_WIDTH, flexShrink: 0 }}
                    >
                      {row.isCollapsed
                        ? <ChevronRight className="w-3 h-3 flex-shrink-0" />
                        : <ChevronDown className="w-3 h-3 flex-shrink-0" />}
                      {row.spaceName}
                    </div>
                    <div className="flex-1 border-l" />
                  </div>
                );
              }
              const { item, itemIndex } = row;
              const isPreview = dragPreview?.itemId === item.id;
              const derived = !isPreview ? effectiveDates.get(item.id) : undefined;
              const barStyle = rowBarStyle(item);
              const statusColor = getStatusColor(item.status, statuses);
              const hasChildren = item.children.length > 0;
              const isCollapsed = collapsedIds.has(item.id);
              const isHighlighted = matchesCriteria(highlightType, highlightStatus, item.type, item.status);
              const isDimmed = (highlightType && !matchesType(highlightType, item.type)) || (highlightStatus && !matchesStatus(highlightStatus, item.status)) || (searchMatchIds && !searchMatchIds.has(item.id));
              const isSearchMatch = !!(searchMatchIds && searchMatchIds.has(item.id));
              const isPortal = !!(currentSpaceId && item.spaceId && item.spaceId !== currentSpaceId);
              const portalSpaceName = isPortal ? portalSpaceNames.get(item.spaceId) : undefined;

              return (
                <div
                  key={item.id}
                  data-gantt-item-id={item.id}
                  className={`flex border-b hover:bg-muted/30 group h-10 relative ${
                    isHighlighted && highlightColor ? `${highlightColor.bg} border-l-2 ${highlightColor.border}` : ''
                  } ${isSearchMatch ? 'ring-2 ring-yellow-400 bg-yellow-50 dark:bg-yellow-950/30' : ''} ${isDimmed ? 'opacity-40' : ''} ${isPortal ? 'bg-muted/10' : ''}`}
                  onMouseEnter={() => setHoveredItem(item.id)}
                  onMouseLeave={() => setHoveredItem(null)}
                >
                  {/* Item label — extracted as component to allow useDraggable/useDroppable hooks */}
                  <TreeItemRow
                    stickyWidth={GANTT_LABEL_WIDTH}
                    showAssignee
                    item={item}
                    depth={item.depth}
                    hasChildren={hasChildren}
                    isCollapsed={isCollapsed}
                    isPortal={isPortal}
                    isOver={ganttOverId === item.id}
                    dropPosition={ganttDropPosition}
                    canEdit={canEdit}
                    onMove={onMove}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onUpdateStatus={onUpdateStatus}
                    onAddChild={onAddChild}
                    onMoveToSpace={onMoveToSpace}
                    onDuplicateToSpace={onDuplicateToSpace}
                    onConvertToSpace={onConvertToSpace}
                    onSelfAssign={onSelfAssign}
                    onMerge={onMerge}
                    onAbsorbChildren={onAbsorbChildren}
                    onSplitDescription={onSplitDescription}
                    onOpen={onOpen}
                    onOpenInNewTab={onOpenInNewTab}
                    toggleCollapse={toggleCollapse}
                    statusOptions={statusOptions}
                    canEditItem={canEditItem}
                  />

                  {/* Timeline bar area — clic droit : échéance au jour sous le curseur */}
                  <div
                    className="relative flex-1"
                    style={{ minHeight: 40 }}
                    onContextMenu={!derived ? (e) => handleLaneContextMenu(e, item) : undefined}
                    title={!derived && canEditDueDate(item) ? "Clic droit : poser l'échéance ici" : undefined}
                  >
                    {/* Grid lines — per-day (day/week/month), per-week (quarter), per-month (year) */}
                    <div className="absolute inset-0 flex">
                      {zoomConfig.showDayNumbers ? (
                        days.map((day, idx) => (
                          <div
                            key={idx}
                            className={`border-r ${isToday(day) ? 'bg-primary/10' : isWeekend(day) ? 'bg-muted/30' : ''}`}
                            style={{ width: dayWidth }}
                          />
                        ))
                      ) : zoomLevel === 'quarter' ? (
                        weeks.map((week, idx) => (
                          <div key={idx} className="border-r border-muted/50" style={{ width: week.days.length * dayWidth }} />
                        ))
                      ) : zoomLevel === 'decade' ? (
                        years.map((y, idx) => (
                          <div key={idx} className="border-r border-muted/50" style={{ width: y.days.length * dayWidth }} />
                        ))
                      ) : zoomLevel === 'multiyear' ? (
                        quarters.map((q, idx) => (
                          <div key={idx} className="border-r border-muted/50" style={{ width: q.days.length * dayWidth }} />
                        ))
                      ) : (
                        months.map((month, idx) => (
                          <div key={idx} className="border-r border-muted/50" style={{ width: month.days.length * dayWidth }} />
                        ))
                      )}
                    </div>

                    {/* Item bar */}
                    {barStyle && (
                      <div
                        {...(itemIndex === 0 ? { 'data-tour': 'timeline-bar' } : {})}
                        className={`absolute top-1 h-8 rounded transition-all group/bar hover:z-10 ${
                          derived
                            ? 'opacity-40 border-2 border-dashed border-muted-foreground/70 bg-muted-foreground/20'
                            : `${statusColor} ${barStyle.hasDate
                                ? isPortal ? 'border-2 border-dashed border-primary/30' : 'shadow-md border border-black/20'
                                : 'border-2 border-dashed border-gray-400 opacity-60'}`
                        } ${
                          !derived && (hoveredItem === item.id || dragging?.itemId === item.id
                            ? 'ring-2 ring-primary shadow-xl opacity-100'
                            : 'hover:shadow-lg hover:opacity-100')
                        } ${dragging?.itemId === item.id ? 'cursor-grabbing' : ''} ${
                          relationDrag && relationDragTargetId === item.id && item.id !== relationDrag.fromItemId
                            ? 'ring-2 ring-green-500 shadow-xl'
                            : ''
                        } ${criticalPathIds.has(item.id) ? 'ring-2 ring-red-500' : ''
                        } ${savedItemId === item.id ? 'ring-2 ring-green-400 shadow-green-200' : ''
                        } ${(() => { const v = (item as any).viewedAt; return (v === null || (v && new Date(item.updatedAt) > new Date(v))) ? 'animate-unseen-blink' : ''; })()}`}
                        style={{
                          left: barStyle.left + 1,
                          width: barStyle.width,
                        }}
                        title={derived
                          ? `${item.title}\n${formatDateShort(new Date(derived.start))} - ${formatDateShort(new Date(derived.end))} (étendue des enfants)${canEdit && onCascadeShift ? ' — glisser pour décaler le groupe' : ''}`
                          : barStyle.hasDate
                            ? `${item.title}${isPortal && portalSpaceName ? ` (${portalSpaceName})` : ''}\n${formatDateShort(new Date(item.startDate || item.dueDate!))} - ${item.endDate ? formatDateShort(new Date(item.endDate)) : "aujourd'hui"}`
                            : `${item.title}\n(Sans date - cliquer pour définir)`
                        }
                      >
                        {/* Left resize handle — arrow pointing left, outside bar */}
                        {!derived && canEdit && onUpdateDates && (
                          <div
                            className="absolute -left-5 top-1/2 -translate-y-1/2 cursor-ew-resize opacity-0 group-hover/bar:opacity-80 hover:!opacity-100 transition-opacity z-20"
                            onMouseDown={(e) => handleDragStart(
                              e,
                              item.id,
                              'start',
                              displayedBarDates(item).start
                            )}
                            title="Ajuster la date de début"
                          >
                            <svg width="14" height="20" viewBox="0 0 14 20" className="text-primary drop-shadow-sm">
                              <path d="M12 2 L2 10 L12 18" fill="currentColor" opacity="0.7" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
                            </svg>
                          </div>
                        )}

                        {/* Content - clickable. Barre pointillée (derived) : glisser = décaler le groupe */}
                        {(
                          <div
                            className={`h-full flex items-center px-1 min-w-0 ${derived && canEdit && onCascadeShift ? 'cursor-grab' : 'cursor-pointer'}`}
                            onMouseDown={(e) => handleBodyMouseDown(e, item.id, derived)}
                            onClick={() => {
                              if (dragMovedRef.current) { dragMovedRef.current = false; return; }
                              onEdit(item.id);
                            }}
                          >
                            {barStyle.width > 50 && (
                              <span className="text-xs truncate font-semibold">
                                {item.title}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Right resize handle — arrow pointing right, outside bar */}
                        {!derived && canEdit && onUpdateDates && (
                          <div
                            className="absolute -right-5 top-1/2 -translate-y-1/2 cursor-ew-resize opacity-0 group-hover/bar:opacity-80 hover:!opacity-100 transition-opacity z-20"
                            onMouseDown={(e) => handleDragStart(
                              e,
                              item.id,
                              'end',
                              displayedBarDates(item).end
                            )}
                            title="Ajuster la date de fin"
                          >
                            <svg width="14" height="20" viewBox="0 0 14 20" className="text-primary drop-shadow-sm">
                              <path d="M2 2 L12 10 L2 18" fill="currentColor" opacity="0.7" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
                            </svg>
                          </div>
                        )}

                        {/* Relation connector handle — center of bar */}
                        {canEdit && onCreateRelation && (
                          <div
                            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-primary border-2 border-white shadow-md cursor-crosshair opacity-0 group-hover/bar:opacity-80 hover:!opacity-100 transition-all z-20 flex items-center justify-center"
                            onMouseDown={(e) => handleRelationDragStart(e, item.id, barStyle.left + 1, barStyle.width)}
                            title="Glisser vers un élément pour créer une liaison"
                          >
                            <div className="w-2 h-2 rounded-full bg-white" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Due date marker (red diamond) */}
                    {item.dueDate && (() => {
                      const dueDateObj = dueDrag?.itemId === item.id ? dueDrag.day : startOfDay(new Date(item.dueDate));
                      const dueEditable = !derived && canEditDueDate(item);
                      const dueOffset = differenceInDays(dueDateObj, visibleStartDate);
                      // Only render if visible
                      if (dueOffset < -1 || dueOffset > visibleDays + 1) return null;
                      const dueX = dueOffset * dayWidth + dayWidth / 2;
                      const barEnd = barStyle ? barStyle.left + 1 + barStyle.width : null;
                      return (
                        <>
                          {/* Arrow line from bar end to due date marker */}
                          {barEnd !== null && Math.abs(dueX - barEnd) > 10 && (
                            <svg
                              className="absolute top-0 left-0 w-full h-full pointer-events-none"
                              style={{ overflow: 'visible' }}
                            >
                              <line
                                x1={barEnd}
                                y1={20}
                                x2={dueX}
                                y2={20}
                                stroke="hsl(var(--destructive))"
                                strokeWidth={1.5}
                                strokeDasharray="4 2"
                                opacity={0.6}
                              />
                              {/* Small arrowhead */}
                              <polygon
                                points={dueX > barEnd
                                  ? `${dueX - 5},${17} ${dueX},${20} ${dueX - 5},${23}`
                                  : `${dueX + 5},${17} ${dueX},${20} ${dueX + 5},${23}`
                                }
                                fill="hsl(var(--destructive))"
                                opacity={0.6}
                              />
                            </svg>
                          )}
                          {/* Diamond marker — éditable : glisser = déplacer, clic droit = supprimer.
                              Zone de prise 16px × hauteur de ligne autour du losange de 12px. */}
                          <div
                            className={`absolute top-0 z-10 flex justify-center pt-1 ${dueEditable
                              ? `pointer-events-auto ${dueDrag?.itemId === item.id ? 'cursor-grabbing' : 'cursor-grab'}`
                              : 'pointer-events-none'}`}
                            style={{ left: dueX - 8, width: 16, height: ROW_HEIGHT }}
                            title={dueEditable
                              ? `Échéance : ${formatDateShort(dueDateObj)} — glisser pour déplacer · clic droit pour supprimer`
                              : `Échéance : ${formatDateShort(dueDateObj)}`}
                            onMouseDown={dueEditable ? (e) => handleDueMouseDown(e, item) : undefined}
                            onContextMenu={dueEditable ? (e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              // Sur écran tactile, cet événement vient d'un appui long : il ne doit pas effacer l'échéance
                              if (!isTouchDevice()) commitDueDate(item.id, null);
                            } : undefined}
                          >
                            <svg width="12" height="32" viewBox="0 0 12 32">
                              {/* Vertical line */}
                              <line x1="6" y1="0" x2="6" y2="32" stroke="hsl(var(--destructive))" strokeWidth="1.5" opacity="0.5" />
                              {/* Diamond */}
                              <polygon points="6,4 10,10 6,16 2,10" fill="hsl(var(--destructive))" opacity="0.8" />
                            </svg>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>
              );
            })}

            {/* Ligne « aujourd'hui » — tous les zooms, sous les barres survolées mais au-dessus de la grille */}
            {todayX !== null && (
              <div
                data-testid="gantt-today-line"
                className="absolute top-0 bottom-0 w-0.5 bg-red-500/60 pointer-events-none z-[5]"
                style={{ left: GANTT_LABEL_WIDTH + todayX - 1 }}
                aria-hidden
              />
            )}

            {/* Dependency arrows SVG overlay */}
            {dependencyArrows.length > 0 && (
              <svg
                className="absolute top-0"
                style={{ left: GANTT_LABEL_WIDTH, width: visibleDays * dayWidth, height: flatRows.reduce((acc, r) => acc + (r.kind === 'header' ? HEADER_HEIGHT : ROW_HEIGHT), 0), pointerEvents: 'none' }}
              >
                <defs>
                  {/* Un marqueur par type officiel + un gris pour un type hors liste (source unique relationTypes) */}
                  {[...RELATION_TYPE_LIST, getRelationMeta(null)].map((m) => (
                    <marker key={m.id} id={`arrowhead-${isOfficialRelationType(m.id) ? m.id : 'unknown'}`} markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto"><polygon points="0 0, 8 3, 0 6" fill={m.hex} opacity="0.8" /></marker>
                  ))}
                </defs>
                {dependencyArrows.map((arrow, idx) => {
                  const meta = getRelationMeta(arrow.type);
                  const color = meta.hex;
                  const markerId = `arrowhead-${isOfficialRelationType(arrow.type) ? arrow.type : 'unknown'}`;
                  const relLabel = meta.label;

                  const dx = arrow.toX - arrow.fromX;
                  const dy = arrow.toY - arrow.fromY;
                  const gap = 16; // horizontal offset before turning
                  const rowH = 40;

                  // Route horizontal segments at row boundaries (between rows) to avoid overlapping bars
                  // fromY and toY are at row centers; midY goes to the nearest row edge
                  const fromRowEdge = dy > 0 ? arrow.fromY + rowH / 2 + 2 : arrow.fromY - rowH / 2 - 2;

                  let path: string;
                  if (Math.abs(dy) < 2) {
                    // Same row — straight line
                    path = `M ${arrow.fromX} ${arrow.fromY} H ${arrow.toX}`;
                  } else if (dx >= gap * 2) {
                    // Forward: right → down at row edge → across → down to target → right
                    const midX = arrow.fromX + dx / 2;
                    path = `M ${arrow.fromX} ${arrow.fromY} H ${midX} V ${arrow.toY} H ${arrow.toX}`;
                  } else {
                    // Backward or short forward: route through row edges
                    const exitX = arrow.fromX + gap;
                    const entryX = arrow.toX - gap;
                    const midY = fromRowEdge;
                    path = `M ${arrow.fromX} ${arrow.fromY} H ${exitX} V ${midY} H ${entryX} V ${arrow.toY} H ${arrow.toX}`;
                  }

                  return (
                    <g key={idx}>
                      {/* Visible arrow */}
                      <path
                        d={path}
                        fill="none"
                        stroke={color}
                        strokeWidth={1.5}
                        strokeOpacity={0.6}
                        markerEnd={`url(#${markerId})`}
                      />
                      {/* Invisible wider clickable path */}
                      {canEdit && (onDeleteRelation || onUpdateRelation) && (
                        <path
                          d={path}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={12}
                          style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                          onClick={() => {
                            const sourceItem = flatItems.find(i => i.id === arrow.fromItemId);
                            const targetItem = flatItems.find(i => i.id === arrow.toItemId);
                            setEditingRelation({
                              relationId: arrow.relationId,
                              fromItemId: arrow.fromItemId,
                              toItemId: arrow.toItemId,
                              type: arrow.type,
                              label: '',
                              sourceName: sourceItem?.title || '',
                              targetName: targetItem?.title || '',
                            });
                          }}
                        >
                          <title>{`${relLabel} - Cliquer pour modifier`}</title>
                        </path>
                      )}
                      {arrow.label && (
                        <RelationCommentIconSvg
                          x={(arrow.fromX + arrow.toX) / 2}
                          y={(arrow.fromY + arrow.toY) / 2}
                          label={arrow.label}
                          relationType={arrow.type}
                          fromTitle={arrow.fromTitle}
                          toTitle={arrow.toTitle}
                        />
                      )}
                    </g>
                  );
                })}
              </svg>
            )}

            {/* Temporary relation drag line */}
            {relationDrag && (
              <svg
                className="absolute top-0 pointer-events-none z-20"
                style={{ left: GANTT_LABEL_WIDTH, width: visibleDays * dayWidth, height: flatRows.reduce((acc, r) => acc + (r.kind === 'header' ? HEADER_HEIGHT : ROW_HEIGHT), 0) }}
              >
                <line
                  x1={relationDrag.fromX}
                  y1={relationDrag.fromY}
                  x2={relationDrag.currentX}
                  y2={relationDrag.currentY}
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  strokeDasharray="6 3"
                  opacity={0.8}
                />
                <circle
                  cx={relationDrag.fromX}
                  cy={relationDrag.fromY}
                  r={4}
                  fill="hsl(var(--primary))"
                />
                {/* Target indicator */}
                {relationDragTargetId && relationDragTargetId !== relationDrag.fromItemId && (
                  <circle
                    cx={relationDrag.currentX}
                    cy={relationDrag.currentY}
                    r={6}
                    fill="none"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    opacity={0.8}
                  />
                )}
              </svg>
            )}
            {ganttActiveId && (
              <RootDropZone isOver={ganttOverId === 'root'} />
            )}
            <DragOverlay dropAnimation={null}>
              {ganttActiveId ? (
                <div className="flex items-center gap-2 px-3 py-2 bg-card border-2 border-primary rounded-md shadow-xl max-w-xs text-sm font-medium">
                  {flatItems.find(i => i.id === ganttActiveId)?.title ?? ganttActiveId}
                </div>
              ) : null}
            </DragOverlay>
            </DndContext>
          </div>)}
        </div>
      </div>

      {/* Scrollbar horizontale de navigation temporelle */}
      <div className="flex-shrink-0 px-4 py-1.5 border-t border-border bg-background">
        <input
          type="range"
          min={0}
          max={SCROLL_RANGE_DAYS}
          value={scrollValue}
          onChange={handleScrollbarChange}
          className="gantt-scrollbar"
          style={{ '--thumb-width': `${thumbPercent}%` } as React.CSSProperties}
          aria-label="Navigation temporelle"
        />
      </div>

      {/* Relation type selection modal */}
      {pendingConnection && (
        <RelationCreateDialog
          source={{ title: pendingSourceItem?.title ?? '', status: pendingSourceItem?.status }}
          target={{ title: pendingTargetItem?.title ?? '', status: pendingTargetItem?.status }}
          statusOptions={statuses}
          onSelect={handleRelationTypeSelect}
          onCancel={() => setPendingConnection(null)}
        />
      )}
      {pendingCascade && (() => {
        const anchorItem = items.find(i => i.id === pendingCascade.itemId);
        return (
          <CascadeShiftConfirmModal
            anchorTitle={anchorItem?.title || ''}
            deltaDays={pendingCascade.deltaDays}
            dependents={pendingCascade.dependents}
            descendants={pendingCascade.descendants}
            onConfirm={(includeDescendants) => applyTimelineCascade(includeDescendants)}
            onCancel={skipTimelineCascade}
            anchorWithoutDates={pendingCascade.anchorWithoutDates}
          />
        );
      })()}

      {/* Edit relation dialog */}
      {editingRelation && (
        <RelationEditDialog
          source={{ title: editingRelation.sourceName, status: items.find(i => i.id === editingRelation.fromItemId)?.status }}
          target={{ title: editingRelation.targetName, status: items.find(i => i.id === editingRelation.toItemId)?.status }}
          statusOptions={statuses}
          type={editingRelation.type}
          label={editingRelation.label}
          onSave={onUpdateRelation ? (type, label) => {
            onUpdateRelation(editingRelation.fromItemId, editingRelation.relationId, { type, label: label || null });
            setEditingRelation(null);
          } : undefined}
          onDelete={onDeleteRelation ? () => {
            onDeleteRelation(editingRelation.fromItemId, editingRelation.relationId);
            setEditingRelation(null);
          } : undefined}
          onCancel={() => setEditingRelation(null)}
        />
      )}
    </div>
  );
}
