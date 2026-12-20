/**
 * Page principale d'un espace (vues : liste, kanban, timeline, mindmap, etc.).
 * Vue d'ouverture (openingView, lib/spaceDefaultView.ts) : ?view= > vue en cours si l'espace précédent était dans la
 * même communauté (2026-11-13) > vue de l'espace > vue du contexte de sa communauté > Liste — attend le chargement
 * de la communauté avant de choisir. Plus de vue « overview »
 * (supprimée le 2026-11-13) : la présentation est la page SpaceOverviewPage, bouton « Présentation » de la barre.
 * Vue Process (élément Process, 2026-11-21) : sans ?process=, liste des process de l'espace (ProcessesView,
 * « Nouveau process » / « Nouveau schéma » crée un élément PROCESS ou SCHEMA — types à canevas, isCanvasType — et ouvre sa fiche) ; avec ?process=<id>, son canevas (ProcessView) :
 * éléments de l'espace courant pour le panneau, onCreateNote (double-clic = élément vide + fiche ; « Texte » du
 * panneau = onCreateNote(titre), élément nommé sans fiche), onOpenItem (fiche ici,
 * nouvel onglet pour un élément d'un autre espace). Le paramètre tombe quand on quitte la vue Process.
 * Clic sur un élément Process dans une autre vue : son canevas (processPageUrl).
 * Vue d'ensemble ('spaceDashboard', 2026-12-18) : DashboardView, synthèse lecture seule des éléments filtrés.
 * Glisser un élément vers un autre espace : CrossSpaceDropDialog (Déplacer par défaut ou Dupliquer, 2026-12-09).
 * Tableau croisé (2026-11-27) : filtre de données, plus de mise en évidence — il reçoit itemsData (types / statuts
 * filtrés par l'API) passé par filterBySearch, et ses comptes portent sur la sélection.
 * Éclater / Absorber (2026-11-26) : ItemPartsPickModal, ouverte par actions.pendingParts, choix partie par partie.
 * Vues plein cadre (canevas, Gantt, PERT, Process…) : listées dans les 3 conteneurs (h-full / overflow-hidden) —
 * une vue graphique absente de ces listes prend la hauteur de son contenu.
 * Sauvegarde en continu l'URL courante (espace + item ouvert) dans spok_last_location
 * (sessionStorage, par onglet) pour permettre la reprise après expiration de session.
 * UnderItemMoveModal (2026-11-15) : confirmation du dépôt MindMap sous un élément d'un autre espace quand des relations
 * seraient coupées (actions.pendingUnderItemMove).
 * Clic sur un élément dans une vue (openItemFromView) : sa fiche, sauf un article, qui s'ouvre sur sa page de lecture
 * (décision Thomas 2026-11-06) ; le menu ⋮ reste le chemin vers sa fiche. Création et ?item= ouvrent toujours la fiche.
 * ?item=<id>[&mode=lecture] ouvre la modale de l'item (menu Lire / Modifier, liens partagés) — itemOpenMode.ts.
 * Le paramètre quitte aussitôt l'adresse : l'élément ouvert est publié dans useOpenItemStore (titre de l'onglet, Layout).
 * Séances live (useLiveSession, sans flux — le flux et la fenêtre en direct sont dans LiveSessionHost/App.tsx) :
 * ouvrir un espace de séance en fait la séance active (setActive) et affiche LiveSessionBar, passé à SpaceToolbar
 * (liveSessionBarSlot → 3e ligne de la toolbar) ;
 * les copies verrouillées (lockedAt) ne sont pas éditables hors mode admin (canEditItem : OWNER, auteur ou assigné). Dans un espace de communauté
 * qui n'est pas une séance, le bouton « Séances » (ParentSessionsButton) est passé à SpaceToolbar, pour un connecté seulement.
 * « Résumer avec l'IA » (AiSummaryButton, 2026-12-02) : passé à SpaceToolbar (aiSummarySlot), pour un connecté seulement.
 * Espace non chargeable (401/403/404, sans nouvelle tentative) : écran SpaceUnavailable à la place de la barre et de la
 * vue — « Se connecter » pour un visiteur, « Accueil » sinon (2026-10-28).
 * Lecture seule (canEdit faux : VIEWER, visiteur) : toutes les vues restent proposées (décision Thomas 2026-11-06) ;
 * passer canEdit à chaque vue qui peut écrire — c'est elle qui masque ses actions.
 * Filtre Tags de la barre (tagFilter, 2026-11-11) : appliqué ici seulement — en Filtre par filterBySearch (élément
 * gardé s'il porte l'un des tags cochés), en Aperçu par searchMatchIds (correspond à la recherche ET aux tags) que
 * toutes les vues estompent déjà ; aucune vue ne compare les tags elle-même. Tags proposés : ['tags', spaceId].
 * Filtres Assignés et Priorités (2026-12-02) : même chemin que les tags (matchesTextAndTags) ; assignés proposés =
 * ceux présents dans l'espace (assigneeOptions). Recherche : titre, description, contenus et références externes
 * (matchesSearchText, lib/itemHighlight.ts).
 * Vue Tags (TagsView, 2026-11-11) : vue en Filtre (isFlatView), reçoit tagOptions, actions.handleSetTags et handleBulkTags,
 * et handleCreateTag (champ « Nouveau tag », tag de l'espace, 2026-11-13).
 * Vue Bugs retirée (2026-11-11) : une vue inconnue (?view=, vue mémorisée, vue de l'espace) ouvre la Liste (knownViewOr).
 * Graphe et Relations : « Tout voir » (FitViewButton) dans leur barre, compteur fitRequest transmis à la vue (2026-12-04).
 */
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  pointerWithin,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  DragOverEvent,
} from '@dnd-kit/core';
import {
  FileText,
  FolderKanban,
  ExternalLink,
  FolderInput,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { spacesApi, itemsApi, communitiesApi, tagsApi, ApiError } from '../lib/api';
import { matchesTags, matchesAssignees, matchesPriorities, matchesSearchText, assigneeOptions } from '../lib/itemHighlight';
import { useTreeDropPosition } from '../lib/useTreeDropPosition';
import { SpaceUnavailable } from '../components/SpaceUnavailable';
import type { Item, ItemType } from '@spok/shared';
import { buildStatusColorMap, buildStatusLabelMap, isCanvasType } from '@spok/shared';
import { useReferentiels } from '../hooks/useReferentiels';
import { useViewOnboarding } from '../hooks/useOnboarding';
import { useSpaces } from '../hooks/useSpaces';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { useAdminMode } from '../components/DevDbStatus';
import { ItemEditModal } from '../components/ItemEditModal';
import { useViewModeStore, type ViewMode } from '../stores/viewMode';
import { useSpaceStore } from '../stores/space';
import { useOpenItemStore } from '../stores/openItem';
import { ListView } from '../components/views/ListView';
import { KanbanView } from '../components/views/KanbanView';
import { TypesView } from '../components/views/TypesView';
import { TimelineView } from '../components/views/TimelineView';

import { MindMapView } from '../components/views/MindMapView';
import { PlanningView } from '../components/views/PlanningView';
import { CalendarView } from '../components/views/CalendarView';
import { ChronologyView } from '../components/views/ChronologyView';
import { MoveToSpaceModal } from '../components/MoveToSpaceModal';
import { CrossSpaceDropDialog } from '../components/CrossSpaceDropDialog';
import { DuplicateToSpaceModal } from '../components/DuplicateToSpaceModal';
import { InsertTemplateModal } from '../components/InsertTemplateModal';
import { GraphView } from '../components/views/GraphView';
import { TextView } from '../components/views/TextView';
import { ThreadView } from '../components/views/ThreadView';
import { SunburstView } from '../components/views/SunburstView';
import { RelationsMapView } from '../components/views/RelationsMapView';
import { BubbleView } from '../components/views/BubbleView';
import { RadialTreeView } from '../components/views/RadialTreeView';
import { TreemapView } from '../components/views/TreemapView';
import { BurndownView } from '../components/views/BurndownView';
import { CfdView } from '../components/views/CfdView';
import { ChordView } from '../components/views/ChordView';
import { CrossTableView } from '../components/views/CrossTableView';
import { HeatmapView } from '../components/views/HeatmapView';
import { EgoNetworkView } from '../components/views/EgoNetworkView';
import { LoupeView } from '../components/views/LoupeView';
import { MembersKanbanView } from '../components/views/MembersKanbanView';
import { PriorityView } from '../components/views/PriorityView';
import { DashboardView } from '../components/views/DashboardView';
import { ImagesView } from '../components/views/ImagesView';
import { LinksView } from '../components/views/LinksView';
import { ArticlesView } from '../components/views/ArticlesView';
import { ProcessesView } from '../components/views/ProcessesView';
import type { CanvasItem } from '../components/views/process-utils';
import { ContentsView } from '../components/views/ContentsView';
import { DocumentsView } from '../components/views/DocumentsView';
import { TagsView } from '../components/views/TagsView';
import { TodoView } from '../components/views/TodoView';
import { PertView } from '../components/views/PertView';
import { ProcessView } from '../components/views/ProcessView';
import { RecentChangesView } from '../components/views/RecentChangesView';
import { DeleteConfirmModal } from '../components/DeleteConfirmModal';
import { StatusPropagationModal } from '../components/StatusPropagationModal';
import { ConvertToSpaceModal } from '../components/ConvertToSpaceModal';
import { ItemPartsPickModal } from '../components/ItemPartsPickModal';
import { MergeItemModal } from '../components/MergeItemModal';

import { TYPE_ICONS, getTypeColor } from '../constants/ui';
import { articleReturnState, isComposing, itemUrl, parseItemMode, processPageUrl, ITEM_MODE_PARAM, type ItemOpenMode } from '../lib/itemOpenMode';

// Extracted components and hooks
import { TreeItem, RootDropZone } from './space-tree-view';
import { useSpaceActions } from './useSpaceActions';
import { type TreeSort, applyTreeSort } from '../lib/treeSort';
import { SpaceToolbar } from './SpaceToolbar';
import { useLiveSession } from '../hooks/useLiveSession';
import { LiveSessionBar } from '../components/live/LiveSessionBar';
import { ParentSessionsButton } from '../components/live/ParentSessionsButton';
import { AiSummaryButton } from '../components/AiSummaryButton';
import { useActiveLiveSessionStore } from '../stores/activeLiveSession';
import { ViewHelpButton } from '../components/ViewHelpButton';
import { FitViewButton } from '../components/ui/FitViewButton';
import { help as graphHelp } from '../components/views/help/graph.help';
import { help as relationsHelp } from '../components/views/help/relations.help';
import { SpaceExportButton } from '../components/SpaceExportButton';
import { useAuthStore } from '../stores/auth';
import { recordSpaceVisit } from '../hooks/useRecentSpaces';
import { useMenuItems } from '../hooks/useMenuItems';
import { EmptyHelp } from '../help/EmptyHelp';
import { CollapseToggleButton } from '../components/ui/CollapseToggleButton';
import { getLastOpenedCommunityId, openingView, setLastOpenedCommunityId } from '../lib/spaceDefaultView';

export function SpacePage() {
  const { spaceId } = useParams<{ spaceId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { mode: viewMode, setMode } = useViewModeStore();
  const { spaceViews } = useMenuItems();
  const { user } = useAuthStore();



  // --- UI state ---
  const [expandedItems, setExpandedItems] = useState<Set<string>>(() => {
    try {
      const stored = sessionStorage.getItem(`spok_expanded_${spaceId}`);
      if (stored) return new Set<string>(JSON.parse(stored));
    } catch {}
    return new Set<string>();
  });
  useEffect(() => {
    if (!spaceId) return;
    try { sessionStorage.setItem(`spok_expanded_${spaceId}`, JSON.stringify([...expandedItems])); } catch {}
  }, [spaceId, expandedItems]);
  // Choix multiple (2026-11-05) : liste vide = tous
  const [filter, setFilter] = useState<ItemType[]>([]);
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [assigneeFilter, setAssigneeFilter] = useState<string[]>([]);
  const [priorityFilter, setPriorityFilter] = useState<string[]>([]);
  const [treeSort, setTreeSort] = useState<TreeSort>(() => {
    const saved = spaceId ? sessionStorage.getItem(`space-treeSort-${spaceId}`) : null;
    return (saved as TreeSort | null) ?? 'manual';
  });
  useEffect(() => {
    if (spaceId) sessionStorage.setItem(`space-treeSort-${spaceId}`, treeSort);
  }, [spaceId, treeSort]);
  const viewContainerRef = useRef<HTMLDivElement>(null);
  const viewReadyRef = useRef(false); // true once defaultView has been applied for current space
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  // Mode demandé pour la modale (menu Lire / Modifier via ?mode) ; remis à « défaut » à la fermeture
  const [itemOpenMode, setItemOpenMode] = useState<ItemOpenMode | undefined>(undefined);
  const [moveItemId, setMoveItemId] = useState<string | null>(null);
  const [duplicateItemId, setDuplicateItemId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
const { startViewTour, pulseHelp } = useViewOnboarding(viewMode);
  // « Tout voir » des vues Graphe et Relations : bouton dans leur barre (ci-dessous), cadrage fait par la vue (fitRequest)
  const [fitRequest, setFitRequest] = useState(0);
  const { includeChildrenSpaceIds } = useSpaceStore();
  const adminMode = useAdminMode(); // mode admin = droits OWNER (space.role renvoyé 'OWNER' par l'API)


  useEffect(() => {
    if (spaceId) recordSpaceVisit(spaceId);
  }, [spaceId]);

  // --- Queries ---
  const { data: space, isError: spaceUnavailable } = useQuery({
    queryKey: ['space', spaceId],
    queryFn: () => spacesApi.get(spaceId!),
    enabled: !!spaceId,
    // Refus (401/403/404) : pas de nouvelle tentative, l'écran « espace inaccessible » s'affiche tout de suite
    retry: (count, err) => !(err instanceof ApiError && [401, 403, 404].includes(err.statusCode)) && count < 3,
  });

  const canEdit = !!user && !!space?.role && space.role !== 'VIEWER';

  // Modifier / supprimer / déplacer depuis les menus des vues : OWNER, ou auteur, ou assigné
  // (règle assignee-can-manage-item, alignée sur l'API — utils/itemOwnership.ts)
  const canEditItem = useCallback((item: { createdById?: string; assignedToId?: string | null; lockedAt?: string | null }) => {
    if (!canEdit) return false;
    if (item.lockedAt && !adminMode) return false; // copie de séance : contenu verrouillé (organisation via DnD/tags reste possible) ; mode admin : modifiable (2026-12-15)
    if (space?.role === 'OWNER') return true;
    return !!user?.id && (item.createdById === user.id || item.assignedToId === user.id);
  }, [canEdit, space?.role, user?.id, adminMode]);

  // --- Séances live ---
  const live = useLiveSession(spaceId);
  const setActiveLiveSpace = useActiveLiveSessionStore((s) => s.setActive);
  useEffect(() => {
    if (live.isLiveSpace && spaceId) setActiveLiveSpace(spaceId);
  }, [live.isLiveSpace, spaceId, setActiveLiveSpace]);
  const { data: liveParentMembers = [] } = useQuery({
    queryKey: ['space-members', live.state?.session.parentSpaceId],
    queryFn: () => spacesApi.getMembers(live.state!.session.parentSpaceId),
    enabled: live.state?.myRole === 'HOST',
  });
  const { data: spaceCommunity, isLoading: spaceCommunityLoading } = useQuery({
    queryKey: ['community', space?.communityId],
    queryFn: () => communitiesApi.get(space!.communityId!),
    enabled: !!space?.communityId && !live.isLiveSpace,
  });

  // Reset viewReady when navigating to a new space (must run before defaultView effect)
  useEffect(() => {
    viewReadyRef.current = false;
  }, [spaceId]);

  // Vue à l'ouverture — priorité : URL ?view= > vue en cours si même communauté que l'espace précédent >
  // defaultView espace > vue du contexte de la communauté > list (openingView, 2026-11-13)
  useEffect(() => {
    if (!space || space.id !== spaceId) return;
    if (spaceCommunityLoading) return; // contexte de la communauté pas encore connu : attendre plutôt qu'ouvrir en Liste
    const urlView = searchParams.get('view');
    // Vue gardée d'un espace à l'autre dans la même communauté, vue d'ouverture sinon (openingView, 2026-11-13) ;
    // vue retirée (ex. « bugs ») : la Liste
    const communityId = space.communityId ?? null;
    const targetMode = openingView({
      urlView,
      currentView: viewMode,
      previousCommunityId: getLastOpenedCommunityId(),
      communityId,
      defaultView: space.defaultView,
      communityContext: spaceCommunity?.context,
    }) as Parameters<typeof setMode>[0];
    setLastOpenedCommunityId(communityId);
    setMode(targetMode);
    viewReadyRef.current = true;
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('view', targetMode);
      return next;
    }, { replace: true });
  }, [spaceId, space?.id, space?.defaultView, spaceCommunityLoading, spaceCommunity?.context, setMode, setSearchParams]);
  // Note: searchParams lu à l'exécution de l'effet, pas en dep (évite boucle)

  // Sync viewMode → URL lors des changements de vue par l'utilisateur
  useEffect(() => {
    if (!spaceId || !viewMode || !viewReadyRef.current) return;
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('view', viewMode);
      // Canevas d'un process ouvert : seulement dans la vue Process
      if (viewMode !== 'process') next.delete('process');
      return next;
    }, { replace: true });
  }, [viewMode, spaceId, setSearchParams]);

  const { data: referentielsData } = useReferentiels(spaceId!);
  const referentiels = referentielsData?.referentiels;

  const statusColorMap = useMemo(
    () => buildStatusColorMap(referentiels?.statuses),
    [referentiels],
  );
  const statusLabelMap = useMemo(
    () => buildStatusLabelMap(referentiels?.statuses),
    [referentiels],
  );

  const { data: communitySpaces } = useSpaces(space?.communityId || undefined);

  const checkedDescendantIds = useMemo((): string[] => {
    if (!spaceId || includeChildrenSpaceIds.size === 0 || !communitySpaces) return [];
    const descendants = new Set<string>();
    const queue = [spaceId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const s of communitySpaces) {
        if (s.parentId === current && !descendants.has(s.id)) {
          descendants.add(s.id);
          queue.push(s.id);
        }
      }
    }
    return [...includeChildrenSpaceIds].filter(id => descendants.has(id));
  }, [spaceId, includeChildrenSpaceIds, communitySpaces]);

  // View mode categorization
  const isTreeView = viewMode === 'mindmap' || viewMode === 'tree' || viewMode === 'timeline' || viewMode === 'text' || viewMode === 'pert' || viewMode === 'process';
  const isFlatView = viewMode === 'kanban' || viewMode === 'tags' || viewMode === 'types' || viewMode === 'list' || viewMode === 'planning' || viewMode === 'calendar' || viewMode === 'chronology' || viewMode === 'bubble' || viewMode === 'radialTree' || viewMode === 'treemap' || viewMode === 'burndown' || viewMode === 'cfd' || viewMode === 'chord' || viewMode === 'crossTable' || viewMode === 'heatmap' || viewMode === 'ego' || viewMode === 'loupe' ||viewMode === 'members' || viewMode === 'priority' || viewMode === 'images' || viewMode === 'links' || viewMode === 'documents' || viewMode === 'contents' || viewMode === 'articles' || viewMode === 'todo';
  const isHighlightMode = isTreeView || viewMode === 'planning' || viewMode === 'calendar' || viewMode === 'chronology' || viewMode === 'graph' || viewMode === 'sunburst' || viewMode === 'relations' || viewMode === 'bubble' || viewMode === 'radialTree' || viewMode === 'treemap' || viewMode === 'heatmap' || viewMode === 'ego' || viewMode === 'loupe';
  const activeTypeFilter = filter.length > 0 ? filter : undefined;
  const activeStatusFilter = statusFilter.length > 0 ? statusFilter : undefined;

  // Couleur de mise en évidence : seulement pour un choix unique ; avec plusieurs choix, les autres éléments sont juste estompés
  const highlightColor = useMemo(() => {
    if (activeTypeFilter) {
      if (activeTypeFilter.length > 1) return undefined;
      const tc = getTypeColor(activeTypeFilter[0], referentiels?.typeLabels);
      return { border: tc.color, bg: tc.bgHover };
    }
    if (activeStatusFilter?.length === 1) {
      const statuses = referentiels?.statuses || [];
      const s = statuses.find((st: any) => st.id === activeStatusFilter[0]);
      if (s) {
        const parts = s.borderColor.split(' ');
        return { border: parts[0] || '', bg: parts[1] || '' };
      }
    }
    return undefined;
  }, [activeTypeFilter, activeStatusFilter, referentiels]);

  const { data: itemsData, isLoading: itemsLoading } = useQuery({
    queryKey: ['items', spaceId, isTreeView ? 'ALL' : filter, statusFilter, viewMode, checkedDescendantIds],
    queryFn: () =>
      itemsApi.list(spaceId!, {
        type: activeTypeFilter && !isHighlightMode ? activeTypeFilter.join(',') : undefined,
        status: activeStatusFilter && !isHighlightMode ? activeStatusFilter.map((s) => (s === 'undefined' ? 'none' : s)).join(',') : undefined,
        parentId: !activeTypeFilter && !activeStatusFilter && !isFlatView && !isTreeView ? null : undefined,
        additionalSpaceIds: checkedDescendantIds.length > 0 ? checkedDescendantIds : undefined,
        pageSize: 5000,
      }),
    enabled: !!spaceId,
  });

  const rootItems = useMemo(() => {
    if (!itemsData?.data) return [];
    return itemsData.data.filter((item: Item) => !item.parentId && item.spaceId === spaceId);
  }, [itemsData?.data, spaceId]);

  const navigate = useNavigate();
  const location = useLocation();
  // Clic sur un élément dans une vue : sa fiche. Article et Process s'ouvrent en « Lire » (blocs, canevas en
  // consultation) dans la fiche, la vue et sa barre restant derrière (décision Thomas 2026-11-26).
  const openItemFromView = (itemId: string) => {
    const clicked = itemsData?.data?.find((i) => i.id === itemId);
    if (clicked?.type === 'ARTICLE' || isCanvasType(clicked?.type)) setItemOpenMode('read');
    setEditingItemId(itemId);
  };

  // Vue Process : process ouvert sur son canevas (?process=<id>), sinon la liste des process de l'espace
  // (ouverture : processPageUrl avec l'écran d'origine en state ; fermeture : closeProcess)
  const openProcessId = viewMode === 'process' ? searchParams.get('process') : null;
  // Canevas en composition (« Composer ») ou en consultation (« Lire », défaut) : gardé dans l'adresse (mode=composition,
  // processComposeUrl), comme la page d'un article — vocabulaire unique 2026-11-26
  const processComposing = !!openProcessId && isComposing(searchParams.get(ITEM_MODE_PARAM));
  const setProcessComposing = (on: boolean) => setSearchParams(prev => {
    const next = new URLSearchParams(prev);
    if (on) next.set(ITEM_MODE_PARAM, 'composition'); else next.delete(ITEM_MODE_PARAM);
    return next;
  }, { replace: true });
  // « Retour » du canevas (bandeau commun, 2026-11-26) : là d'où l'on vient (state.from posé à l'ouverture : vue
  // d'origine, liste des process, fiche…), sinon la vue d'ouverture de l'espace — plus seulement la liste des process
  // L'origine est mémorisée par process (sessionStorage) dès l'ouverture : les changements d'adresse de la page
  // (Lire / Composer, fiche ouverte puis fermée) effacent l'état de navigation. Une origine qui est ce process lui-même
  // (fiche du process → « Lire ») est ignorée, pour ne pas tourner en rond.
  const fromState = (location.state as { from?: string } | null)?.from;
  useEffect(() => {
    if (openProcessId && fromState && !fromState.includes(`process=${openProcessId}`)) {
      sessionStorage.setItem(`process-return:${openProcessId}`, fromState);
    }
  }, [openProcessId, fromState]);
  const closeProcess = () => {
    const from = openProcessId ? sessionStorage.getItem(`process-return:${openProcessId}`) : null;
    if (openProcessId) sessionStorage.removeItem(`process-return:${openProcessId}`);
    if (from) { navigate(from); return; }
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      ['process', 'view', ITEM_MODE_PARAM].forEach((k) => next.delete(k));
      return next;
    });
  };
  // Élément du canevas : fiche ici s'il est de l'espace, sinon dans un nouvel onglet (son espace) ; un process imbriqué
  // ouvre son propre canevas (openItemFromView)
  // mode : « Lire » des menus du canevas (fiche en lecture) ; sans mode = ouverture par défaut (clic sur l'élément)
  const openCanvasItem = (item: CanvasItem, mode?: ItemOpenMode) => {
    if (!item.spaceId) return;
    if (item.spaceId === spaceId) { if (mode) setItemOpenMode(mode); openItemFromView(item.id); return; }
    window.open(isCanvasType(item.type) ? processPageUrl(item.spaceId, item.id) : itemUrl(item.spaceId, item.id), '_blank', 'noopener');
  };

  const portalGroups = useMemo(() => {
    if (checkedDescendantIds.length === 0 || !itemsData?.data) return [];
    const groupedBySpace = new Map<string, Item[]>();
    for (const item of itemsData.data) {
      if (item.spaceId !== spaceId && !item.parentId) {
        const existing = groupedBySpace.get(item.spaceId) || [];
        existing.push(item);
        groupedBySpace.set(item.spaceId, existing);
      }
    }
    return [...groupedBySpace.entries()].map(([sid, items]) => {
      const space = communitySpaces?.find(s => s.id === sid);
      return {
        spaceId: sid,
        spaceName: space?.name || 'Espace',
        parentSpaceId: space?.parentId ?? null,
        items,
      };
    });
  }, [itemsData?.data, spaceId, checkedDescendantIds, communitySpaces]);

  const { data: allItemsData } = useQuery({
    queryKey: ['items', spaceId, 'all', checkedDescendantIds],
    queryFn: () => itemsApi.list(spaceId!, { pageSize: 5000, additionalSpaceIds: checkedDescendantIds.length > 0 ? checkedDescendantIds : undefined }),
    enabled: !!spaceId,
  });

  const { data: textViewData } = useQuery({
    queryKey: ['items', spaceId, 'all-with-contributions', checkedDescendantIds],
    queryFn: () => itemsApi.list(spaceId!, { pageSize: 5000, include: 'contributions', additionalSpaceIds: checkedDescendantIds.length > 0 ? checkedDescendantIds : undefined }),
    enabled: !!spaceId && (viewMode === 'text' || viewMode === 'thread'),
  });

  // Vue Process : éléments de l'espace courant (panneau du canevas) — mémorisés pour ne pas
  // reconstruire les nœuds du canevas (et annuler un glisser en cours) à chaque rendu de la page
  const processItems = useMemo(() => (allItemsData?.data || []).filter((item: Item) => item.spaceId === spaceId), [allItemsData?.data, spaceId]);

  // All items for lookups (allItemsData preferred, fallback to itemsData)
  const allItems = useMemo(() => allItemsData?.data || itemsData?.data || [], [allItemsData?.data, itemsData?.data]);
  // Types présents : le filtre Statuts n'offre les issues d'une question que si l'espace en contient (SpaceToolbar)
  const presentTypes = useMemo(() => [...new Set(allItems.map((i: Item) => i.type))], [allItems]);

  // --- Search ---
  // Recherche texte ET tags cochés (filtre Tags, 2026-11-11) — les types et statuts passent par l'API ou highlightType/Status
  const activeTagFilter = tagFilter.length > 0 ? tagFilter : undefined;
  const activeAssigneeFilter = assigneeFilter.length > 0 ? assigneeFilter : undefined;
  const activePriorityFilter = priorityFilter.length > 0 ? priorityFilter : undefined;
  // Critères comparés ici (texte, tags, assignés, priorités) ; types et statuts passent par l'API ou highlightType/Status
  const hasClientCriteria = !!(searchQuery.trim() || activeTagFilter || activeAssigneeFilter || activePriorityFilter);
  const matchesTextAndTags = useCallback((item: Item): boolean => {
    if (!matchesSearchText(searchQuery.trim().toLowerCase(), item)) return false;
    if (activeAssigneeFilter && !matchesAssignees(activeAssigneeFilter, item)) return false;
    if (activePriorityFilter && !matchesPriorities(activePriorityFilter, item.priority)) return false;
    return !activeTagFilter || matchesTags(activeTagFilter, item.tags);
  }, [searchQuery, activeTagFilter, activeAssigneeFilter, activePriorityFilter]);

  // Vues en Filtre : ne garde que les éléments qui correspondent aux critères comparés ici (rien en Aperçu)
  const filterBySearch = useCallback((items: Item[] | undefined): Item[] => {
    if (!items) return [];
    if (!hasClientCriteria || isHighlightMode) return items;
    return items.filter(matchesTextAndTags);
  }, [hasClientCriteria, isHighlightMode, matchesTextAndTags]);

  // Vues en Aperçu : éléments mis en évidence (texte, tags, assignés, priorités) ; les autres sont estompés par chaque vue
  const searchMatchIds = useMemo((): Set<string> | undefined => {
    if (!hasClientCriteria) return undefined;
    return new Set(allItems.filter(matchesTextAndTags).map((item: Item) => item.id));
  }, [hasClientCriteria, allItems, matchesTextAndTags]);
  // Assignés proposés au filtre : ceux présents dans l'espace (comptes et noms libres)
  const assigneeFilterOptions = useMemo(() => assigneeOptions(allItems), [allItems]);

  // Tags proposés au filtre : ceux de la communauté de l'espace + globaux (même requête que le sélecteur de la fiche)
  const { data: tagOptions } = useQuery({
    queryKey: ['tags', spaceId],
    queryFn: () => tagsApi.list(spaceId!),
    enabled: !!spaceId,
  });
  // Champ « Nouveau tag » de la vue Tags : tag de l'espace (POST /spaces/:id/tags), listes relues ensuite —
  // toutes (['tags']) : le tag est aussi proposé dans les sous-espaces, dont le cache resterait sinon périmé
  const handleCreateTag = async (name: string) => {
    await tagsApi.create(spaceId!, { name });
    await queryClient.invalidateQueries({ queryKey: ['tags'] });
  };

  // --- Actions hook ---
  const actions = useSpaceActions({
    spaceId,
    allItems,
    communityId: space?.communityId,
    communitySpaces: communitySpaces || undefined,
    statuses: referentiels?.statuses,
  });

  // Create item mutation
  const createItemMutation = useMutation({
    mutationFn: (data: { type: ItemType; title: string; url?: string; parentId?: string; status?: string; dueDate?: string; startDate?: string; endDate?: string; targetSpaceId?: string }) => {
      const { targetSpaceId, ...itemData } = data;
      return itemsApi.create(targetSpaceId ?? spaceId!, itemData);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['items', spaceId] });
    },
  });

  // --- DnD state & handlers ---
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  // Position recalculée à chaque mouvement du pointeur (useTreeDropPosition) — pas dans onDragOver
  const dropPosition = useTreeDropPosition(activeId, overId, (id) => `[data-item-id="${id}"]`);
  const dropMode: 'reorder' | 'nest' = dropPosition === 'nest' ? 'nest' : 'reorder';

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragOver = (event: DragOverEvent) => {
    setOverId((event.over?.id as string | null) ?? null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const currentDropMode = dropMode;
    const currentDropPosition = dropPosition;
    setActiveId(null);
    setOverId(null);

    if (!over || active.id === over.id) return;

    const rootItemsList = rootItems;
    const activeItem = allItems.find((item: Item) => item.id === active.id);
    if (!activeItem) return;

    if (over.id === 'root') {
      actions.handleMove(active.id as string, null, 0);
      return;
    }

    const overItem = allItems.find((item: Item) => item.id === over.id);
    if (!overItem) return;

    const siblings = overItem.parentId
      ? allItems.filter((item: Item) => item.parentId === overItem.parentId)
      : rootItemsList;
    const overIndex = siblings.findIndex((item: Item) => item.id === over.id);

    if (currentDropMode === 'nest') {
      actions.handleMove(active.id as string, over.id as string, 0);
      setExpandedItems((prev) => new Set([...prev, over.id as string]));
    } else {
      const targetPosition = currentDropPosition === 'after' ? overIndex + 1 : overIndex;
      actions.handleMove(active.id as string, overItem.parentId ?? null, targetPosition >= 0 ? targetPosition : 0);
    }
  };

  const handleDragCancel = () => {
    setActiveId(null);
    setOverId(null);
  };

  const activeItem = activeId ? allItems.find((item: Item) => item.id === activeId) : null;

  const toggleExpanded = (id: string) => {
    setExpandedItems((prev) => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); } else { next.add(id); }
      return next;
    });
  };

  const handleAddChild = (parentId: string, parentSpaceId?: string) => {
    const targetSpaceId = parentSpaceId || allItems.find((i: Item) => i.id === parentId)?.spaceId || spaceId!;
    createItemMutation.mutate(
      { type: 'UNDEFINED', title: '', status: '', parentId, targetSpaceId },
      { onSuccess: (created: any) => {
        setEditingItemId(created.id);
        setExpandedItems((prev) => new Set([...prev, parentId]));
      }},
    );
  };

  const handleSelfAssign = useCallback((id: string) => {
    const item = allItems.find((i: Item) => i.id === id);
    const newAssignee = item?.assignedToId === user?.id ? null : user?.id || null;
    actions.handleInlineUpdate(id, { assignedToId: newAssignee });
  }, [allItems, user, actions]);

  const expandAll = () => {
    const parentIds = new Set<string>();
    allItems.forEach((item: Item) => { if (item.parentId) parentIds.add(item.parentId); });
    allItems.forEach((item: Item & { childCount?: number }) => { if ((item.childCount || 0) > 0) parentIds.add(item.id); });
    setExpandedItems(parentIds);
  };

  const collapseAll = () => { setExpandedItems(new Set()); };
  const hasExpandedItems = expandedItems.size > 0;

  // --- Toolbar callbacks ---
  const handleToggleExpand = useCallback(() => {
    hasExpandedItems ? collapseAll() : expandAll();
  }, [hasExpandedItems]);



  const handleNewItem = useCallback(() => {
    const type = filter.length === 1 ? filter[0] : 'UNDEFINED'; // le type filtré seulement s'il n'y en a qu'un
    createItemMutation.mutate(
      { type, title: '', status: '' },
      { onSuccess: (created: any) => { setEditingItemId(created.id); } },
    );
  }, [filter, createItemMutation]);

  const [showInsertTemplateModal, setShowInsertTemplateModal] = useState(false);

  const handleInsertTemplateCreated = useCallback((rootItemId: string) => {
    setEditingItemId(rootItemId);
  }, []);

  const handleInsertTemplate = useCallback(() => {
    setShowInsertTemplateModal(true);
  }, []);

  // Déclencher la création si ?newItem=true (venant du bouton header)
  const newItemHandledRef = useRef(false);
  useEffect(() => {
    if (searchParams.get('newItem') === 'true' && !newItemHandledRef.current) {
      newItemHandledRef.current = true;
      setSearchParams(prev => { prev.delete('newItem'); return prev; }, { replace: true });
      setTimeout(() => {
        createItemMutation.mutate(
          { type: 'UNDEFINED', title: '', status: '' },
          { onSuccess: (created: any) => { setEditingItemId(created.id); } }
        );
      }, 100);
    }
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ouvrir la modale si ?item=:itemId (lien "ouvrir dans un nouvel onglet" ou returnTo)
  // Ou restaurer depuis sessionStorage si item était ouvert avant F5 / reconnexion
  // ?item est traité à CHAQUE apparition (menu « Lire / Modifier » sur un élément du même espace) ; la restauration
  // sessionStorage, elle, une seule fois. &mode=lecture → modale en mode Afficher (itemOpenMode.ts).
  const itemParamHandledRef = useRef(false);
  useEffect(() => {
    const itemParam = searchParams.get('item');
    if (itemParam) {
      itemParamHandledRef.current = true;
      setItemOpenMode(parseItemMode(searchParams.get(ITEM_MODE_PARAM)));
      setSearchParams(prev => { prev.delete('item'); prev.delete(ITEM_MODE_PARAM); return prev; }, { replace: true });
      setEditingItemId(itemParam);
    } else if (!itemParam && !itemParamHandledRef.current) {
      itemParamHandledRef.current = true;
      const saved = sessionStorage.getItem('spok_current_item');
      if (saved) {
        const [savedSpace, savedItem] = saved.split(':');
        if (savedSpace === spaceId && savedItem) setEditingItemId(savedItem);
      }
    }
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Persist current item in sessionStorage for reconnection (sans modifier l'URL)
  useEffect(() => {
    if (editingItemId) {
      sessionStorage.setItem('spok_current_item', `${spaceId}:${editingItemId}`);
    } else {
      sessionStorage.removeItem('spok_current_item');
    }
  }, [editingItemId, spaceId]);

  // Élément ouvert publié pour le titre de l'onglet (Layout)
  const setOpenItem = useOpenItemStore((s) => s.setOpenItem);
  const editingItemSpaceId = allItems.find((i: Item) => i.id === editingItemId)?.spaceId || spaceId;
  useEffect(() => {
    setOpenItem(editingItemId && editingItemSpaceId ? { spaceId: editingItemSpaceId, itemId: editingItemId } : null);
    return () => setOpenItem(null);
  }, [editingItemId, editingItemSpaceId, setOpenItem]);

  // Continuous save of current location for session-expiry resume
  useEffect(() => {
    if (!spaceId || !space) return;
    const item = editingItemId ? allItems.find((i: { id: string; title: string }) => i.id === editingItemId) : null;
    const url = editingItemId
      ? `${window.location.pathname}?item=${editingItemId}`
      : window.location.pathname;
    const label = item ? item.title : (space.name || 'Espace');
    sessionStorage.setItem('spok_last_location', JSON.stringify({ url, label }));
  }, [editingItemId, spaceId, space, allItems]);

  // --- Render ---
  // Espace non chargeable (privé pour un visiteur, accès retiré, supprimé) : jamais d'« Espace » vide
  if (spaceUnavailable && !space) return <SpaceUnavailable anonymous={!user} />;


  return (
    <div className={`px-0 py-2 sm:p-4 flex flex-col${viewMode === 'list' || viewMode === 'kanban' || viewMode === 'tags' || viewMode === 'types' || viewMode === 'graph' || viewMode === 'mindmap' || viewMode === 'sunburst' || viewMode === 'relations' || viewMode === 'bubble' || viewMode === 'radialTree' || viewMode === 'treemap' || viewMode === 'burndown' || viewMode === 'cfd' || viewMode === 'chord' || viewMode === 'crossTable' || viewMode === 'heatmap' || viewMode === 'ego' || viewMode === 'loupe' ||viewMode === 'members' || viewMode === 'priority' || viewMode === 'calendar' || viewMode === 'chronology' || viewMode === 'pert' || viewMode === 'process' || viewMode === 'thread' || viewMode === 'timeline' || viewMode === 'text' || viewMode === 'tree' ? ' h-full overflow-hidden' : ''}`}>
      <div className={`w-full flex flex-col${viewMode === 'list' || viewMode === 'kanban' || viewMode === 'tags' || viewMode === 'types' || viewMode === 'graph' || viewMode === 'mindmap' || viewMode === 'sunburst' || viewMode === 'relations' || viewMode === 'bubble' || viewMode === 'radialTree' || viewMode === 'treemap' || viewMode === 'burndown' || viewMode === 'cfd' || viewMode === 'chord' || viewMode === 'crossTable' || viewMode === 'heatmap' || viewMode === 'ego' || viewMode === 'loupe' ||viewMode === 'members' || viewMode === 'priority' || viewMode === 'calendar' || viewMode === 'chronology' || viewMode === 'pert' || viewMode === 'process' || viewMode === 'thread' || viewMode === 'timeline' || viewMode === 'text' || viewMode === 'tree' ? ' h-full' : ''}`}>
        {/* Toolbar */}
        <SpaceToolbar
          filter={filter}
          onFilterChange={setFilter}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          tagFilter={tagFilter}
          onTagFilterChange={setTagFilter}
          tagOptions={tagOptions}
          assigneeFilter={assigneeFilter}
          onAssigneeFilterChange={setAssigneeFilter}
          assigneeOptions={assigneeFilterOptions}
          priorityFilter={priorityFilter}
          onPriorityFilterChange={setPriorityFilter}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          highlightMode={isHighlightMode}
          totalItemCount={allItemsData?.data?.length ?? itemsData?.data?.length ?? space?.itemCount ?? 0}
          filteredItemCount={itemsData?.total ?? itemsData?.data?.length ?? (space?.itemCount || 0)}
          searchMatchCount={!hasClientCriteria ? undefined : isHighlightMode ? searchMatchIds?.size : filterBySearch(itemsData?.data).length}
          referentiels={referentiels}
          presentTypes={presentTypes}
          viewMode={viewMode}
          onSetMode={setMode}
          spaceViews={spaceViews}
          defaultView={space?.defaultView as ViewMode | undefined}
          treeSort={treeSort}
          onTreeSortChange={setTreeSort}
          canEdit={canEdit}
          onNewItem={handleNewItem}
          onInsertTemplate={canEdit ? handleInsertTemplate : undefined}
          spaceId={spaceId}
          spaceRole={space?.role}
          liveSessionsSlot={user && space?.communityId && !live.isLiveSpace && spaceId ? (
            <ParentSessionsButton spaceId={spaceId} canCreate={spaceCommunity?.role === 'OWNER' || adminMode} />
          ) : undefined}
          aiSummarySlot={user && spaceId ? <AiSummaryButton spaceId={spaceId} canEdit={canEdit} /> : undefined}
          liveSessionBarSlot={live.isLiveSpace && live.state ? (
            <LiveSessionBar state={live.state} live={live} members={liveParentMembers} onOpenItem={setEditingItemId} />
          ) : undefined}
        />

        {/* Items / Views */}
        <div ref={viewContainerRef} className={`bg-card border rounded-lg flex-1 min-h-0${viewMode === 'list' || viewMode === 'kanban' || viewMode === 'members' || viewMode === 'types' || viewMode === 'priority' || viewMode === 'graph' || viewMode === 'mindmap' || viewMode === 'sunburst' || viewMode === 'relations' || viewMode === 'bubble' || viewMode === 'radialTree' || viewMode === 'treemap' || viewMode === 'burndown' || viewMode === 'cfd' || viewMode === 'chord' || viewMode === 'crossTable' || viewMode === 'heatmap' || viewMode === 'ego' || viewMode === 'loupe' ||viewMode === 'images' || viewMode === 'links' || viewMode === 'documents' || viewMode === 'contents' || viewMode === 'pert' || viewMode === 'process' || viewMode === 'text' || viewMode === 'thread' || viewMode === 'tree' ? ' overflow-hidden flex flex-col' : ''}`}>
          {itemsLoading ? (
            <div className="flex items-center justify-center gap-2 p-8 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              Chargement des éléments…
            </div>
          ) : viewMode === 'list' ? (
            <ListView
              items={filterBySearch(itemsData?.data)}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
              spaceId={spaceId}
              spaceRole={space?.role}
              treeSort={treeSort}
              onTreeSortChange={setTreeSort}
            />
          ) : viewMode === 'text' ? (
            <TextView
              items={filterBySearch(textViewData?.data || allItemsData?.data)}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}

              onOpenInNewTab={actions.handleOpenInNewTab}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              highlightType={activeTypeFilter}
              highlightStatus={activeStatusFilter}
              highlightColor={highlightColor}
              searchMatchIds={searchMatchIds}
              spaceId={spaceId}
              spaceRole={space?.role}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'recent' ? (
            <RecentChangesView
              items={filterBySearch(itemsData?.data)}
              spaceId={spaceId}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}

              onOpenInNewTab={actions.handleOpenInNewTab}
              referentiels={referentiels}
              canEdit={canEdit}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'thread' ? (
            <ThreadView
              items={filterBySearch(textViewData?.data || allItemsData?.data)}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              searchMatchIds={searchMatchIds}
              spaceId={spaceId}
              spaceRole={space?.role}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
              treeSort={treeSort}
              onTreeSortChange={setTreeSort}
            />
          ) : viewMode === 'kanban' ? (
              <KanbanView
              items={filterBySearch(itemsData?.data)}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              onMoveItemToSpace={actions.handleMoveItemToSpace}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'types' ? (
            <TypesView
              items={filterBySearch(itemsData?.data)}
              spaceId={spaceId!}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateType={(id, type) => actions.handleInlineUpdate(id, { type })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}

              onOpenInNewTab={actions.handleOpenInNewTab}
              onMoveItemToSpace={actions.handleMoveItemToSpace}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'planning' ? (
              <PlanningView
              items={filterBySearch(allItemsData?.data)}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              referentiels={referentiels}
              highlightType={activeTypeFilter}
              highlightStatus={activeStatusFilter}
              highlightColor={highlightColor}
              searchMatchIds={searchMatchIds}
              canEdit={canEdit}
              canEditItem={canEditItem}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'calendar' ? (
            <CalendarView
              items={filterBySearch(allItemsData?.data)}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onUpdateDates={(id, startDate, endDate) => actions.handleInlineUpdate(id, { startDate, endDate })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              referentiels={referentiels}
              highlightType={activeTypeFilter}
              highlightStatus={activeStatusFilter}
              highlightColor={highlightColor}
              searchMatchIds={searchMatchIds}
              canEdit={canEdit}
              spaceId={spaceId}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
            />
          ) : viewMode === 'chronology' ? (
            <ChronologyView
              items={filterBySearch(allItemsData?.data)}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              referentiels={referentiels}
              highlightType={activeTypeFilter}
              highlightStatus={activeStatusFilter}
              searchMatchIds={searchMatchIds}
              canEdit={canEdit}
              canEditItem={canEditItem}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'timeline' ? (
            <TimelineView
              items={filterBySearch(allItemsData?.data)}
              relations={(allItemsData?.data || []).flatMap((item: any) => item.relationsFrom || [])}
              currentSpaceId={spaceId}
              spaceId={spaceId}
              spaceName={space?.name ?? ''}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onUpdateDates={(id, startDate, endDate) => actions.handleInlineUpdate(id, { startDate, endDate })}
              onUpdateDueDate={(id, dueDate) => actions.handleInlineUpdate(id, { dueDate })}
              onCascadeShift={actions.handleCascadeShift}
              onCreateRelation={actions.handleCreateRelation}
              onDeleteRelation={actions.handleDeleteRelation}
              onUpdateRelation={actions.handleUpdateRelation}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              onMove={actions.handleMove}
              referentiels={referentiels}
              highlightType={activeTypeFilter}
              highlightStatus={activeStatusFilter}
              highlightColor={highlightColor}
              searchMatchIds={searchMatchIds}
              canEdit={canEdit}
              canEditItem={canEditItem}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
              treeSort={treeSort}
              onTreeSortChange={setTreeSort}
            />
          ) : viewMode === 'process' ? (
            openProcessId ? (
              <ProcessView
                key={openProcessId}
                spaceId={spaceId!}
                processId={openProcessId}
                processTitle={processItems.find((i: Item) => i.id === openProcessId)?.title}
                spaceItems={processItems}
                referentiels={referentiels}
                highlightType={activeTypeFilter}
                highlightStatus={activeStatusFilter}
                searchMatchIds={searchMatchIds}
                onOpenItem={openCanvasItem}
                // Avec un titre (« Texte » du panneau) : créé sans fiche ; sans titre (double-clic) : fiche ouverte pour le nommer
                onCreateNote={canEdit ? (title?: string) => createItemMutation.mutateAsync({ type: 'UNDEFINED', title: title ?? '', status: '' }).then((created: any) => { if (!title) setEditingItemId(created.id); return created; }) : undefined}
                onBack={closeProcess}
                onOpenProcess={() => setEditingItemId(openProcessId)}
                composing={processComposing}
                onComposingChange={setProcessComposing}
                onStartTour={() => startViewTour(viewMode)}
                pulseHelp={pulseHelp}
              />
            ) : (
              <ProcessesView
                items={filterBySearch(allItemsData?.data)}
                currentSpaceId={spaceId!}
                canEdit={canEdit}
                canEditItem={canEditItem}
                onOpenProcess={(p) => navigate(processPageUrl(spaceId!, p.id), { state: articleReturnState(location) })}
                // « Nouveau process » / « Nouveau schéma » (2026-12-03) : même création, type canevas choisi
                onCreateProcess={canEdit ? (type) => { createItemMutation.mutateAsync({ type, title: '', status: '' }).then((created: any) => { setEditingItemId(created.id); queryClient.invalidateQueries({ queryKey: ['sidebar-spaces'] }); }); } : undefined}
                onEdit={(id) => setEditingItemId(id)}
                onDelete={actions.handleDelete}
                onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
                onAddChild={handleAddChild}
                onMoveToSpace={(id) => setMoveItemId(id)}
                onDuplicateToSpace={(id) => setDuplicateItemId(id)}
                onConvertToSpace={actions.handleConvertToSpace}
                onSelfAssign={handleSelfAssign}
                onMerge={actions.handleMerge}
                onAbsorbChildren={actions.handleAbsorbChildren}
                onSplitDescription={actions.handleSplitDescription}
                onOpen={actions.handleOpen}
                onOpenInNewTab={actions.handleOpenInNewTab}
                onStartTour={() => startViewTour(viewMode)}
                pulseHelp={pulseHelp}
              />
            )
          ) : viewMode === 'pert' ? (
            <PertView
              items={filterBySearch(allItemsData?.data)}
              relations={(allItemsData?.data || []).flatMap((item: any) => item.relationsFrom || [])}
              spaceName={space?.name ?? ''}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMove={actions.handleMove}
              onCreateRelation={actions.handleCreateRelation}
              onDeleteRelation={actions.handleDeleteRelation}
              onUpdateRelation={actions.handleUpdateRelation}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              referentiels={referentiels}
              spaceId={spaceId}
              highlightType={activeTypeFilter}
              highlightStatus={activeStatusFilter}
              highlightColor={highlightColor}
              searchMatchIds={searchMatchIds}
              canEdit={canEdit}
              canEditItem={canEditItem}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
              treeSort={treeSort}
              onTreeSortChange={setTreeSort}
            />
          ) : viewMode === 'mindmap' ? (
            <MindMapView
              key={spaceId}
              items={filterBySearch(allItemsData?.data)}
              spaceName={space?.name || 'Espace'}
              spaceId={spaceId}
              communitySpaces={communitySpaces || []}
              highlightType={activeTypeFilter}
              highlightStatus={activeStatusFilter}
              searchMatchIds={searchMatchIds}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMove={actions.handleMove}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onMoveToSpaceDirect={actions.handleMoveItemToSpace}
              onMoveUnderItem={actions.handleMoveUnderItem}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              onReorder={actions.handleReorder}
              onCreateRelation={actions.handleCreateRelation}
              onDeleteRelation={actions.handleDeleteRelation}
              onUpdateRelation={actions.handleUpdateRelation}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'graph' ? (
            <div className="flex flex-col h-full overflow-hidden">
              <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
                <div className="flex-1" />
                <FitViewButton onClick={() => setFitRequest((n) => n + 1)} hint={graphHelp.hints?.fit} data-tour="graph-fit" />
                <ViewHelpButton viewMode="graph" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />
                {space?.name && viewContainerRef && (
                  <SpaceExportButton items={itemsData?.data ?? []} spaceName={space.name} viewMode="graph" viewContainerRef={viewContainerRef} />
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <GraphView
                level="space"
                entityId={spaceId}
                spaceId={spaceId}
                spaceName={space?.name}
                communityId={space?.communityId || undefined}
                communityName={space?.community?.name}
                onNodeClick={openItemFromView}
                highlightType={activeTypeFilter}
                highlightStatus={activeStatusFilter}
                highlightColor={highlightColor}
                searchMatchIds={searchMatchIds}
                additionalSpaceIds={checkedDescendantIds.length > 0 ? checkedDescendantIds : undefined}
                fitRequest={fitRequest}
              />
              </div>
            </div>
          ) : viewMode === 'sunburst' ? (
            <div className="flex flex-col h-full overflow-hidden">
              <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
                <div className="flex-1" />
                <ViewHelpButton viewMode="sunburst" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />
                {space?.name && viewContainerRef && (
                  <SpaceExportButton items={itemsData?.data ?? []} spaceName={space.name} viewMode="sunburst" viewContainerRef={viewContainerRef} />
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <SunburstView
                  spaceId={spaceId}
                  spaceName={space?.name}
                  onNodeClick={openItemFromView}
                  highlightType={activeTypeFilter}
                  highlightStatus={activeStatusFilter}
                  highlightColor={highlightColor}
                  searchMatchIds={searchMatchIds}
                  additionalSpaceIds={checkedDescendantIds.length > 0 ? checkedDescendantIds : undefined}
                />
              </div>
            </div>
          ) : viewMode === 'relations' ? (
            <div className="flex flex-col h-full overflow-hidden">
              <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
                <div className="flex-1" />
                <FitViewButton onClick={() => setFitRequest((n) => n + 1)} hint={relationsHelp.hints?.fit} data-tour="relations-fit" />
                <ViewHelpButton viewMode="relations" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />
                {space?.name && viewContainerRef && (
                  <SpaceExportButton items={itemsData?.data ?? []} spaceName={space.name} viewMode="relations" viewContainerRef={viewContainerRef} />
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <RelationsMapView
                  fitRequest={fitRequest}
                  items={(itemsData?.data || []) as Item[]}
                  portalGroups={portalGroups}
                  currentSpaceId={spaceId}
                  onNodeClick={openItemFromView}
                  highlightType={activeTypeFilter}
                  highlightStatus={activeStatusFilter}
                  highlightColor={highlightColor}
                  searchMatchIds={searchMatchIds}
                />
              </div>
            </div>
          ) : viewMode === 'bubble' ? (
            <div className="flex flex-col h-full overflow-hidden">
              <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
                <div className="flex-1" />
                <ViewHelpButton viewMode="bubble" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />
                {space?.name && viewContainerRef && (
                  <SpaceExportButton items={itemsData?.data ?? []} spaceName={space.name} viewMode="bubble" viewContainerRef={viewContainerRef} />
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <BubbleView
                  items={(allItemsData?.data || []) as Item[]}
                  portalGroups={portalGroups}
                  currentSpaceId={spaceId}
                  onItemClick={openItemFromView}
                  highlightType={activeTypeFilter}
                  highlightStatus={activeStatusFilter}
                  highlightColor={highlightColor}
                  searchMatchIds={searchMatchIds}
                />
              </div>
            </div>
          ) : viewMode === 'radialTree' ? (
            <div className="flex flex-col h-full overflow-hidden">
              <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
                <div className="flex-1" />
                <ViewHelpButton viewMode="radialTree" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />
                {space?.name && viewContainerRef && (
                  <SpaceExportButton items={itemsData?.data ?? []} spaceName={space.name} viewMode="radialTree" viewContainerRef={viewContainerRef} />
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <RadialTreeView
                  items={(allItemsData?.data || []) as Item[]}
                  portalGroups={portalGroups}
                  currentSpaceId={spaceId}
                  onItemClick={openItemFromView}
                  highlightType={activeTypeFilter}
                  highlightStatus={activeStatusFilter}
                  searchMatchIds={searchMatchIds}
                />
              </div>
            </div>
          ) : viewMode === 'treemap' ? (
            <div className="flex flex-col h-full overflow-hidden">
              <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
                <div className="flex-1" />
                <ViewHelpButton viewMode="treemap" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />
                {space?.name && viewContainerRef && (
                  <SpaceExportButton items={itemsData?.data ?? []} spaceName={space.name} viewMode="treemap" viewContainerRef={viewContainerRef} />
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <TreemapView
                items={(allItemsData?.data || []) as Item[]}
                portalGroups={portalGroups}
                currentSpaceId={spaceId}
                onItemClick={openItemFromView}
                highlightType={activeTypeFilter}
                highlightStatus={activeStatusFilter}
                searchMatchIds={searchMatchIds}
              />
              </div>
            </div>
          ) : viewMode === 'burndown' ? (
            <div className="flex flex-col h-full overflow-hidden">
              <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
                <div className="flex-1" />
                <ViewHelpButton viewMode="burndown" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />
                {space?.name && viewContainerRef && (
                  <SpaceExportButton items={itemsData?.data ?? []} spaceName={space.name} viewMode="burndown" viewContainerRef={viewContainerRef} />
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <BurndownView
                items={(allItemsData?.data || []) as Item[]}
                statuses={referentiels?.statuses}
                portalGroups={portalGroups}
                currentSpaceId={spaceId}
                onItemClick={openItemFromView}
                highlightType={activeTypeFilter}
                highlightStatus={activeStatusFilter}
                searchMatchIds={searchMatchIds}
              />
              </div>
            </div>
          ) : viewMode === 'cfd' ? (
            <div className="flex flex-col h-full overflow-hidden">
              <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
                <div className="flex-1" />
                <ViewHelpButton viewMode="cfd" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />
                {space?.name && viewContainerRef && (
                  <SpaceExportButton items={itemsData?.data ?? []} spaceName={space.name} viewMode="cfd" viewContainerRef={viewContainerRef} />
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <CfdView
                items={(allItemsData?.data || []) as Item[]}
                statuses={referentiels?.statuses}
                portalGroups={portalGroups}
                currentSpaceId={spaceId}
                onItemClick={openItemFromView}
                highlightType={activeTypeFilter}
                highlightStatus={activeStatusFilter}
                searchMatchIds={searchMatchIds}
              />
              </div>
            </div>
          ) : viewMode === 'chord' ? (
            <div className="flex flex-col h-full overflow-hidden">
              <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
                <div className="flex-1" />
                <ViewHelpButton viewMode="chord" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />
                {space?.name && viewContainerRef && (
                  <SpaceExportButton items={itemsData?.data ?? []} spaceName={space.name} viewMode="chord" viewContainerRef={viewContainerRef} />
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <ChordView
                  items={(allItemsData?.data || []) as Item[]}
                  portalGroups={portalGroups}
                  currentSpaceId={spaceId}
                  onItemClick={openItemFromView}
                  highlightType={activeTypeFilter}
                  highlightStatus={activeStatusFilter}
                  searchMatchIds={searchMatchIds}
                />
              </div>
            </div>
          ) : viewMode === 'crossTable' ? (
              <CrossTableView
              items={filterBySearch(itemsData?.data)}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              referentiels={referentiels}
              highlightType={activeTypeFilter}
              highlightStatus={activeStatusFilter}
              searchMatchIds={searchMatchIds}
              canEdit={canEdit}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'heatmap' ? (
            <div className="flex flex-col h-full overflow-hidden">
              <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
                <div className="flex-1" />
                <ViewHelpButton viewMode="heatmap" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />
                {space?.name && viewContainerRef && (
                  <SpaceExportButton items={itemsData?.data ?? []} spaceName={space.name} viewMode="heatmap" viewContainerRef={viewContainerRef} />
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <HeatmapView
                  items={filterBySearch(allItemsData?.data)}
                  portalGroups={portalGroups}
                  currentSpaceId={spaceId}
                  onEdit={openItemFromView}
                  referentiels={referentiels}
                  highlightType={activeTypeFilter}
                  highlightStatus={activeStatusFilter}
                  searchMatchIds={searchMatchIds}
                />
              </div>
            </div>
          ) : viewMode === 'ego' ? (
            <div className="flex flex-col h-full overflow-hidden">
              <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
                <div className="flex-1" />
                <ViewHelpButton viewMode="ego" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />
                {space?.name && viewContainerRef && (
                  <SpaceExportButton items={itemsData?.data ?? []} spaceName={space.name} viewMode="ego" viewContainerRef={viewContainerRef} />
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <EgoNetworkView
                  items={filterBySearch(allItemsData?.data)}
                  relations={(allItemsData?.data || []).flatMap((item: any) => item.relationsFrom || [])}
                  portalGroups={portalGroups}
                  currentSpaceId={spaceId}
                  onEdit={openItemFromView}
                  referentiels={referentiels}
                  highlightType={activeTypeFilter}
                  highlightStatus={activeStatusFilter}
                  searchMatchIds={searchMatchIds}
                />
              </div>
            </div>
          ) : viewMode === 'loupe' ? (
            <div className="flex flex-col h-full overflow-hidden">
              {/* Pas de barre de vue à part (elle ne portait que « ? ») : l'aide est au bout de la barre de la Loupe (2026-12-04) */}
              <div className="flex-1 overflow-hidden">
                <LoupeView
                  helpButton={<ViewHelpButton viewMode="loupe" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />}
                  key={spaceId}
                  items={allItemsData?.data ?? []}
                  spaceId={spaceId!}
                  spaceName={space?.name}
                  referentiels={referentiels}
                  canEdit={canEdit}
                  canEditItem={canEditItem}
                  onEdit={openItemFromView}
                  onDelete={actions.handleDelete}
                  onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
                  onAddChild={handleAddChild}
                  onMoveToSpace={(id) => setMoveItemId(id)}
                  onDuplicateToSpace={(id) => setDuplicateItemId(id)}
                  onConvertToSpace={actions.handleConvertToSpace}
                  onSelfAssign={handleSelfAssign}
                  onMerge={actions.handleMerge}
                  onAbsorbChildren={actions.handleAbsorbChildren}
                  onSplitDescription={actions.handleSplitDescription}
                  onOpen={actions.handleOpen}
                  onOpenInNewTab={actions.handleOpenInNewTab}
                  highlightType={activeTypeFilter}
                  highlightStatus={activeStatusFilter}
                  searchMatchIds={searchMatchIds}
                />
              </div>
            </div>
          ) : viewMode === 'members' ? (
            <MembersKanbanView
              items={filterBySearch(itemsData?.data)}
              spaceId={spaceId!}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateAssignee={(id, assignedToId, assignedToName) => actions.handleInlineUpdate(id, assignedToName === undefined ? { assignedToId } : { assignedToId, assignedToName })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}

              onOpenInNewTab={actions.handleOpenInNewTab}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              spaceRole={space?.role}
              exportSpaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'priority' ? (
              <PriorityView
              items={filterBySearch(itemsData?.data)}
              portalGroups={portalGroups}
              currentSpaceId={spaceId}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdatePriority={(id, priority) => actions.handleInlineUpdate(id, { priority })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'spaceDashboard' ? (
            // Vue d'ensemble d'un espace (2026-12-18) : synthèse lecture seule, calculs dans lib/spaceDashboard.ts
            <DashboardView
              items={filterBySearch(itemsData?.data)}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              referentiels={referentiels}
              spaceId={spaceId}
              communityId={space?.communityId}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'todo' ? (
              <TodoView
              items={filterBySearch(itemsData?.data)}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              referentiels={referentiels}
              canEdit={canEdit}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'articles' ? (
              <ArticlesView
              items={filterBySearch(itemsData?.data)}
              currentSpaceId={spaceId}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              canEdit={canEdit}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'tags' ? (
              <TagsView
              items={filterBySearch(itemsData?.data)}
              tagOptions={tagOptions}
              onCreateTag={handleCreateTag}
              onSetTags={actions.handleSetTags}
              onBulkTags={actions.handleBulkTags}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'contents' ? (
              <ContentsView
              items={filterBySearch(itemsData?.data)}
              portalGroups={portalGroups}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'documents' ? (
              <DocumentsView
              items={filterBySearch(itemsData?.data)}
              portalGroups={portalGroups}
              currentSpaceId={spaceId}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              onMove={actions.handleMove}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'links' ? (
              <LinksView
              items={filterBySearch(itemsData?.data)}
              portalGroups={portalGroups}
              currentSpaceId={spaceId}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              onMove={actions.handleMove}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : viewMode === 'images' ? (
              <ImagesView
              items={filterBySearch(itemsData?.data)}
              portalGroups={portalGroups}
              currentSpaceId={spaceId}
              onEdit={openItemFromView}
              onDelete={actions.handleDelete}
              onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
              onAddChild={handleAddChild}
              onMoveToSpace={(id) => setMoveItemId(id)}
              onDuplicateToSpace={(id) => setDuplicateItemId(id)}
              onConvertToSpace={actions.handleConvertToSpace}
              onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}
              onOpenInNewTab={actions.handleOpenInNewTab}
              onMove={actions.handleMove}
              referentiels={referentiels}
              canEdit={canEdit}
              canEditItem={canEditItem}
              spaceName={space?.name}
              viewContainerRef={viewContainerRef}
              onStartTour={() => startViewTour(viewMode)}
              pulseHelp={pulseHelp}
            />
          ) : itemsData?.data.length === 0 ? (
            <EmptyHelp mode="tree" title="Aucun élément" icon={FileText} className="p-8">            </EmptyHelp>
          ) : (
            /* Tree view (default) */
            <div className="flex flex-col h-full overflow-hidden">
            <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
              <CollapseToggleButton isCollapsed={!hasExpandedItems} onToggle={handleToggleExpand} />
              <div className="flex-1" />
              <ViewHelpButton viewMode="tree" onStartTour={() => startViewTour(viewMode)} pulse={pulseHelp} />
              {space?.name && viewContainerRef && (
                <SpaceExportButton items={itemsData?.data ?? []} spaceName={space.name} viewMode="tree" viewContainerRef={viewContainerRef} />
              )}
            </div>
            <DndContext
              sensors={sensors}
              collisionDetection={pointerWithin}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragEnd={handleDragEnd}
              onDragCancel={handleDragCancel}
            >
              <div className="flex-1 overflow-auto" data-help-zone="tree:contenu">
                <div className="py-2">
                  {filterBySearch(applyTreeSort(rootItems, treeSort)).map((item: Item & { childCount?: number }, index: number) => (
                    <TreeItem
                      key={item.id}
                      item={item}
                      depth={0}
                      orderNumber={`${index + 1}`}
                      isExpanded={expandedItems.has(item.id)}
                      onToggleExpand={toggleExpanded}
                      onEdit={openItemFromView}
                      onDelete={actions.handleDelete}
                      onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
                      onAddChild={handleAddChild}
                      onMoveToSpace={(id) => setMoveItemId(id)}
                      onDuplicateToSpace={(id) => setDuplicateItemId(id)}
                      onConvertToSpace={actions.handleConvertToSpace}
                      onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}

              onOpenInNewTab={actions.handleOpenInNewTab}
                      spaceId={spaceId!}
                      isOver={overId === item.id}
                      onMove={actions.handleMove}
                      globalOverId={overId}
                      globalDropMode={dropMode}
                      globalDropPosition={dropPosition}                      expandedItems={expandedItems}
                      canEdit={canEdit}
                      highlightType={activeTypeFilter}
                      highlightStatus={activeStatusFilter}
                      highlightColor={highlightColor}
                      searchMatchIds={searchMatchIds}
                      statusColorMap={statusColorMap}
                      statusLabelMap={statusLabelMap}
                      isFirstTreeItem={index === 0}
                    />
                  ))}
                  {/* Portal sections for items from checked child spaces */}
                  {portalGroups.map((group) => (
                    <div key={`portal-${group.spaceId}`} className="mt-2">
                      <Link
                        to={`/spaces/${group.spaceId}`}
                        className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-accent/50 hover:bg-accent transition-colors text-sm font-medium text-muted-foreground"
                      >
                        <FolderKanban className="w-4 h-4 text-primary" />
                        <span>{group.spaceName}</span>
                        <span className="text-xs text-muted-foreground/60">({group.items.length})</span>
                        <ExternalLink className="w-3 h-3 ml-auto opacity-50" />
                      </Link>
                      {group.items.map((item: Item & { childCount?: number }, index: number) => (
                        <TreeItem
                          key={item.id}
                          item={item}
                          depth={1}
                          orderNumber={`${index + 1}`}
                          isExpanded={expandedItems.has(item.id)}
                          onToggleExpand={toggleExpanded}
                          onEdit={openItemFromView}
                          onDelete={actions.handleDelete}
                          onUpdateStatus={(id, status) => actions.handleInlineUpdate(id, { status })}
                          onAddChild={handleAddChild}
                          onMoveToSpace={(id) => setMoveItemId(id)}
                          onDuplicateToSpace={(id) => setDuplicateItemId(id)}
                          onConvertToSpace={actions.handleConvertToSpace}
                          onSelfAssign={handleSelfAssign}
              onMerge={actions.handleMerge}
              onAbsorbChildren={actions.handleAbsorbChildren}
              onSplitDescription={actions.handleSplitDescription}
              onOpen={actions.handleOpen}

              onOpenInNewTab={actions.handleOpenInNewTab}
                          spaceId={group.spaceId}
                          isOver={overId === item.id}
                          onMove={actions.handleMove}
                          globalOverId={overId}
                          globalDropMode={dropMode}
                          globalDropPosition={dropPosition}                          expandedItems={expandedItems}
                          canEdit={false}
                          highlightType={activeTypeFilter}
                          highlightStatus={activeStatusFilter}
                          highlightColor={highlightColor}
                          searchMatchIds={searchMatchIds}
                          statusColorMap={statusColorMap}
                          statusLabelMap={statusLabelMap}
                        />
                      ))}
                    </div>
                  ))}
                  {activeId && (
                    <RootDropZone isOver={overId === 'root'} />
                  )}
                </div>
              </div>
              <DragOverlay dropAnimation={null}>
                {activeItem ? (
                  <div className="flex items-center gap-2 px-3 py-2 bg-card border-2 border-primary rounded-md shadow-xl max-w-xs">
                    {TYPE_ICONS[activeItem.type] && (
                      <span className="w-4 h-4 text-muted-foreground">
                        {(() => { const Icon = TYPE_ICONS[activeItem.type]; return <Icon className="w-4 h-4" />; })()}
                      </span>
                    )}
                    <span className="truncate font-medium">{activeItem.title}</span>
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
            </div>
          )}
        </div>
      </div>

      {/* Edit modal */}
      <ItemEditModal
        isOpen={!!editingItemId}
        onClose={() => { setEditingItemId(null); setItemOpenMode(undefined); }}
        initialMode={itemOpenMode}
        spaceId={(() => {
          const editItem = allItems.find((i: Item) => i.id === editingItemId);
          return editItem?.spaceId || spaceId!;
        })()}
        itemId={editingItemId}
        allItems={allItems}
        referentiels={referentiels}
        canEdit={canEdit}
        spaceRole={space?.role}
        spaceName={space?.name}
        communityName={space?.community?.name}
        onNavigate={setEditingItemId}
        onDelete={actions.handleDelete}
        onConvertToSpace={actions.handleConvertToSpace}
        onMerge={actions.handleMerge}
        onAbsorbChildren={actions.handleAbsorbChildren}
        onSplitDescription={actions.handleSplitDescription}
      />


      {canEdit && (
        <>
          {/* Move to space modal (single item) */}
          <MoveToSpaceModal isOpen={!!moveItemId} onClose={() => setMoveItemId(null)} currentSpaceId={spaceId!} itemIds={moveItemId ? [moveItemId] : undefined} />

          {/* Duplicate to space modal (single item) */}
          <DuplicateToSpaceModal isOpen={!!duplicateItemId} onClose={() => setDuplicateItemId(null)} currentSpaceId={spaceId!} itemIds={duplicateItemId ? [duplicateItemId] : undefined} />

          {/* Insert item template modal (root-level, from toolbar) */}
          <InsertTemplateModal
            isOpen={showInsertTemplateModal}
            onClose={() => setShowInsertTemplateModal(false)}
            spaceId={spaceId!}
            allItems={allItems}
            onCreated={handleInsertTemplateCreated}
          />
        </>
      )}

      {/* Convert to space modal */}
      <ConvertToSpaceModal
        isOpen={!!actions.convertingItem}
        onClose={() => actions.setConvertingItem(null)}
        onConfirm={actions.confirmConvertToSpace}
        itemTitle={actions.convertingItem?.title || ''}
        childCount={actions.convertingItem?.childCount || 0}
        isPending={actions.convertToSpacePending}
      />

      {/* Delete confirmation modal */}
      <DeleteConfirmModal
        isOpen={!!actions.deletingItem}
        onClose={() => actions.setDeletingItem(null)}
        onConfirm={actions.confirmDelete}
        itemTitle={actions.deletingItem?.title || ''}
        itemType={actions.deletingItem?.type || 'UNDEFINED'}
        childCount={actions.deletingItem?.childCount || 0}
        contributionCount={actions.deletingItem?.contributionCount || 0}
        description={actions.deletingItem?.description}
        status={actions.deletingItem?.status}
        priority={actions.deletingItem?.priority}
        dueDate={actions.deletingItem?.dueDate}
        startDate={actions.deletingItem?.startDate}
        endDate={actions.deletingItem?.endDate}
        url={actions.deletingItem?.url}
        assignedToName={actions.deletingItem?.assignedToName}
        tags={actions.deletingItem?.tags}
      />

      {/* Merge item modal */}
      <MergeItemModal
        isOpen={!!actions.mergingItemId}
        onClose={() => actions.setMergingItemId(null)}
        sourceItem={allItems.find(i => i.id === actions.mergingItemId) || null}
        allItems={allItems}
        spaceId={spaceId!}
        canManageItem={canEditItem}
      />

      {/* Éclater / Absorber : choix des sections ou des sous-éléments, un par un */}
      <ItemPartsPickModal
        mode={actions.pendingParts?.mode ?? null}
        itemId={actions.pendingParts?.id ?? null}
        itemSpaceId={allItems.find(i => i.id === actions.pendingParts?.id)?.spaceId || spaceId!}
        itemTitle={allItems.find(i => i.id === actions.pendingParts?.id)?.title}
        childItems={actions.pendingParts?.mode === 'absorb'
          ? allItems.filter(i => i.parentId === actions.pendingParts!.id).sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
          : []}
        onClose={() => actions.setPendingParts(null)}
        onConfirm={actions.confirmParts}
        isPending={actions.partsPending}
      />

      {/* Glisser vers un autre espace : Déplacer (par défaut) ou Dupliquer, descendants au choix */}
      <CrossSpaceDropDialog
        drop={actions.pendingCrossSpaceMove}
        onClose={() => actions.setPendingCrossSpaceMove(null)}
        onChoose={(mode, includeChildren) => {
          const m = actions.pendingCrossSpaceMove!;
          actions.setPendingCrossSpaceMove(null);
          actions.executeCrossSpaceMove(m.itemId, m.sourceSpaceId, m.targetSpaceId, includeChildren, m.updates, mode);
        }}
      />

      {/* Dépôt MindMap sous un élément d'un autre espace : confirmation seulement si des relations sont coupées */}
      <Modal
        isOpen={!!actions.pendingUnderItemMove}
        onClose={() => actions.setPendingUnderItemMove(null)}
        title="Déplacer vers un autre espace"
        size="small"
        devName="UnderItemMoveModal"
      >
        {actions.pendingUnderItemMove && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 p-3 bg-muted rounded-md">
              <FolderInput className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              <span className="font-semibold truncate">{actions.pendingUnderItemMove.itemTitle}</span>
            </div>
            <p className="text-sm text-muted-foreground">
              L'élément et ses sous-éléments passent dans <strong>{actions.pendingUnderItemMove.targetSpaceName}</strong>,
              sous <strong>{actions.pendingUnderItemMove.targetTitle}</strong>. Ses tags suivent.
            </p>
            <div className="flex items-start gap-2 p-3 bg-yellow-50 border border-yellow-200 rounded-md text-sm text-yellow-800">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>
                <strong>{actions.pendingUnderItemMove.cutRelations}</strong> relation{actions.pendingUnderItemMove.cutRelations > 1 ? 's' : ''} avec
                des éléments qui restent dans l'espace d'origine {actions.pendingUnderItemMove.cutRelations > 1 ? 'seront supprimées' : 'sera supprimée'}.
              </span>
            </div>
            <div className="flex flex-col gap-2 pt-2">
              <Button
                className="w-full"
                onClick={() => {
                  const m = actions.pendingUnderItemMove!;
                  actions.setPendingUnderItemMove(null);
                  actions.executeMoveUnderItem(m.itemId, m.targetItemId);
                }}
              >
                Déplacer et supprimer {actions.pendingUnderItemMove.cutRelations > 1 ? 'ces relations' : 'cette relation'}
              </Button>
              <Button variant="ghost" className="w-full" onClick={() => actions.setPendingUnderItemMove(null)}>
                Annuler
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Status propagation confirmation */}
      <StatusPropagationModal
        isOpen={!!actions.pendingStatusPropagation}
        itemTitle={actions.pendingStatusPropagation?.itemTitle || ''}
        childCount={actions.pendingStatusPropagation?.childCount || 0}
        onPropagate={() => actions.confirmStatusPropagation()}
        onKeepOnly={() => actions.setPendingStatusPropagation(null)}
        onCancel={() => actions.cancelStatusPropagation()}
      />
    </div>
  );
}
