/* Vue Kanban : colonnes par statut (référentiels), DnD des cartes, création rapide.
 * Carte = vignette d'élément commune, format carte (components/item/ItemVignette, règle lib/itemFace.ts, décision
 * Thomas 2026-11-08) : miniature, titre, infos du type, extrait, tags, pastilles de contenus. KanbanCard n'en garde
 * que le cadre : poignées, clignotement (urgent, non vu), menu ⋮ au survol. Ne pas y remettre de rendu par type.
 * Aide : repère unique data-help-zone sur la colonne et la carte, partagé par le mode Aide, le tutoriel et les
 * nouveautés (pilote « élément d'aide », kanban.help.ts). Infobulle du nom de colonne : `hints` de la fiche.
 * Statuts réservés (2026-11-08) : déposer une carte dans la colonne d'un statut non permis pour son type est ignoré.
 * Kanban par famille de statuts (2026-11-19, décision Thomas) : une seule famille à la fois (statuts ordinaires, ou
 * issues des questions) — cartes et colonnes de cette famille seulement ; sélecteur dans la barre de la vue s'il y en a
 * plusieurs (repère kanban:famille) — depuis le 2026-11-20, barre d'onglets pleine largeur sous la barre de la vue,
 * avec le nombre d'éléments de chaque famille (bug « cela dissimule les autres éléments ») —, choix retenu par espace en localStorage. Familles : statusFamilies (@spok/shared),
 * ne pas recalculer ici. Les éléments d'une autre famille restent dans l'espace (ni filtrés ailleurs ni exportés ici).
 * Familles : Éléments, Réunions, Articles, Questions (statuts réservés, 2026-11-19). Un type sans statut (noStatus,
 * typeHasStatus — aucun aujourd'hui) est absent du Kanban. Colonne « Autre statut »
 * (OTHER_COLUMN) : cartes dont le statut n'est pas une colonne de la famille, seulement si besoin, sans dépôt possible.
 * Colonnes, case « Masquer les colonnes vides » (repère kanban:colonnes-vides) et cadre des cartes (contour = priorité,
 * fond = statut) : règles communes des vues en colonnes (./kanbanBoard, 2026-12-02). Un seul tableau remplit la vue
 * (barre horizontale toujours visible en bas) ; avec des portails, chaque tableau garde sa hauteur réglable.
 */
import { useState, useMemo, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  DragStartEvent,
  DragEndEvent,
  DragOverEvent,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  useDraggable,
  closestCenter,
} from '@dnd-kit/core';
import { GripVertical, FolderKanban, GripHorizontal, Printer, FileDown } from 'lucide-react';
import { ItemActionMenu } from '../ui/ItemActionMenu';
import { buildItemMenuGroups, hasChildItems, canSplitItem } from '../../lib/itemMenuGroups';
import { SpaceExportButton } from '../SpaceExportButton';
import { ViewHelpButton } from '../ViewHelpButton';
import type { Item, ItemType, SpaceReferentiels, StatusConfig } from '@spok/shared';
import {
  DEFAULT_REFERENTIELS, GENERAL_STATUS_FAMILY, statusAllowedForType, statusFamilies, statusesForFamily, typeHasStatus, typeInStatusFamily,
} from '@spok/shared';
import { getTypeIcon, getTypeTextColor } from '../../constants/ui';
import { printItem, exportItemPDF } from '../../lib/itemExport';
import { itemFace } from '../../lib/itemFace';
import { ItemVignette } from '../item/ItemVignette';
import { RoleGuard } from '../RoleGuard';
import { EmptyHelp } from '../../help/EmptyHelp';
import { HelpHint } from '../../help/HelpHint';
import { help as kanbanHelp } from './help/kanban.help';
import { KANBAN_COLUMN_CLASS, HideEmptyColumnsToggle, useHideEmptyColumns, visibleColumns } from './kanbanBoard';
import { cardFrameClass, statusColorOf } from '../../lib/cardFrame';

interface PortalGroup {
  spaceId: string;
  spaceName: string;
}

