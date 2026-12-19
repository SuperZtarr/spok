/*
 * ProcessView — canevas d'un élément Process (type PROCESS, 2026-11-21 ; avant : un process unique par espace) : on y
 * pose des éléments de tous les espaces lisibles, puis on les relie par de vraies relations SPOK.
 * - En-tête : bandeau commun ItemPageHeader (le même que la page d'un article, 2026-11-26) — « Retour » (onBack : là
 *   d'où l'on vient, cf. SpacePage), titre (texte), sélecteur Lire | Modifier | Composer (ItemModeSwitch, le même
 *   que la fiche et la page d'un article — vocabulaire unique 2026-11-26) : Lire = canevas en consultation (rien ne se
 *   modifie, panneau masqué), Modifier = fiche de l'élément Process (onOpenProcess), Composer = canevas modifiable
 *   (composing, onComposingChange) ; Modifier et Composer seulement si canEditProcess. Avant : titre cliquable.
 * - Barre de vue : data-compact="600" (index.css) — libellés masqués (icônes seules) puis défilement si la place manque.
 * - Données : useProcessCanvas(spaceId, processId) — places, couloirs, relations entre éléments montrés, droit de
 *   modifier (canEditProcess). Un élément devenu illisible pour la personne qui l'a posé est une case « indisponible ».
 * - Panneau gauche (ProcessUnplacedPanel) : éléments de l'espace du process non posés (spaceItems, unplacedItems), à
 *   glisser sur le canevas ; bouton « Ajouter d'un autre espace » → modale commune AddItemsDialog (2026-12-10, même
 *   forme que la séance) : recherche, l'élément choisi est posé au centre de la vue ; ou parcours d'un espace à cocher,
 *   les cochés posés autour du centre en cascade (pickManyElsewhere), les « moins visibles » confirmés ensemble.
 *   Élément moins visible que le process (409 LESS_VISIBLE) → ConfirmModal puis nouvelle pose confirmée (texte : process.help.ts, hints.lessVisible).
 * - Double-clic sur le vide : onCreateNote() crée un élément dans l'espace du process (fiche ouverte), posé au point cliqué ;
 *   avec titleOnDoubleClick (fiche de l'élément, 2026-12-10) un champ de titre s'ouvre là (NewTitleInput), création
 *   seulement avec un titre — jamais d'élément sans nom.
 * - « Texte » du panneau : titre demandé d'abord, puis onCreateNote(titre) — élément sans fiche, posé au centre, en
 *   cascade si l'on enchaîne (quickCreate).
 * - Tirer d'une poignée vers un autre nœud : RelationCreateDialog → relation créée dans l'espace de l'élément source
 *   (connu seulement si le lecteur peut l'ouvrir, sinon message relationBlocked) ; clic sur une flèche :
 *   RelationEditDialog (modifier / supprimer), même règle.
 * - Question (type QUESTION, demande Thomas 2026-11-21) : losange (ProcessNode) ; ses réponses qui renvoient à un
 *   élément posé sont des flèches en pointillés étiquetées (buildQuestionEdges), réponse retenue en vert — non modifiables ici.
 * - Menu ⋯ d'un nœud : Lire (fiche en lecture, si le lecteur peut l'ouvrir ; registre itemActions), Poser une autre fois
 *   (Process), Définir comme couloir, Retirer du process / Retirer cet exemplaire (l'élément n'est pas supprimé). Les
 *   autres actions (statut, déplacement…) se font depuis la fiche : l'élément peut venir d'un autre espace.
 * - Places multiples (2026-12-09, élément SPOK cmvr6xz220012w0k312jy1p67) : sur un Process, un élément peut être posé
 *   plusieurs fois ; le nœud xyflow d'une place a pour id celui de la place (PlacedItem.key), pastille « ×n » sur chaque
 *   exemplaire ; une relation se dessine entre les deux exemplaires les plus proches (endpointsByItem → closestPair).
 *   Schéma : une seule place par élément, nœud = id de l'élément (keyOf retrouve sa place).
 * - Clic sur un élément : onOpenItem (SpacePage : fiche dans l'espace courant, ou nouvel onglet pour un autre espace).
 * - Filtres type/statut et recherche de la barre d'espace : surbrillance (dim), jamais de retrait de nœud.
 * - Zoom au pincement du pad à vitesse normale hors macOS : useTrackpadPinchZoom (mêmes bornes que <ReactFlow>).
 * - Bouton « Réorganiser en processus » (canEditProcess) : layoutAsProcess (colonnes par rang « Bloque » / « Permet »)
 *   appliqué directement (sans confirmation), enregistré en un appel (placeMany), puis recadrage.
 * - Couloirs (2026-10-21) : « Définir comme couloir » fait d'un élément une bande nommée (ProcessLaneNode, nœud de
 *   groupe placé en tête de liste) ; les membres ont parentId = lane-<id> et x/y relatifs. Fin de glisser / dépôt /
 *   double-clic : toStored choisit le couloir sous le centre du nœud (findLaneAt), sinon libre. Retirer un couloir
 *   rend ses membres libres à leur place à l'écran. Rangement purement visuel.
 * - Liens et couloirs : un lien vers / depuis l'élément d'un couloir est gardé, rattaché au couloir (sous-processus) ;
 *   un couloir replié (préférence locale, localStorage process-collapsed-lanes:<process>) masque ses éléments et
 *   rattache leurs liens au couloir (endpointOverrides de buildProcessEdges) ; ses liens internes sont masqués.
 * Pas d'autre disposition automatique : hors ce bouton, la place choisie par l'utilisateur fait foi.
 * - Schéma (type SCHEMA ; view.grouping = 'containers', registre des types) : même canevas, sans couloirs ni
 *   « Réorganiser en processus ». Un parent posé est un conteneur qui entoure ses enfants posés (2026-12-04, synchronisé
 *   dans les deux sens ; calcul : schema-utils.ts, nœud : SchemaContainerNode) : glisser une case dans un conteneur en
 *   fait un enfant de son élément, la sortir sur le vide lui retire ce parent (reparent = route de l'élément : droits,
 *   même espace, boucle ; sinon retour en place + message) ; poser un élément pose aussi ses descendants dedans
 *   (placeDescendants) ; un conteneur déplacé emmène son contenu (places absolues enregistrées en un appel) ;
 *   redimensionnable ; « Définir comme conteneur » = conteneur même vide. Menu ⋯ : « Concrétiser… » (ConcretizeDialog,
 *   la case change de type sur place). Libellés (couloir / conteneur, process / schéma) : hints de process.help.ts.
 *   Pose au centre (« + », « Texte », autre espace, « Définir comme conteneur » du panneau ; 2026-12-19) : placeAtCenter,
 *   jamais dans un conteneur (freeSpotOutside, vue recentrée), donc sans changer le parent ; glisser et double-clic, si.
 *   Textes propres au schéma : canvasHint.
 * « Réorganiser en processus » : violet, famille « réorganisation » de constants/actionColors (décision Thomas 2026-12-04).
 */
import { matchesStatus, matchesType } from '../../lib/itemHighlight';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow, ReactFlowProvider, Background, Controls, useNodesState, useReactFlow, useStore,
  type Connection, type Edge, type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { CalendarCheck, Copy, Group, Rows3, Undo2, Wand2, X } from 'lucide-react';