interface KanbanViewProps {
  items: Item[];
  currentSpaceId?: string;
  portalGroups?: PortalGroup[];
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdateStatus: (id: string, status: string) => void;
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
  onMoveItemToSpace?: (itemId: string, sourceSpaceId: string, targetSpaceId: string, updates?: { status?: string; type?: ItemType }) => void;
  referentiels?: SpaceReferentiels;
  canEdit?: boolean;
  canEditItem?: (item: { createdById?: string }) => boolean;
  spaceName?: string;
  viewContainerRef?: React.RefObject<HTMLDivElement>;
  onStartTour?: () => void;
  pulseHelp?: boolean;
}

interface KanbanColumnProps {
  column: StatusConfig;
  items: Item[];
  droppableId: string;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdateStatus: (id: string, status: string) => void;
  onAddChild: (parentId: string) => void;
  onMoveToSpace?: (id: string) => void;
  onDuplicateToSpace?: (id: string) => void;
  onSelfAssign?: (id: string) => void;
  onMerge?: (id: string) => void;
  onAbsorbChildren?: (id: string) => void;
  onSplitDescription?: (id: string) => void;
  onOpen?: (id: string) => void;
  onOpenInNewTab?: (id: string) => void;
  onConvertToSpace?: (id: string) => void;
  isOver: boolean;
  statusOptions?: Array<{ id: string; label: string }>;
  canEdit?: boolean;
  canEditItem?: (item: { createdById?: string }) => boolean;
  referentiels?: SpaceReferentiels;
}

interface KanbanCardProps {
  item: Item;
  columnId: string;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdateStatus: (id: string, status: string) => void;
  onAddChild: (parentId: string) => void;
  onMoveToSpace?: (id: string) => void;
  onDuplicateToSpace?: (id: string) => void;
  onSelfAssign?: (id: string) => void;
  onMerge?: (id: string) => void;
  onAbsorbChildren?: (id: string) => void;
  onSplitDescription?: (id: string) => void;
  onOpen?: (id: string) => void;
  onOpenInNewTab?: (id: string) => void;
  onConvertToSpace?: (id: string) => void;
  isDragging?: boolean;
  statusOptions?: Array<{ id: string; label: string }>;
  canEdit?: boolean;
  canEditItem?: (item: { createdById?: string }) => boolean;
  referentiels?: SpaceReferentiels;
}

const MIN_BOARD_HEIGHT = 200;
const DEFAULT_BOARD_HEIGHT = 400;

function KanbanCard({ item, columnId, onEdit, onDelete, onUpdateStatus, onAddChild, onMoveToSpace, onDuplicateToSpace, onConvertToSpace, onSelfAssign, onMerge, onAbsorbChildren, onSplitDescription, onOpen, onOpenInNewTab, isDragging, statusOptions, canEdit = true, canEditItem, referentiels }: KanbanCardProps) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: item.id,
    data: { item, columnId },
    disabled: !canEdit,
  });

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
      }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-help-zone="kanban:carte"
      className={`relative ${cardFrameClass(item, statusColorOf(item.status, statusOptions))} rounded-lg p-3 cursor-pointer hover:shadow-md transition-shadow group ${
        isDragging ? 'opacity-50' : ''
      } ${item.priority === 4 ? 'animate-urgent-blink ring-1 ring-red-400/60' : (() => { const v = (item as any).viewedAt; return (v === null || (v && new Date(item.updatedAt) > new Date(v))) ? 'animate-unseen-blink ring-1 ring-blue-400/60' : ''; })()}`}
      onClick={() => onEdit(item.id)}
    >
      {canEdit && (
        <span
          draggable
          className="absolute -top-2 -left-2 opacity-0 group-hover:opacity-60 hover:!opacity-100 cursor-grab active:cursor-grabbing p-0.5 rounded bg-black/20 z-10"
          title="Glisser vers un espace"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('application/x-spok-item', JSON.stringify({ itemId: item.id, spaceId: item.spaceId }));
          }}
        >
          <GripVertical className="w-3 h-3 text-white" />
        </span>
      )}
      {/* Vignette commune, format carte (lib/itemFace.ts) ; la carte Kanban n'en est que le cadre */}
      <ItemVignette
        format="carte"
        title={item.title}
        Icon={getTypeIcon(item.type)}
        iconClass={getTypeTextColor(item.type, referentiels?.typeLabels)}
        tags={item.tags}
        face={itemFace(
          item,
          'carte',
          {
            type: (referentiels?.typeLabels || DEFAULT_REFERENTIELS.typeLabels)[item.type as ItemType]?.labelShort ?? item.type,
            status: item.status && item.status !== 'undefined' ? statusOptions?.find((s) => s.id === item.status)?.label ?? null : null,
          },
        )}
        leading={canEdit ? (
          <RoleGuard role="MEMBER">
            <div
              {...listeners}
              {...attributes}
              className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground mt-0.5"
              onClick={(e) => e.stopPropagation()}
              title="Glisser pour réorganiser"
            >
              <GripVertical className="w-4 h-4" />
            </div>
          </RoleGuard>
        ) : undefined}
      />

      {/* Action menu */}
      <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
        <ItemActionMenu
          groups={buildItemMenuGroups(item.id, {
            onEdit,
            onDelete,
            onUpdateStatus,
            onAddChild,
            onMoveToSpace,
            onDuplicateToSpace,
            onConvertToSpace,
            onSelfAssign,
            onMerge,
            onAbsorbChildren: hasChildItems(item) ? onAbsorbChildren : undefined,
            onSplitDescription: canSplitItem(item) ? onSplitDescription : undefined,
            onOpen,
            onOpenInNewTab,
          }, { item: item,
            canEdit: canEditItem ? canEditItem(item) : canEdit,
            statusOptions,
            currentStatusId: item.status || undefined,
            extraSections: [{
              label: 'Exporter',
              actions: [
                { id: 'print', label: 'Imprimer', icon: Printer, onClick: () => { printItem({ item: item as any }); } },
                { id: 'pdf', label: 'Export PDF', icon: FileDown, onClick: () => { void exportItemPDF({ item: item as any, statuses: referentiels?.statuses, typeLabels: referentiels?.typeLabels }); } },
              ],
            }],
          })}
        />
      </div>
    </div>
  );
}

function KanbanColumn({ column, items, droppableId, onEdit, onDelete, onUpdateStatus, onAddChild, onMoveToSpace, onDuplicateToSpace, onConvertToSpace, onSelfAssign, onMerge, onAbsorbChildren, onSplitDescription, onOpen, onOpenInNewTab, isOver, statusOptions, canEdit, canEditItem, referentiels }: KanbanColumnProps) {
  const { setNodeRef } = useDroppable({
    id: droppableId,
  });

  // Extract border color from borderColor (e.g., "border-gray-300 bg-gray-50" -> "border-gray-300")
  const borderColorClass = column.borderColor.split(' ')[0] || 'border-gray-300';
  // Extract bg color for hover (e.g., "border-gray-300 bg-gray-50" -> "bg-gray-50")
  const bgHoverClass = column.borderColor.split(' ')[1] || 'bg-gray-50';

  return (
    <div
      data-help-zone="kanban:colonne"
      className={`${KANBAN_COLUMN_CLASS} bg-muted/50 rounded-lg border-t-4 flex flex-col ${borderColorClass} transition-colors ${
        isOver ? bgHoverClass : ''
      }`}
    >
      {/* Column header */}
      <div className="p-3 border-b border-border sticky top-0 z-10 bg-muted/95 backdrop-blur-sm rounded-t-lg">
        <div className="flex items-center justify-between">
          <HelpHint text={kanbanHelp.hints?.colonne}>
            <h3 className="font-medium">{column.label}</h3>
          </HelpHint>
          <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
            {items.length}
          </span>
        </div>
      </div>

      {/* Column items - droppable area */}
      <div
        ref={setNodeRef}
        className={`p-2 space-y-2 flex-1 overflow-y-auto min-h-[60px] ${
          isOver ? 'ring-2 ring-primary ring-inset' : ''
        }`}
      >
        {items.map((item) => (
          <KanbanCard
            key={item.id}
            item={item}
            columnId={droppableId}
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
            statusOptions={statusOptions}
            canEdit={canEdit}
            canEditItem={canEditItem}
            referentiels={referentiels}
          />
        ))}

        {items.length === 0 && (
          <div className="text-center py-4 text-muted-foreground text-sm">
            Aucun élément
          </div>
        )}
      </div>
    </div>
  );
}