import { ACTION_BUTTON_CLASS } from '../../constants/actionColors';
import { HelpHint } from '../../help/HelpHint';
import { NewTitleInput } from '../ElementTray';
import { help as processHelp } from './help/process.help';
import type { Item, SpaceReferentiels } from '@spok/shared';
import { DEFAULT_REFERENTIELS, concretizeTargetTypes } from '@spok/shared';
import { ApiError, itemsApi } from '../../lib/api';
import { useProcessCanvas } from '../../hooks/useProcessCanvas';
import { useTrackpadPinchZoom } from '../../hooks/useTrackpadPinchZoom';
import type { ItemActionGroup } from '../ui/ItemActionMenu';
import { ViewHelpButton } from '../ViewHelpButton';
import { ItemModeSwitch } from '../ui/ItemModeSwitch';
import { ItemPageHeader } from '../ui/ItemPageHeader';
import { itemAction } from '../../constants/itemActions';
import { EmptyHelp } from '../../help/EmptyHelp';
import { ConfirmModal } from '../ConfirmModal';
import { AddItemsDialog } from '../AddItemsDialog';
import { RelationCreateDialog } from '../relations/RelationCreateDialog';
import { RelationEditDialog } from '../relations/RelationEditDialog';
import { getStatusColor, tailwindBgToHex } from './mindmap-utils';
import {
  buildProcessEdges, buildQuestionEdges, canvasItemOf, layoutAsProcess, computeLaneLayout, findLaneAt, assignEdgeChannels,
  placedFromView, unplacedItems,
  PROCESS_NODE_WIDTH, PROCESS_NODE_HEIGHT, type CanvasItem, type PlacedItem, type ProcessPosition, type NodeBox, type EdgeEndpoint,
} from './process-utils';
import { ProcessNode, type ProcessFlowNode } from './ProcessNode';
import { ProcessLaneNode, type ProcessLaneFlowNode } from './ProcessLaneNode';
import { RelationEdge } from './RelationEdge';
import { ProcessUnplacedPanel, PROCESS_DRAG_TYPE } from './ProcessUnplacedPanel';
import { ConcretizeDialog } from './ConcretizeDialog';
import { SchemaContainerNode, type SchemaContainerFlowNode } from './SchemaContainerNode';
import {
  computeSchemaLayout, boxesInDrawOrder, descendantsOf, findContainerAt, freeSpotOutside, layoutSubtree, type SchemaBox,
  CONTAINER_DEFAULT_WIDTH, CONTAINER_DEFAULT_HEIGHT,
} from './schema-utils';

const NODE_TYPES = { process: ProcessNode, lane: ProcessLaneNode, container: SchemaContainerNode };
/** Schéma : au plus tant de descendants posés d'un coup avec un élément */
const MAX_DESCENDANTS = 100;
// Arête partagée avec la MindMap : icône de commentaire + infobulle (ne pas la modifier ici, zone fragile MindMap)
const EDGE_TYPES = { relation: RelationEdge };
type CanvasNode = ProcessFlowNode | ProcessLaneFlowNode | SchemaContainerFlowNode;
const laneNodeId = (laneId: string) => `lane-${laneId}`;
const PROCESS_MIN_ZOOM = 0.2;
const PROCESS_MAX_ZOOM = 2;
/** Infobulles et messages — textes dans la fiche d'aide (process.help.ts, hints). */
const PH = processHelp.hints!;

const errorCode = (e: unknown) => (e instanceof ApiError ? e.code ?? (e.details as { code?: string } | undefined)?.code : undefined);

export interface ProcessViewProps {
  /** Espace de l'élément Process */
  spaceId: string;
  processId: string;
  processTitle?: string;
  /** Éléments de l'espace du process (panneau « Non placés ») */
  spaceItems: Item[];
  /** spaceItems pas encore chargés : le panneau le dit au lieu de « tous posés » */
  spaceItemsLoading?: boolean;
  referentiels?: SpaceReferentiels;
  highlightType?: string[];
  highlightStatus?: string[];
  searchMatchIds?: Set<string>;
  /** Ouvre la fiche d'un élément du canevas (seulement si le lecteur peut l'ouvrir) ; mode 'read' depuis « Lire » */
  onOpenItem: (item: CanvasItem, mode?: 'read' | 'edit') => void;
  /** Double-clic : crée un élément dans l'espace du process et ouvre sa fiche */
  onCreateNote?: (title?: string) => Promise<{ id: string }>;
  /** Double-clic : demander le titre sur place avant de créer (fiche de l'élément, où aucune fiche ne s'ouvre ensuite) */
  titleOnDoubleClick?: boolean;
  /** « Retour » du bandeau : là d'où l'on vient (vue d'origine), sinon la liste des process (SpacePage) */
  onBack?: () => void;
  /** « Modifier » du sélecteur : ouvre la fiche de l'élément Process */
  onOpenProcess?: () => void;
  /** Canevas en composition (modifiable) ; sinon en consultation (« Lire ») — mode gardé dans l'adresse par SpacePage */
  composing?: boolean;
  onComposingChange?: (composing: boolean) => void;
  /** Affiché dans la fiche (ItemEditModal, Lire / Composer d'un process — 2026-11-26) : sans bandeau propre, le
   *  sélecteur de la fiche commande le mode */
  embedded?: boolean;
  onStartTour?: () => void;
  pulseHelp?: boolean;
}

export function ProcessView(props: ProcessViewProps) {
  return (
    <ReactFlowProvider>
      <ProcessCanvas {...props} />
    </ReactFlowProvider>
  );
}

function ProcessCanvas({
  spaceId, processId, processTitle, spaceItems, spaceItemsLoading = false, referentiels,
  highlightType, highlightStatus, searchMatchIds,
  onOpenItem, onCreateNote, titleOnDoubleClick = false, onBack, onOpenProcess, composing = false, onComposingChange, embedded = false, onStartTour, pulseHelp,
}: ProcessViewProps) {
  const {
    view, isLoading, isError, move, placeNew, remove, placeMany, addLane, reorderLanes, removeLane, moveLanes,
    createRelation, updateRelation, deleteRelation, concretize, reparent,
  } = useProcessCanvas(spaceId, processId);
  // Schéma : regroupement en conteneurs (sinon couloirs de Process) — tiré du registre des types par l'API
  const containers = view?.grouping === 'containers';
  /** Texte du process, ou sa version pour un schéma */
  const canvasHint = (process: string, schema: string) => PH[containers ? schema : process];
  // Droit de modifier le process ; le canevas ne se modifie qu'en « Composer » (sinon consultation)
  const canEditProcess = !!view?.canEditProcess;
  const canEdit = canEditProcess && composing;
  const { screenToFlowPosition, fitView, setCenter } = useReactFlow();
  // Zoom courant : la grille de points compense le zoom pour garder la même taille à l'écran
  const zoom = useStore((s) => s.transform[2]) || 1;
  const canvasRef = useRef<HTMLDivElement>(null);
  useTrackpadPinchZoom(canvasRef, PROCESS_MIN_ZOOM, PROCESS_MAX_ZOOM);
  const statuses = referentiels?.statuses ?? DEFAULT_REFERENTIELS.statuses;
  const [notice, setNotice] = useState<string | null>(null);

  const relations = useMemo(() => view?.relations ?? [], [view]);
  // Couloirs dans l'ordre d'empilement, avec l'élément qui les nomme
  // Schéma : pas de couloir (un parent posé fait office de conteneur)
  const lanes = useMemo(
    () => (containers ? [] : [...(view?.lanes ?? [])]).sort((a, b) => a.position - b.position)
      .map((l) => ({ id: l.id, itemId: l.itemId, position: l.position, x: l.x, y: l.y, item: canvasItemOf(l.itemId, l.item) })),
    [view, containers],
  );
  const placed = useMemo(() => placedFromView(view), [view]);
  const unplaced = useMemo(() => unplacedItems(spaceItems, view, processId), [spaceItems, view, processId]);
  const itemById = useMemo(() => {
    const map = new Map<string, CanvasItem>();
    for (const p of placed) map.set(p.item.id, p.item);
    for (const l of lanes) map.set(l.itemId, l.item);
    return map;
  }, [placed, lanes]);
  const takenIds = useMemo(() => new Set([processId, ...itemById.keys()]), [processId, itemById]);
  // Nombre de places de chaque élément (pastille « ×n ») ; place d'un élément sur un Schéma (une seule) : keyOf
  const copiesOf = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of placed) m.set(p.item.id, (m.get(p.item.id) ?? 0) + 1);
    return m;
  }, [placed]);
  const keyOfItem = useMemo(() => new Map(placed.map((p) => [p.item.id, p.key])), [placed]);
  const keyOf = useCallback((itemId: string) => keyOfItem.get(itemId) ?? itemId, [keyOfItem]);

  // Couloirs repliés : préférence locale (par process et par navigateur), non partagée entre membres
  const collapsedKey = `process-collapsed-lanes:${processId}`;
  const [collapsedLaneIds, setCollapsedLaneIds] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(collapsedKey) || '[]')); } catch { return new Set(); }
  });
  const toggleLaneCollapse = useCallback((laneId: string) => setCollapsedLaneIds((prev) => {
    const next = new Set(prev);
    if (next.has(laneId)) next.delete(laneId); else next.add(laneId);
    try { localStorage.setItem(collapsedKey, JSON.stringify([...next])); } catch { /* stockage indisponible */ }
    return next;
  }), [collapsedKey]);

  const laneLayout = useMemo(() => computeLaneLayout(lanes, placed, collapsedLaneIds), [lanes, placed, collapsedLaneIds]);
  // Schéma : boîtes des parents en conteneurs (repli : même préférence locale, par id d'élément)
  const schemaBoxes = useMemo(
    () => (containers && view
      ? computeSchemaLayout(view.nodes.map((n) => ({
          id: n.itemId, parentId: n.item?.parentId ?? null, x: n.x, y: n.y, container: n.container, width: n.width, height: n.height,
        })), collapsedLaneIds)
      : new Map<string, SchemaBox>()),
    [containers, view, collapsedLaneIds],
  );
  // Origine de chaque couloir sur le canevas (empilé ou déplacé) : les membres y sont relatifs
  const laneOriginById = useMemo(() => new Map(laneLayout.lanes.map((l) => [l.id, { x: l.x, y: l.y }])), [laneLayout]);
  const laneOrigin = useCallback((laneId: string | null | undefined) => (laneId && laneOriginById.get(laneId)) || { x: 0, y: 0 }, [laneOriginById]);
  // Membres des couloirs repliés : masqués, leurs liens rattachés au couloir
  const isHidden = useCallback((p: PlacedItem) => (containers
    ? !!schemaBoxes.get(p.item.id)?.hidden
    : !!p.laneId && collapsedLaneIds.has(p.laneId)), [containers, schemaBoxes, collapsedLaneIds]);
  // Boîtes absolues des nœuds affichés (éléments et couloirs) : servent à donner une voie propre à chaque flèche
  const nodeBoxes = useMemo(() => {
    const boxes = new Map<string, NodeBox>();
    for (const l of laneLayout.lanes) boxes.set(laneNodeId(l.id), { x: l.x, y: l.y, width: l.width, height: l.height });
    const origin = new Map(laneLayout.lanes.map((l) => [l.id, l]));
    if (containers) {
      for (const b of schemaBoxes.values()) if (!b.hidden) boxes.set(b.id, { x: b.absX, y: b.absY, width: b.width, height: b.height });
      return boxes;
    }
    for (const p of placed) {
      if (isHidden(p)) continue;
      const o = p.laneId ? origin.get(p.laneId) : undefined;
      boxes.set(p.key, { x: p.x + (o?.x ?? 0), y: p.y + (o?.y ?? 0), width: PROCESS_NODE_WIDTH, height: PROCESS_NODE_HEIGHT });
    }
    return boxes;
  }, [laneLayout, placed, isHidden, containers, schemaBoxes]);
  // Nœuds qui représentent chaque élément, avec leur centre : ses places affichées, son couloir (sous-processus), le
  // couloir replié (Process) ou le conteneur replié le plus haut (Schéma) qui masque une place
  const endpointsByItem = useMemo(() => {
    const map = new Map<string, EdgeEndpoint[]>();
    const add = (itemId: string, nodeId: string) => {
      const box = nodeBoxes.get(nodeId);
      if (!box) return;
      const list = map.get(itemId) ?? [];
      if (!list.some((e) => e.nodeId === nodeId)) list.push({ nodeId, x: box.x + box.width / 2, y: box.y + box.height / 2 });
      map.set(itemId, list);
    };
    for (const l of lanes) add(l.itemId, laneNodeId(l.id));
    for (const p of placed) {
      if (!isHidden(p)) { add(p.item.id, containers ? p.item.id : p.key); continue; }
      if (!containers) { add(p.item.id, laneNodeId(p.laneId!)); continue; }
      let cur = schemaBoxes.get(p.item.id);
      while (cur?.hidden && cur.parentId) cur = schemaBoxes.get(cur.parentId);
      if (cur) add(p.item.id, cur.id);
    }
    return map;
  }, [nodeBoxes, lanes, placed, isHidden, containers, schemaBoxes]);
  const edges = useMemo(() => {
    const titleOf = (id: string) => itemById.get(id)?.title || 'Sans titre';
    const endpointsOf = (id: string) => endpointsByItem.get(id) ?? [];
    const relationEdges = assignEdgeChannels(
      buildProcessEdges(relations, endpointsOf, titleOf),
      nodeBoxes,
      // un couloir ou un conteneur englobe ses éléments : ce n'est pas un obstacle
      (id) => !id.startsWith('lane-') && !schemaBoxes.get(id)?.isContainer,
    );
    return [...relationEdges, ...buildQuestionEdges(placed, endpointsOf)];
  }, [relations, endpointsByItem, itemById, nodeBoxes, placed, schemaBoxes]);

  /** Position absolue (canevas) → position enregistrée : relative au couloir sous le centre du nœud, ou libre. */
  const toStored = useCallback((abs: { x: number; y: number }): { x: number; y: number; laneId: string | null } => {
    const laneId = findLaneAt(laneLayout, { x: abs.x + PROCESS_NODE_WIDTH / 2, y: abs.y + PROCESS_NODE_HEIGHT / 2 });
    if (!laneId) return { ...abs, laneId: null };
    const o = laneOrigin(laneId);
    return { x: abs.x - o.x, y: abs.y - o.y, laneId };
  }, [laneLayout, laneOrigin]);
  // Extrémités d'une relation pour les modales (titre + statut, affichés en phrase « A bloque B »)
  const relationEnd = (id: string) => {
    const item = itemById.get(id);
    return { title: item?.title || 'Sans titre', status: item?.status ?? undefined };
  };

  // Pose d'un nouvel élément : « moins visible » → confirmation, autre refus → message
  // Case en cours de concrétisation (Schéma) : ConcretizeDialog
  const [concretizing, setConcretizing] = useState<CanvasItem | null>(null);
  // retry : refait la pose confirmée (avec ses suites sur un schéma : parent, descendants)
  const [lessVisible, setLessVisible] = useState<{ retry: () => Promise<boolean> } | null>(null);
  // Pendant une pose groupée : poses refusées « moins visible », confirmées ensemble à la fin
  const lessVisibleBatch = useRef<Array<() => Promise<boolean>> | null>(null);
  const tryPlaceNew = useCallback(async (
    itemId: string, x: number, y: number, laneId: string | null, confirm = false,
    attrs: { container?: boolean } = {}, retry?: () => Promise<boolean>,
  ) => {
    setNotice(null);
    try {
      await placeNew(itemId, x, y, laneId, confirm, attrs);
      return true;
    } catch (e) {
      if (errorCode(e) === 'LESS_VISIBLE') {
        const again = retry ?? (() => tryPlaceNew(itemId, x, y, laneId, true, attrs));
        // Pose de plusieurs éléments : une seule confirmation à la fin, pour tous (pickManyElsewhere)
        if (lessVisibleBatch.current) lessVisibleBatch.current.push(again);
        else setLessVisible({ retry: again });
        return false;
      }
      const code = errorCode(e);
      // Pose groupée d'un schéma : un enfant coché a pu être posé avec son parent — rien à signaler
      if (code === 'ALREADY_PLACED' && lessVisibleBatch.current) return false;
      setNotice(code === 'IS_LANE' ? PH.isLane : code === 'ALREADY_PLACED' ? PH.alreadyPlaced : (e as Error).message);
      return false;
    }
  }, [placeNew]);
  const makeLane = useCallback((itemId: string) => {
    setNotice(null);
    addLane(itemId).catch((e) => setNotice((e as Error).message));
  }, [addLane]);

  // Couloirs : Monter / Descendre / Retirer (membres rendus libres là où ils sont à l'écran)
  const moveLane = useCallback((laneId: string, delta: -1 | 1) => {
    const ids = lanes.map((l) => l.id);
    const i = ids.indexOf(laneId);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorderLanes(ids);
  }, [lanes, reorderLanes]);
  const removeLaneKeepingMembers = useCallback((laneId: string) => {
    const o = laneOrigin(laneId);
    const freed: ProcessPosition[] = placed
      .filter((p) => p.laneId === laneId)
      .map((p) => ({ key: p.key, x: p.x + o.x, y: p.y + o.y, laneId: null }));
    removeLane(laneId, freed);
  }, [placed, laneOrigin, removeLane]);

  const openRef = useRef(onOpenItem);
  openRef.current = onOpenItem;
  // mode : 'read' depuis les menus (« Lire », vocabulaire unique 2026-11-26) ; sans mode = ouverture par défaut (clic)
  const openById = useCallback((id: string, mode?: 'read' | 'edit') => {
    const item = itemById.get(id);
    if (item?.canOpen) openRef.current(item, mode);
  }, [itemById]);

  const laneNodes = useMemo<ProcessLaneFlowNode[]>(() => laneLayout.lanes.map((l, index) => ({
    id: laneNodeId(l.id),
    type: 'lane',
    position: { x: l.x, y: l.y },
    // Déplaçable par son titre seulement (dragHandle) ; ses membres suivent (enfants xyflow)
    draggable: canEdit,
    dragHandle: '.process-lane-handle',
    selectable: false,
    // Entrée / sortie du sous-processus reliables (poignées du couloir)
    connectable: canEdit,
    // pointerEvents none : un nœud déplaçable capterait tous les clics ; la bande reste transparente (pan, double-clic),
    // seul son titre (pointer-events: auto) les reçoit
    style: { width: l.width, height: l.height, pointerEvents: 'none' as const },
    data: {
      laneId: l.id, item: lanes.find((x) => x.id === l.id)!.item, width: l.width, height: l.height, colorIndex: index,
      canEdit, isFirst: index === 0, isLast: index === laneLayout.lanes.length - 1,
      collapsed: l.collapsed,
      memberCount: placed.filter((p) => p.laneId === l.id).length,
      onToggleCollapse: toggleLaneCollapse,
      onOpen: openById,
      onMoveUp: (id: string) => moveLane(id, -1),
      onMoveDown: (id: string) => moveLane(id, 1),
      onRemove: removeLaneKeepingMembers,
    },
  })), [laneLayout, lanes, canEdit, placed, toggleLaneCollapse, openById, moveLane, removeLaneKeepingMembers]);

  const itemNodes = useMemo<ProcessFlowNode[]>(() => placed.filter((p) => !isHidden(p)).map(({ key, item, x, y, laneId }) => {
    const copies = copiesOf.get(item.id) ?? 1;
    const dimmed = (highlightType ? !matchesType(highlightType, item.type) : false)
      || (highlightStatus ? !matchesStatus(highlightStatus, item.status ?? undefined) : false)
      || (searchMatchIds ? !searchMatchIds.has(item.id) : false);
    const menuGroups: ItemActionGroup[] = [
      ...(item.canOpen ? [{ actions: [itemAction('read', () => openById(item.id, 'read'), { id: 'process-open' })] }] : []),
      ...(canEdit ? [{ actions: [
        // Nouvel exemplaire juste à côté, dans le même couloir (2026-12-09)
        ...(item.available ? [{ id: 'process-place-again', label: 'Poser une autre fois', icon: Copy, hint: PH.placeAgain, onClick: () => { void tryPlaceNew(item.id, x + 32, y + 32, laneId ?? null); } }] : []),
        ...(item.available ? [{ id: 'process-lane', label: 'Définir comme couloir', icon: Rows3, onClick: () => makeLane(item.id) }] : []),
        copies > 1
          ? { id: 'process-remove', label: 'Retirer cet exemplaire', icon: Undo2, hint: PH.removePlace, onClick: () => remove(key) }
          : { id: 'process-remove', label: 'Retirer du process', icon: Undo2, onClick: () => remove(key) },
      ] }] : []),
    ];
    return {
      id: key,
      type: 'process',
      position: { x, y },
      ...(laneId ? { parentId: laneNodeId(laneId) } : {}),
      data: {
        item, dimmed, canEdit: canEdit && item.available, menuGroups,
        statusHex: tailwindBgToHex(getStatusColor(item.status ?? undefined, statuses)),
        copies, copiesHint: PH.copies,
      },
    };
  }), [placed, isHidden, copiesOf, canEdit, highlightType, highlightStatus, searchMatchIds, statuses, remove, makeLane, openById, tryPlaceNew]);


  // ── Schéma : parents en conteneurs (2026-12-04) ──
  /** Place enregistrée (absolue) d'un élément posé */
  const storedPos = useCallback((id: string) => {
    const n = view?.nodes.find((x) => x.itemId === id);
    return n ? { x: n.x, y: n.y } : null;
  }, [view]);
  /** Places à enregistrer d'un sous-arbre décalé de (dx, dy) : place affichée (corrige une place de repli), ou
   *  enregistrée pour un élément masqué par un repli */
  const shiftedDescendants = useCallback((id: string, dx: number, dy: number) => descendantsOf(schemaBoxes, id).map((d) => {
    const base = d.hidden ? storedPos(d.id) ?? { x: d.absX, y: d.absY } : { x: d.absX, y: d.absY };
    return { key: keyOf(d.id), x: base.x + dx, y: base.y + dy };
  }), [schemaBoxes, storedPos, keyOf]);
  const removeFromSchema = useCallback((id: string) => {
    // Le contenu reste à l'endroit où il est affiché, libre
    const keep = shiftedDescendants(id, 0, 0);
    if (keep.length) placeMany(keep);
    remove(keyOf(id));
  }, [shiftedDescendants, placeMany, remove, keyOf]);
  const setContainerFlag = useCallback((id: string, container: boolean) => {
    const p = storedPos(id);
    if (p) move(keyOf(id), p.x, p.y, undefined, { container });
  }, [storedPos, move, keyOf]);
  // Conteneur redimensionné : boîte relative au conteneur parent (position xyflow) → place absolue + taille
  const resizeSchemaContainer = useCallback((id: string, box: { x: number; y: number; width: number; height: number }) => {
    const b = schemaBoxes.get(id);
    const parent = b?.parentId ? schemaBoxes.get(b.parentId) : undefined;
    move(keyOf(id), (parent?.absX ?? 0) + box.x, (parent?.absY ?? 0) + box.y, undefined, { width: box.width, height: box.height });
  }, [schemaBoxes, move, keyOf]);

  const schemaNodes = useMemo<CanvasNode[]>(() => {
    if (!containers) return [];
    const placedById = new Map(placed.map((p) => [p.item.id, p.item]));
    const out: CanvasNode[] = [];
    for (const b of boxesInDrawOrder(schemaBoxes)) {
      const item = placedById.get(b.id);
      if (!item || b.hidden) continue;
      const dimmed = (highlightType ? !matchesType(highlightType, item.type) : false)
        || (highlightStatus ? !matchesStatus(highlightStatus, item.status ?? undefined) : false)
        || (searchMatchIds ? !searchMatchIds.has(item.id) : false);
      const kids = descendantsOf(schemaBoxes, b.id);
      const canConcretize = item.available && item.canEdit && !!item.spaceId && !concretizeTargetTypes().includes(item.type as never);
      const menuGroups: ItemActionGroup[] = [
        ...(item.canOpen ? [{ actions: [itemAction('read', () => openById(item.id, 'read'), { id: 'process-open' })] }] : []),
        ...(canEdit ? [{ actions: [
          ...(canConcretize ? [{ id: 'schema-concretize', label: 'Concrétiser…', icon: CalendarCheck, onClick: () => setConcretizing(item) }] : []),
          ...(!b.isContainer && item.available
            ? [{ id: 'schema-container', label: 'Définir comme conteneur', icon: Group, onClick: () => setContainerFlag(item.id, true) }] : []),
          // Conteneur vide marqué à la main : redevient une case
          ...(b.isContainer && kids.length === 0
            ? [{ id: 'schema-uncontainer', label: 'Ne plus être un conteneur', icon: X, onClick: () => setContainerFlag(item.id, false) }] : []),
          { id: 'process-remove', label: 'Retirer du schéma', icon: Undo2, onClick: () => removeFromSchema(item.id) },
        ] }] : []),
      ];
      const common = { id: b.id, position: { x: b.relX, y: b.relY }, ...(b.parentId ? { parentId: b.parentId } : {}) };
      if (b.isContainer) {
        out.push({
          ...common,
          type: 'container',
          width: b.width,
          height: b.height,
          draggable: canEdit,
          dragHandle: '.schema-container-handle',
          selectable: false,
          connectable: canEdit,
          // Corps transparent aux clics (pan, double-clic) ; titre et poignées les réactivent
          style: { pointerEvents: 'none' as const },
          data: {
            item, depth: b.depth, canEdit: canEdit && item.available, collapsed: b.collapsed, memberCount: kids.length, dimmed,
            menuGroups, minWidth: b.minWidth, minHeight: b.minHeight,
            onToggleCollapse: toggleLaneCollapse, onOpen: (id: string) => openById(id), onResize: resizeSchemaContainer,
          },
        } as SchemaContainerFlowNode);
      } else {
        out.push({
          ...common,
          type: 'process',
          data: { item, dimmed, canEdit: canEdit && item.available, menuGroups, statusHex: tailwindBgToHex(getStatusColor(item.status ?? undefined, statuses)) },
        } as ProcessFlowNode);
      }
    }
    return out;
  }, [containers, placed, schemaBoxes, highlightType, highlightStatus, searchMatchIds, canEdit, statuses, openById, setContainerFlag,
    removeFromSchema, toggleLaneCollapse, resizeSchemaContainer]);

  // Les couloirs (groupes) doivent précéder leurs membres dans la liste xyflow (Schéma : conteneur avant son contenu)
  const derivedNodes = useMemo<CanvasNode[]>(
    () => (containers ? schemaNodes : [...laneNodes, ...itemNodes]),
    [containers, schemaNodes, laneNodes, itemNodes],
  );
  const [nodes, setNodes, onNodesChangeBase] = useNodesState<CanvasNode>(derivedNodes);
  useEffect(() => { setNodes(derivedNodes); }, [derivedNodes, setNodes]);
  const onNodesChange = useCallback((changes: NodeChange<CanvasNode>[]) => {
    // Pas de suppression au clavier : retirer passe par le menu, supprimer par la fiche de l'élément
    onNodesChangeBase(changes.filter((c) => c.type !== 'remove'));
  }, [onNodesChangeBase]);

  // Fin de glisser : le couloir sous le centre du nœud le reçoit (x/y relatifs), sinon il devient libre
  // Couloir glissé par son titre : nouvelle position libre (ses membres, relatifs, suivent)
  // Schéma : le conteneur le plus profond sous la case glissée devient son parent (la sortir sur le vide le retire) ;
  // un conteneur emmène son contenu. Refus (droits, autre espace, boucle) → retour en place et message.
  const schemaDragStop = useCallback((node: CanvasNode) => {
    const box = schemaBoxes.get(node.id);
    if (!box) return;
    const parentBox = box.parentId ? schemaBoxes.get(box.parentId) : undefined;
    const absX = (parentBox?.absX ?? 0) + node.position.x;
    const absY = (parentBox?.absY ?? 0) + node.position.y;
    const positions = [{ key: keyOf(node.id), x: absX, y: absY }, ...shiftedDescendants(node.id, absX - box.absX, absY - box.absY)];
    const exclude = new Set([node.id, ...descendantsOf(schemaBoxes, node.id).map((d) => d.id)]);
    const target = findContainerAt(schemaBoxes, {
      x: absX + Math.min(box.width, PROCESS_NODE_WIDTH) / 2, y: absY + Math.min(box.height, PROCESS_NODE_HEIGHT) / 2,
    }, exclude);
    if (target === box.parentId) { placeMany(positions); return; }
    const refuse = (message: string) => { setNotice(message); setNodes(derivedNodes); };
    const item = itemById.get(node.id);
    const targetItem = target ? itemById.get(target) : null;
    if (!item?.canEdit || !item.spaceId) { refuse(PH.reparentNoRight); return; }
    if (targetItem && targetItem.spaceId !== item.spaceId) { refuse(PH.reparentOtherSpace); return; }
    setNotice(null);
    reparent({ itemSpaceId: item.spaceId, itemId: node.id, parentId: target, positions })
      .catch((e) => refuse(`${PH.reparentRefused} ${(e as Error).message}`));
  }, [schemaBoxes, shiftedDescendants, placeMany, itemById, reparent, setNodes, derivedNodes, keyOf]);

  const onNodeDragStop = useCallback((_e: unknown, node: CanvasNode) => {
    if (containers) { schemaDragStop(node); return; }
    if (node.type === 'lane') {
      moveLanes([{ id: node.id.replace(/^lane-/, ''), x: node.position.x, y: node.position.y }]);
      return;
    }
    const o = laneOrigin(node.parentId?.replace(/^lane-/, ''));
    const stored = toStored({ x: node.position.x + o.x, y: node.position.y + o.y });
    move(node.id, stored.x, stored.y, stored.laneId);
  }, [move, toStored, laneOrigin, moveLanes, containers, schemaDragStop]);

  // Schéma : pose les descendants non posés d'un élément, empilés dans lui (layoutSubtree), au plus MAX_DESCENDANTS
  const placeDescendants = useCallback(async (rootId: string, rootSpaceId: string, at: { x: number; y: number }) => {
    const items = rootSpaceId === spaceId ? spaceItems : (await itemsApi.list(rootSpaceId, { pageSize: 1000 })).data;
    if (!items.some((i) => i.parentId === rootId)) return;
    const kidsOf = (id: string) => items.filter((i) => i.parentId === id && !takenIds.has(i.id)).map((i) => i.id);
    const plan = layoutSubtree(rootId, at.x, at.y, kidsOf);
    for (const p of plan.slice(0, MAX_DESCENDANTS)) {
      // Même espace que l'élément posé (déjà accepté) : pas de nouvelle confirmation « moins visible »
      await placeNew(p.id, p.x, p.y, null, true).catch(() => undefined);
    }
    if (plan.length > MAX_DESCENDANTS) setNotice(PH.descendantsCapped);
  }, [spaceId, spaceItems, takenIds, placeNew]);

  /**
   * Pose d'un nouvel élément au point absolu `at` (coin haut-gauche d'une case). Process : dans le couloir sous son
   * centre. Schéma : dans le conteneur sous son centre (il en devient l'enfant, s'il est du même espace), puis ses
   * descendants posés dedans. keepParent : ne rattache à aucun conteneur (pose au centre, placeAtCenter). itemSpaceId : espace de l'élément s'il est connu (sinon celui du process).
   */
  const placeAt = useCallback(async (itemId: string, at: { x: number; y: number }, opts: { container?: boolean; itemSpaceId?: string; keepParent?: boolean } = {}, confirm = false): Promise<boolean> => {
    if (!containers) {
      const stored = toStored(at);
      return tryPlaceNew(itemId, stored.x, stored.y, stored.laneId, confirm);
    }
    const attrs = opts.container ? { container: true } : {};
    const ok = await tryPlaceNew(itemId, at.x, at.y, null, confirm, attrs, () => placeAt(itemId, at, opts, true));
    if (!ok) return false;
    const itemSpaceId = opts.itemSpaceId ?? spaceId;
    const target = opts.keepParent ? null : findContainerAt(schemaBoxes, { x: at.x + PROCESS_NODE_WIDTH / 2, y: at.y + PROCESS_NODE_HEIGHT / 2 });
    const targetItem = target ? itemById.get(target) : null;
    if (target && targetItem) {
      if (targetItem.spaceId !== itemSpaceId) setNotice(PH.reparentOtherSpace);
      else await reparent({ itemSpaceId, itemId, parentId: target, positions: [] }).catch((e) => setNotice(`${PH.reparentRefused} ${(e as Error).message}`));
    }
    await placeDescendants(itemId, itemSpaceId, at);
    return true;
  }, [containers, toStored, tryPlaceNew, spaceId, schemaBoxes, itemById, reparent, placeDescendants]);

  // Dépôt d'un élément glissé depuis le panneau
  const onDragOver = useCallback((e: React.DragEvent) => {
    if (!canEdit || !e.dataTransfer.types.includes(PROCESS_DRAG_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, [canEdit]);
  const onDrop = useCallback((e: React.DragEvent) => {
    const itemId = e.dataTransfer.getData(PROCESS_DRAG_TYPE);
    if (!canEdit || !itemId) return;
    e.preventDefault();
    const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    void placeAt(itemId, { x: pos.x - PROCESS_NODE_WIDTH / 2, y: pos.y - PROCESS_NODE_HEIGHT / 2 });
  }, [canEdit, placeAt, screenToFlowPosition]);

  // Double-clic sur le vide ou dans un couloir : nouvel élément posé au point cliqué (dans le couloir le cas échéant).
  // titleOnDoubleClick (fiche, 2026-12-10) : un champ de titre s'ouvre à cet endroit, l'élément n'est créé qu'avec un titre ;
  // sinon (vue de l'espace) : élément créé tout de suite, l'appelant ouvre sa fiche pour le nommer.
  const [titlePrompt, setTitlePrompt] = useState<{ left: number; top: number; at: { x: number; y: number } } | null>(null);
  const onCanvasDoubleClick = useCallback(async (e: React.MouseEvent) => {
    if (!canEdit || !onCreateNote) return;
    const target = e.target as HTMLElement;
    // Vide, couloir ou conteneur (sur un schéma, l'élément créé devient l'enfant du conteneur)
    if (!target.classList.contains('react-flow__pane') && !target.closest('[data-lane-body]') && !target.closest('[data-schema-container-body]')) return;
    const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    if (titleOnDoubleClick) {
      const rect = canvasRef.current?.getBoundingClientRect();
      setTitlePrompt({ left: e.clientX - (rect?.left ?? 0), top: e.clientY - (rect?.top ?? 0), at: pos });
      return;
    }
    const created = await onCreateNote();
    void placeAt(created.id, pos);
  }, [canEdit, onCreateNote, placeAt, screenToFlowPosition, titleOnDoubleClick]);

  // « Ajouter d'un autre espace » : élément choisi posé au centre de la vue (libre ou dans le couloir sous ce point)
  const [pickerOpen, setPickerOpen] = useState(false);
  // Coin haut-gauche d'une case centrée dans la vue, en coordonnées absolues du canevas
  const absoluteCenter = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const pos = rect ? screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }) : { x: 0, y: 0 };
    return { x: pos.x - PROCESS_NODE_WIDTH / 2, y: pos.y - PROCESS_NODE_HEIGHT / 2 };
  }, [screenToFlowPosition]);
  // Pose sans endroit désigné par l'utilisateur, autour de `at` (centre de la vue). Schéma : hors des conteneurs, pour ne
  // pas changer le parent à son insu ; la vue suit si la place a été décalée. Parent déjà posé : l'élément s'affiche de
  // toute façon dans ce conteneur, pas de décalage.
  const placeAtCenter = useCallback(async (itemId: string, at: { x: number; y: number }, opts: { container?: boolean; itemSpaceId?: string } = {}) => {
    if (!containers) return placeAt(itemId, at, opts);
    const size = opts.container
      ? { width: CONTAINER_DEFAULT_WIDTH, height: CONTAINER_DEFAULT_HEIGHT }
      : { width: PROCESS_NODE_WIDTH, height: PROCESS_NODE_HEIGHT };
    const parentId = spaceItems.find((i) => i.id === itemId)?.parentId;
    const spot = parentId && schemaBoxes.has(parentId) ? at : freeSpotOutside(schemaBoxes, at, size);
    const ok = await placeAt(itemId, spot, { ...opts, keepParent: true });
    if (ok && spot !== at) void setCenter(spot.x + size.width / 2, spot.y + size.height / 2, { zoom, duration: 300 });
    return ok;
  }, [containers, placeAt, spaceItems, schemaBoxes, setCenter, zoom]);
  const pickElsewhere = useCallback(async (itemId: string, itemSpaceId?: string) => {
    if (await placeAtCenter(itemId, absoluteCenter(), { itemSpaceId })) setPickerOpen(false);
  }, [absoluteCenter, placeAtCenter]);
  // Éléments cochés dans la modale (2026-12-10) : posés autour du centre, en cascade (décalage de 24 px, 6 crans) ;
  // ceux refusés « moins visible » attendent une seule confirmation commune, puis sont posés à leur place prévue
  const pickManyElsewhere = useCallback(async (itemIds: string[], itemSpaceId: string) => {
    const center = absoluteCenter();
    lessVisibleBatch.current = [];
    try {
      for (const [i, id] of itemIds.entries()) {
        const k = i % 6;
        await placeAtCenter(id, { x: center.x + k * 24, y: center.y + k * 24 }, { itemSpaceId });
      }
    } finally {
      const pending = lessVisibleBatch.current ?? [];
      lessVisibleBatch.current = null;
      setPickerOpen(false);
      if (pending.length) {
        setLessVisible({ retry: async () => { for (const r of pending) await r(); return true; } });
      }
    }
  }, [absoluteCenter, placeAtCenter]);

  // « Texte » du panneau (titre demandé d'abord, 2026-12-10) : élément du titre tapé, posé au centre sans fiche ; les
  // créations enchaînées (moins de 10 s d'écart) sont décalées en cascade pour ne pas s'empiler (6 crans, puis le centre)
  const quickCascade = useRef({ count: 0, lastAt: 0 });
  const quickCreate = useCallback(async (title: string) => {
    if (!onCreateNote) return;
    const created = await onCreateNote(title);
    const now = Date.now();
    const c = quickCascade.current;
    c.count = now - c.lastAt < 10_000 ? (c.count + 1) % 6 : 0;
    c.lastAt = now;
    const center = absoluteCenter();
    await placeAtCenter(created.id, { x: center.x + c.count * 24, y: center.y + c.count * 24 });
  }, [onCreateNote, absoluteCenter, placeAtCenter]);

  // « Réorganiser en processus » : seule disposition automatique, appliquée directement (décision Thomas 2026-10-21 :
  // pas de confirmation) ; remplace la disposition partagée
  const reorganize = useCallback(() => {
    placeMany(layoutAsProcess(placed, relations, lanes));
    // Couloirs déplacés remis dans la pile (layoutAsProcess range comme si c'était déjà fait)
    const moved = lanes.filter((l) => l.x != null || l.y != null);
    if (moved.length) moveLanes(moved.map((l) => ({ id: l.id, x: null, y: null })));
    setTimeout(() => fitView({ maxZoom: 1, duration: 300 }), 50);
  }, [placeMany, placed, relations, lanes, moveLanes, fitView]);

  // Clic sur un élément : ouvre sa fiche (même geste que la MindMap), s'il est ouvrable
  const onNodeClick = useCallback((e: React.MouseEvent, node: CanvasNode) => {
    if (node.type !== 'process' || (e.target as HTMLElement).closest('.nodrag')) return;
    // Nœud = une place : l'élément est dans ses données
    openById((node.data as { item: CanvasItem }).item.id);
  }, [openById]);

  // Relations : passent par l'espace de l'élément source, connu seulement si le lecteur peut l'ouvrir
  const sourceSpaceOf = useCallback((id: string) => itemById.get(id)?.spaceId ?? null, [itemById]);
  const [pendingConnection, setPendingConnection] = useState<{ source: string; target: string } | null>(null);
  // Nœud → élément : une place (Process : id de la place) ou un couloir (lane-<id>) désigne son élément, avec lequel
  // la relation est créée
  const itemIdOfNode = useMemo(() => new Map<string, string>([
    ...lanes.map((l) => [laneNodeId(l.id), l.itemId] as [string, string]),
    ...placed.map((p) => [containers ? p.item.id : p.key, p.item.id] as [string, string]),
  ]), [lanes, placed, containers]);
  const onConnect = useCallback((c: Connection) => {
    const source = c.source ? itemIdOfNode.get(c.source) ?? c.source : null;
    const target = c.target ? itemIdOfNode.get(c.target) ?? c.target : null;
    if (!source || !target || source === target) return;
    if (!sourceSpaceOf(source)) { setNotice(PH.relationBlocked); return; }
    setPendingConnection({ source, target });
  }, [itemIdOfNode, sourceSpaceOf]);

  const [editingEdge, setEditingEdge] = useState<{ relationId: string; source: string; target: string; type: string; label: string } | null>(null);
  const onEdgeClick = useCallback((_e: React.MouseEvent, edge: Edge) => {
    // Flèche d'une réponse de Question : ce n'est pas une relation
    if (!canEdit || (edge.data as { choice?: boolean } | undefined)?.choice) return;
    // Vrais éléments de la relation (source / target de l'arête peuvent être un couloir)
    const d = edge.data as { relationId: string; type: string; label: string; fromItemId: string; toItemId: string };
    if (!sourceSpaceOf(d.fromItemId)) { setNotice(PH.relationBlocked); return; }
    setEditingEdge({ relationId: d.relationId, source: d.fromItemId, target: d.toItemId, type: d.type, label: d.label });
  }, [canEdit, sourceSpaceOf]);

  if (isError) {
    return <div className="p-6 text-sm text-muted-foreground">{PH.notFound}</div>;
  }

  return (
    <div className="flex flex-col h-full">
      {/* Bandeau commun des pages de travail (ItemPageHeader) : le même que la page d'un article (2026-11-26) ;
          « Retour » = là d'où l'on vient (onBack, SpacePage), plus seulement la liste des process */}
      {embedded ? (
        // Dans la fiche : le sélecteur de la fiche commande le mode ; ici seulement Réorganiser (en composition)
        canEdit && !containers && (
          <div className="flex items-center gap-2 px-2 py-1 border-b border-border flex-shrink-0">
            <div className="flex-1" />
            <HelpHint text={PH.reorganize}>
              <button type="button" onClick={reorganize} disabled={placed.length === 0} data-tour="process-reorganize"
                className="inline-flex items-center gap-1 h-8 px-2 rounded text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors disabled:opacity-50 disabled:pointer-events-none">
                <Wand2 className="w-4 h-4 flex-shrink-0" /> Réorganiser en processus
              </button>
            </HelpHint>
          </div>
        )
      ) : (
      <ItemPageHeader
        className="sticky top-0 z-10 px-2 py-1 border-b border-border bg-background flex-shrink-0"
        containerProps={{ id: 'view-header', 'data-compact': '600', 'data-devzone': 'contenu-barre-vue' }}
        back={{ onClick: () => onBack?.() }}
        backHint={canvasHint('back', 'schemaBack')}
        title={processTitle && <span data-tour="process-title">{processTitle}</span>}
        modes={(
          <div className="inline-flex" data-tour="process-modes">
            <ItemModeSwitch size="sm" entries={[
              { mode: 'read', active: !composing, onClick: () => onComposingChange?.(false), hint: PH.readMode },
              ...(canEditProcess ? [
                ...(onOpenProcess ? [{ mode: 'edit' as const, onClick: onOpenProcess, hint: canvasHint('openProcessSheet', 'schemaOpenSheet') }] : []),
                { mode: 'compose' as const, active: composing, onClick: () => onComposingChange?.(true), hint: canvasHint('composeMode', 'schemaComposeMode') },
              ] : []),
            ]} />
          </div>
        )}
        // Réorganiser en processus : Process seulement (un schéma se dispose à la main)
        actions={canEdit && !containers && (
          <HelpHint text={PH.reorganize}>
            <button
              type="button"
              onClick={reorganize}
              disabled={placed.length === 0}
              data-tour="process-reorganize"
              aria-label="Réorganiser en processus"
              className={`${ACTION_BUTTON_CLASS.reorganize} disabled:pointer-events-none`}
            >
              <Wand2 className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="hidden sm:inline vh-label">Réorganiser en processus</span>
            </button>
          </HelpHint>
        )}
        help={<ViewHelpButton viewMode="process" onStartTour={onStartTour} pulse={pulseHelp} />}
      />
      )}
      {notice && (
        <div className="flex items-start gap-2 px-3 py-1.5 text-xs border-b border-border bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" role="status">
          <span className="flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline">Fermer</button>
        </div>
      )}
      <div className="flex flex-1 min-h-0">
        {/* Panneau « Non placés » : seulement en composition (en « Lire », le canevas se consulte) */}
        {canEdit && (
          <ProcessUnplacedPanel
            items={unplaced}
            canEdit={canEdit}
            onAdd={(id) => { void placeAtCenter(id, absoluteCenter()); }}
            onAddText={onCreateNote ? quickCreate : undefined}
            // Schéma : conteneur posé au centre (vide ou avec ses descendants) ; Process : couloir
            onMakeLane={(id) => { if (containers) void placeAtCenter(id, absoluteCenter(), { container: true }); else makeLane(id); }}
            containers={containers}
            loading={spaceItemsLoading}
            onSearchElsewhere={() => setPickerOpen(true)}
          />
        )}
        <div
          ref={canvasRef}
          className="relative flex-1 min-w-0"
          onDragOver={onDragOver}
          onDrop={onDrop}
          onDoubleClick={onCanvasDoubleClick}
          data-tour="process-canvas"
          data-help-zone="process:canevas"
        >
          {titlePrompt && onCreateNote && (
            <div className="absolute z-20 w-64" style={{ left: titlePrompt.left, top: titlePrompt.top }}>
              <NewTitleInput
                keepOpen={false}
                className="shadow-md"
                onClose={() => setTitlePrompt(null)}
                onCreate={async (title) => { const created = await onCreateNote(title); await placeAt(created.id, titlePrompt.at); }}
              />
            </div>
          )}
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            onNodesChange={onNodesChange}
            onNodeDragStop={onNodeDragStop}
            onNodeClick={onNodeClick}
            onConnect={canEdit ? onConnect : undefined}
            onEdgeClick={onEdgeClick}
            nodesDraggable={canEdit}
            nodesConnectable={canEdit}
            edgesFocusable={canEdit}
            zoomOnDoubleClick={false}
            deleteKeyCode={null}
            fitView
            fitViewOptions={{ maxZoom: 1 }}
            minZoom={PROCESS_MIN_ZOOM}
            maxZoom={PROCESS_MAX_ZOOM}
            proOptions={{ hideAttribution: true }}
          >
            {/* Grille de points : repère pour poser, seulement en composition (demande Thomas 2026-11-26) */}
            {/* Points de taille et d'espacement fixes à l'écran (demande Thomas « accentue le contraste ») : la
                bibliothèque réduit les points avec le zoom, et un canevas cadré en vue d'ensemble les rendait invisibles.
                Teinte atténuée (slate-400, 1,5 px) le 2026-12-03 : slate-700 / 2 px était trop présent */}
            {canEdit && <Background gap={18 / zoom} size={1.5 / zoom} color="#94a3b8" />}
            <Controls showInteractive={false} />
          </ReactFlow>
          {!isLoading && placed.length === 0 && lanes.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <EmptyHelp mode="process" title={containers ? 'Schéma vide' : 'Process vide'} text={containers ? PH.schemaEmpty : undefined} className="max-w-sm p-6 text-center" />
            </div>
          )}
        </div>
      </div>

      <AddItemsDialog
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Ajouter d'un autre espace"
        devName="ProcessView/AddElsewhere"
        intro={PH.searchElsewhereIntro}
        spaceId={spaceId}
        search={{ defaultScope: 'community', excludeIds: takenIds, actionLabel: 'Poser', onPick: (hit) => pickElsewhere(hit.id, hit.spaceId) }}
        browse={{ alreadyIds: takenIds, alreadyLabel: 'déjà posé', alreadyDisabled: true, intro: PH.elsewhereBrowseIntro, onAdd: pickManyElsewhere }}
      />
      <ConfirmModal
        isOpen={!!lessVisible}
        onClose={() => setLessVisible(null)}
        onConfirm={() => {
          if (!lessVisible) return;
          const p = lessVisible;
          setLessVisible(null);
          void p.retry().then((ok) => { if (ok) setPickerOpen(false); });
        }}
        title="Élément moins visible"
        message={canvasHint('lessVisible', 'schemaLessVisible')}
        confirmLabel="Poser quand même"
        confirmVariant="default"
      />
      {concretizing && (
        <ConcretizeDialog
          item={{ title: concretizing.title, type: concretizing.type }}
          onConfirm={async (type, dates) => {
            if (!concretizing.spaceId) return;
            await concretize({ itemSpaceId: concretizing.spaceId, itemId: concretizing.id, data: { type, ...dates } });
          }}
          onClose={() => setConcretizing(null)}
        />
      )}
      {pendingConnection && (
        <RelationCreateDialog
          source={relationEnd(pendingConnection.source)}
          target={relationEnd(pendingConnection.target)}
          statusOptions={statuses}
          onSelect={(type, label) => {
            const sourceSpaceId = sourceSpaceOf(pendingConnection.source);
            if (sourceSpaceId) createRelation({ sourceSpaceId, fromId: pendingConnection.source, toId: pendingConnection.target, type, label });
            setPendingConnection(null);
          }}
          onCancel={() => setPendingConnection(null)}
        />
      )}
      {editingEdge && (
        <RelationEditDialog
          source={relationEnd(editingEdge.source)}
          target={relationEnd(editingEdge.target)}
          statusOptions={statuses}
          type={editingEdge.type}
          label={editingEdge.label}
          onSave={(type, label) => {
            const sourceSpaceId = sourceSpaceOf(editingEdge.source);
            if (sourceSpaceId) updateRelation({ sourceSpaceId, itemId: editingEdge.source, relationId: editingEdge.relationId, data: { type, label: label || null } });
            setEditingEdge(null);
          }}
          onDelete={() => {
            const sourceSpaceId = sourceSpaceOf(editingEdge.source);
            if (sourceSpaceId) deleteRelation({ sourceSpaceId, itemId: editingEdge.source, relationId: editingEdge.relationId });
            setEditingEdge(null);
          }}
          onCancel={() => setEditingEdge(null)}
        />
      )}
    </div>
  );
}