// Resize handle between boards
function ResizeHandle({ onResize }: { onResize: (deltaY: number) => void }) {
  const handleRef = useRef<HTMLDivElement>(null);
  const startYRef = useRef(0);
  const draggingRef = useRef(false);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    startYRef.current = e.clientY;
    draggingRef.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!draggingRef.current) return;
    const delta = e.clientY - startYRef.current;
    startYRef.current = e.clientY;
    onResize(delta);
  }, [onResize]);

  const onPointerUp = useCallback(() => {
    draggingRef.current = false;
  }, []);

  return (
    <div
      ref={handleRef}
      className="flex items-center justify-center h-3 cursor-row-resize group hover:bg-muted/50 transition-colors -my-0.5 z-10"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      <GripHorizontal className="w-5 h-3 text-muted-foreground/40 group-hover:text-muted-foreground" />
    </div>
  );
}

const OTHER_COLUMN = '__other';
const familyStorageKey =(spaceId?: string) => `spok:kanban-family:${spaceId ?? 'default'}`;
const readFamily = (spaceId?: string) => { try { return localStorage.getItem(familyStorageKey(spaceId)); } catch { return null; } };

export function KanbanView({ items: allItems, currentSpaceId, portalGroups, onEdit, onDelete, onUpdateStatus, onAddChild, onMoveToSpace, onDuplicateToSpace, onConvertToSpace, onSelfAssign, onMerge, onAbsorbChildren, onSplitDescription, onOpen,
            onOpenInNewTab, onMoveItemToSpace, referentiels, canEdit = true, canEditItem,
            spaceName, viewContainerRef, onStartTour, pulseHelp }: KanbanViewProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  // Famille de statuts affichée (2026-11-19) : une seule à la fois — statuts ordinaires, ou issues des questions —,
  // choisie par le sélecteur s'il y en a plusieurs, retenue par espace dans ce navigateur. Source : @spok/shared.
  const statusList = referentiels?.statuses || DEFAULT_REFERENTIELS.statuses;
  const families = useMemo(() => statusFamilies(statusList, allItems), [statusList, allItems]);
  const [familyPick, setFamilyPick] = useState<string | null>(() => readFamily(currentSpaceId));
  const family = families.find((f) => f.key === familyPick) ?? families[0];
  const pickFamily = (key: string) => {
    setFamilyPick(key);
    try { localStorage.setItem(familyStorageKey(currentSpaceId), key); } catch { /* préférence locale facultative */ }
  };
  const items = useMemo(
    // Sans famille (seulement des périodes) : rien — une période n'a pas de statut, donc pas de colonne
    () => (family ? allItems.filter((i) => typeInStatusFamily(statusList, family, i.type)) : allItems.filter((i) => typeHasStatus(i.type))),
    [allItems, family, statusList],
  );
  const statuses = useMemo(
    () => (family ? statusesForFamily(statusList, family) : statusList).filter((s) => s.visible).sort((a, b) => a.order - b.order),
    [statusList, family],
  );
  // Nombre d'éléments de chaque famille, affiché sur son onglet (rien ne doit sembler disparu)
  const familyCounts = useMemo(() => Object.fromEntries(families.map((f) =>
    [f.key, allItems.filter((i) => typeInStatusFamily(statusList, f, i.type)).length])), [families, allItems, statusList]);
  const familyLabel = (key: string) => (key === GENERAL_STATUS_FAMILY
    ? kanbanHelp.hints?.familyGeneral ?? key
    : (referentiels?.typeLabels || DEFAULT_REFERENTIELS.typeLabels)[key as ItemType]?.label ?? key);


  // Build space sections: main space + portal spaces
  const spaceSections = useMemo(() => {
    if (!currentSpaceId || !portalGroups?.length) {
      return [{ spaceId: currentSpaceId || 'default', spaceName: null, isPortal: false, items }];
    }
    const mainItems = items.filter(i => i.spaceId === currentSpaceId);
    const sections = [{ spaceId: currentSpaceId, spaceName: null as string | null, isPortal: false, items: mainItems }];
    for (const pg of portalGroups) {
      const spaceItems = items.filter(i => i.spaceId === pg.spaceId);
      if (spaceItems.length > 0 || true) { // Always show portal board even if empty
        sections.push({ spaceId: pg.spaceId, spaceName: pg.spaceName, isPortal: true, items: spaceItems });
      }
    }
    return sections;
  }, [items, currentSpaceId, portalGroups]);

  // Resizable heights per space
  const [boardHeights, setBoardHeights] = useState<Record<string, number>>({});
  const getHeight = (spaceId: string) => boardHeights[spaceId] || DEFAULT_BOARD_HEIGHT;

  const handleResize = useCallback((spaceId: string, delta: number) => {
    setBoardHeights(prev => ({
      ...prev,
      [spaceId]: Math.max(MIN_BOARD_HEIGHT, (prev[spaceId] || DEFAULT_BOARD_HEIGHT) + delta),
    }));
  }, []);

  // Colonne « Autre statut » (2026-11-19) : cartes dont le statut n'est pas une colonne de la famille (statut d'avant
  // une réservation, statut masqué…) — affichée seulement si besoin, on ne peut rien y déposer
  const isOrphan = useCallback((item: Item) => (item.status
    ? !statuses.some((s) => s.id === item.status)
    : !statuses.some((s) => s.id === 'undefined')), [statuses]);
  const columns = useMemo((): StatusConfig[] => (items.some(isOrphan)
    ? [...statuses, { id: OTHER_COLUMN, label: kanbanHelp.hints?.otherColumn ?? OTHER_COLUMN, color: 'bg-gray-100 text-gray-600', borderColor: 'border-gray-300 bg-gray-50', order: 999, visible: true }]
    : statuses), [items, isOrphan, statuses]);

  // Group items by status per space
  const groupedBySpace = useMemo(() => {
    const result: Record<string, Record<string, Item[]>> = {};
    for (const section of spaceSections) {
      result[section.spaceId] = columns.reduce((acc, status) => {
        if (status.id === OTHER_COLUMN) {
          acc[status.id] = section.items.filter(isOrphan);
        } else if (status.id === 'undefined') {
          acc[status.id] = section.items.filter((item) => !item.status);
        } else {
          acc[status.id] = section.items.filter((item) => item.status === status.id);
        }
        return acc;
      }, {} as Record<string, Item[]>);
    }
    return result;
  }, [spaceSections, columns, isOrphan]);

  const activeItem = activeId ? items.find((item) => item.id === activeId) : null;

  // Colonnes vides masquées sur demande (vides dans toutes les sections) ; toutes visibles pendant un glisser-déposer
  const [hideEmpty, setHideEmpty] = useHideEmptyColumns('kanban');
  const shownColumns = visibleColumns(columns, (c) => spaceSections.reduce((n, s) => n + (groupedBySpace[s.spaceId]?.[c.id]?.length ?? 0), 0), hideEmpty, !!activeId);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragOver = (event: DragOverEvent) => {
    setOverId(event.over?.id as string | null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    setOverId(null);

    if (!over) return;

    const itemId = active.id as string;
    const droppableId = String(over.id);
    const item = items.find((i) => i.id === itemId);

    if (!item) return;

    // Parse droppable ID: "spaceId::statusId"
    const separatorIdx = droppableId.indexOf('::');
    const targetSpaceId = separatorIdx >= 0 ? droppableId.slice(0, separatorIdx) : currentSpaceId;
    const targetStatusId = separatorIdx >= 0 ? droppableId.slice(separatorIdx + 2) : droppableId;

    if (targetStatusId === OTHER_COLUMN) return; // « Autre statut » : on ne s'y range pas
    const newStatus = targetStatusId === 'undefined' ? '' : targetStatusId;
    const currentStatus = item.status || '';
    // Colonne d'un statut non permis pour ce type (issue d'une question pour une tâche, ou l'inverse) : ignoré
    if (!statusAllowedForType(newStatus, item.type)) return;

    // Cross-space move
    if (targetSpaceId && item.spaceId !== targetSpaceId && onMoveItemToSpace) {
      onMoveItemToSpace(itemId, item.spaceId, targetSpaceId, { status: newStatus });
      return;
    }

    // Same space: status change only
    if (currentStatus !== newStatus) {
      onUpdateStatus(itemId, newStatus);
    }
  };

  const handleDragCancel = () => {
    setActiveId(null);
    setOverId(null);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* ViewHeader */}
      <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
        <span data-help-zone="kanban:colonnes-vides">
          <HideEmptyColumnsToggle checked={hideEmpty} onChange={setHideEmpty} hint={kanbanHelp.hints?.['colonnes-vides']} />
        </span>
        <div className="flex-1" />
        <ViewHelpButton viewMode="kanban" onStartTour={onStartTour} pulse={pulseHelp} />
        {spaceName && viewContainerRef && (
          <SpaceExportButton items={items} spaceName={spaceName} viewMode="kanban" viewContainerRef={viewContainerRef} />
        )}
      </div>
      {/* Onglets de famille (bug cmwoqkv07, 2026-11-20 : les autres familles passaient inaperçues) : barre pleine
          largeur, gros onglets, nombre d'éléments de chaque famille toujours affiché */}
      {families.length > 1 && (
        <div data-help-zone="kanban:famille" role="tablist" className="flex flex-wrap items-end gap-1 border-b-2 border-primary/30 bg-muted/40 px-2 pt-2 flex-shrink-0">
          {families.map((f) => {
            const active = f.key === family?.key;
            return (
              <button key={f.key} type="button" role="tab" aria-selected={active} onClick={() => pickFamily(f.key)}
                className={`-mb-0.5 inline-flex items-center gap-2 rounded-t-md border-2 px-4 py-2 text-sm font-semibold ${active
                  ? 'border-primary/30 border-b-background bg-background text-primary'
                  : 'border-transparent text-muted-foreground hover:bg-background/70 hover:text-foreground'}`}>
                {familyLabel(f.key)}
                <span className={`min-w-[1.5rem] rounded-full px-2 py-0.5 text-xs font-bold ${active ? 'bg-primary text-primary-foreground' : 'bg-amber-100 text-amber-800'}`}>
                  {familyCounts[f.key] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {items.length === 0 && <EmptyHelp mode="kanban" title="Aucun élément" banner />}
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      {/* Un seul tableau : il remplit la vue (barre horizontale en bas, colonnes qui défilent) ; plusieurs (portails) :
          hauteur réglable chacun, la zone défile verticalement */}
      <div className="p-4 overflow-y-auto flex-1 min-h-0 flex flex-col gap-2">
        {spaceSections.map((section, idx) => {
          const grouped = groupedBySpace[section.spaceId] || {};
          const single = spaceSections.length === 1;
          return (
            <div key={section.spaceId} className={single ? 'flex flex-col flex-1 min-h-0' : 'flex-shrink-0'}>
              {/* Resize handle between boards */}
              {idx > 0 && (
                <ResizeHandle onResize={(delta) => handleResize(spaceSections[idx - 1].spaceId, delta)} />
              )}

              {/* Portal header */}
              {section.isPortal && (
                <div className="flex items-center gap-2 mb-2 mt-1">
                  <FolderKanban className="w-4 h-4 text-primary/70" />
                  <Link
                    to={`/spaces/${section.spaceId}`}
                    className="text-sm font-medium text-primary/70 hover:text-primary hover:underline"
                  >
                    {section.spaceName}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    ({section.items.length} item{section.items.length !== 1 ? 's' : ''})
                  </span>
                </div>
              )}

              {/* Board */}
              <div
                className={`overflow-x-auto overflow-y-hidden ${single ? 'flex-1 min-h-0' : ''} ${section.isPortal ? 'border border-dashed border-primary/20 rounded-lg p-2' : ''}`}
                style={{ height: single ? undefined : getHeight(section.spaceId) }}
              >
                <div className="flex gap-3 h-full min-h-0">
                  {shownColumns.map((status) => {
                    const droppableId = `${section.spaceId}::${status.id}`;
                    return (
                      <KanbanColumn
                        key={droppableId}
                        column={status}
                        items={grouped[status.id] || []}
                        droppableId={droppableId}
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
                        isOver={overId === droppableId}
                        statusOptions={statuses}
                        canEdit={canEdit}
                        canEditItem={canEditItem}
                        referentiels={referentiels}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Drag overlay */}
      <DragOverlay>
        {activeItem ? (
          <div className="bg-card border rounded-lg p-3 shadow-lg opacity-90 w-[200px]">
            <div className="flex items-start gap-2">
              {(() => {
                const Icon = getTypeIcon(activeItem.type);
                return <Icon className={`w-4 h-4 flex-shrink-0 mt-0.5 ${getTypeTextColor(activeItem.type, referentiels?.typeLabels)}`} />;
              })()}
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-medium truncate">{activeItem.title}</h4>
              </div>
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
    </div>
  );
}
