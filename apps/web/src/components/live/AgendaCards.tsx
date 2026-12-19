/*
 * AgendaCards — préparation de la régie en cartes, rangées par grappe (demande Thomas 2026-12-19 ; avant : une seule
 * grille où parents et sous-éléments se mélangeaient). Rendu par AgendaPanel layout="cards", qui fournit l'ordre affiché,
 * les droits et les actions.
 * - Une section par bloc (agendaGroups.ts), dans l'ordre de la préparation. Grappe : le parent est le titre de la
 *   section (vignette, avancement des sous-éléments, Projeter) ; la flèche la replie. Elle se rouvre quand la carte
 *   choisie ou à l'écran change et s'y trouve. Parent à l'écran / présenté : mêmes couleurs que les cartes.
 * - « Tout / À présenter » : masque les cartes déjà présentées, sans rien changer à l'ordre ni à « Suivant ».
 * - Glisser-déposer : une carte parmi celles de sa grappe ; une grappe entière par la poignée de son titre (animateur) ;
 *   un élément seul parmi les éléments seuls, ou avant / après une grappe (animateur). Règles : agendaOrder.ts.
 * Props : agenda (ordre affiché), projectedId, selectedId / onSelect, canReorder, canDisplay, onReorder(ids complets),
 * onDisplay(row) ; userId et isHost pour les droits de déplacement.
 */
import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, GripVertical, Image as ImageIcon, Play } from 'lucide-react';
import {
  DndContext, KeyboardSensor, PointerSensor, closestCenter, pointerWithin, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { LiveAgendaItem } from '@spok/shared';
import { agendaBlocks, blockIds, toPresent, type AgendaBlock } from './agendaGroups';
import { canDragRow, moveBlock, reorderIds } from './agendaOrder';
import { AgendaCard, cardImage } from './AgendaCard';
import { DIFFUSED_STYLE, LIVE_ACTION_CLASS, ON_SCREEN_STYLE } from './liveStyles';
import { LIVE_LABELS } from './liveLabels';

interface Props {
  /** À côté du filtre : « Ajouter des éléments » (AgendaPanel) */
  toolbar?: React.ReactNode;
  agenda: LiveAgendaItem[];
  projectedId: string | null;
  selectedId?: string | null;
  onSelect?: (row: LiveAgendaItem) => void;
  userId: string;
  isHost: boolean;
  canReorder: boolean;
  canDisplay: boolean;
  projectHint: string;
  onReorder: (ids: string[]) => void;
  onDisplay: (row: LiveAgendaItem) => void;
}

/** Ce que transporte un glisser : un bloc entier, ou une carte et son bloc */
type DragData = { block: AgendaBlock; rowId?: string };

/** Cibles permises (voir en-tête) ; la cible sous le pointeur d'abord, sinon la plus proche (clavier). */
const collisionDetection: CollisionDetection = (args) => {
  const from = args.active.data.current as DragData | undefined;
  const droppableContainers = args.droppableContainers.filter((c) => {
    const to = c.data.current as DragData | undefined;
    if (!from || !to) return false;
    if (!from.rowId) return !to.rowId;
    if (from.block.kind === 'loose') return to.rowId ? to.block.kind === 'loose' : to.block.kind === 'group';
    return !!to.rowId && to.block.key === from.block.key;
  });
  const under = pointerWithin({ ...args, droppableContainers });
  return under.length ? under : closestCenter({ ...args, droppableContainers });
};

export function AgendaCards({ toolbar, agenda, projectedId, selectedId, onSelect, userId, isHost, canReorder, canDisplay, projectHint, onReorder, onDisplay }: Props) {
  const [onlyToPresent, setOnlyToPresent] = useState(false);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const blocks = agendaBlocks(agenda);
  const remaining = agenda.filter((a) => toPresent(a, projectedId)).length;

  // Carte choisie (« Suivant ») ou projetée dans une section repliée : la rouvrir
  useEffect(() => {
    const open = agendaBlocks(agenda).filter((b) => b.rows.some((r) => r.id === selectedId || r.id === projectedId)).map((b) => b.key);
    setClosed((prev) => (open.some((k) => prev.has(k)) ? new Set([...prev].filter((k) => !open.includes(k))) : prev));
  }, [selectedId, projectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const from = active.data.current as DragData | undefined;
    const to = over?.data.current as DragData | undefined;
    if (!from || !to) return;
    const ids = from.rowId && to.rowId
      ? reorderIds(agenda, from.rowId, to.rowId, userId, isHost)
      : moveBlock(agenda.map((a) => a.id), from.rowId ? [from.rowId] : blockIds(from.block), blockIds(to.block), isHost);
    if (ids) onReorder(ids);
  };

  const filterBtn = (active: boolean) =>
    `h-7 px-2.5 text-xs font-medium transition-colors ${active ? 'bg-accent text-foreground font-semibold' : 'text-muted-foreground hover:bg-accent'}`;
  const visible = blocks
    .map((block) => ({ block, rows: onlyToPresent ? block.rows.filter((r) => toPresent(r, projectedId)) : block.rows }))
    .filter(({ block, rows }) => rows.length > 0 || (block.head && toPresent(block.head, projectedId)));

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {toolbar}
        <div data-help-zone="live-regie:filtre" role="radiogroup" aria-label="Cartes affichées" className="inline-flex overflow-hidden rounded border border-border">
          <button type="button" role="radio" aria-checked={!onlyToPresent} className={filterBtn(!onlyToPresent)} onClick={() => setOnlyToPresent(false)}>Tout ({agenda.length})</button>
          <button type="button" role="radio" aria-checked={onlyToPresent} className={filterBtn(onlyToPresent)} onClick={() => setOnlyToPresent(true)}>À présenter ({remaining})</button>
        </div>
      </div>
      {visible.length === 0 && <p className="text-sm text-muted-foreground">Tout a été présenté.</p>}
      <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragEnd={onDragEnd}>
        <SortableContext items={visible.map(({ block }) => block.key)} strategy={verticalListSortingStrategy}>
          <div className="space-y-4">
            {visible.map(({ block, rows }) => (
              <BlockSection
                key={block.key}
                block={block}
                // Sans aucune grappe, un titre « Éléments seuls » n'apprendrait rien
                titled={block.kind === 'group' || blocks.some((b) => b.kind === 'group')}
                open={!closed.has(block.key)}
                onToggle={() => setClosed((prev) => { const next = new Set(prev); if (!next.delete(block.key)) next.add(block.key); return next; })}
                projectedId={projectedId}
                selected={!!block.head && block.head.id === selectedId}
                onSelect={onSelect}
                draggable={canReorder && isHost && block.kind === 'group'}
                canDisplay={canDisplay}
                projectHint={projectHint}
                onDisplay={onDisplay}
              >
                <SortableContext items={rows.map((r) => r.id)} strategy={rectSortingStrategy}>
                  <ol className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3">
                    {rows.map((a) => (
                      <AgendaCard
                        key={a.id}
                        row={a}
                        dragData={{ block, rowId: a.id } satisfies DragData}
                        projected={a.id === projectedId}
                        selected={a.id === selectedId}
                        onSelect={onSelect && (() => onSelect(a))}
                        projectHint={projectHint}
                        draggable={canReorder && canDragRow(a, userId, isHost)}
                        canDisplay={canDisplay}
                        onDisplay={() => onDisplay(a)}
                      />
                    ))}
                  </ol>
                </SortableContext>
              </BlockSection>
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </>
  );
}

interface SectionProps {
  block: AgendaBlock; titled: boolean; open: boolean; onToggle: () => void;
  projectedId: string | null; selected: boolean; onSelect?: (row: LiveAgendaItem) => void;
  draggable: boolean; canDisplay: boolean; projectHint: string; onDisplay: (row: LiveAgendaItem) => void;
  children: React.ReactNode;
}

function BlockSection({ block, titled, open, onToggle, projectedId, selected, onSelect, draggable, canDisplay, projectHint, onDisplay, children }: SectionProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isOver } =
    useSortable({ id: block.key, data: { block } satisfies DragData, disabled: { draggable: !draggable } });
  const { head } = block;
  const onScreen = !!head && head.id === projectedId;
  // Repliée, la section dit aussi qu'une de ses cartes est à l'écran
  const hidesScreen = !open && block.rows.some((r) => r.id === projectedId);
  const badge = onScreen || hidesScreen ? ON_SCREEN_STYLE : head?.presentedAt ? DIFFUSED_STYLE : null;
  const image = head && cardImage(head);
  const done = block.rows.filter((r) => r.presentedAt).length;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section ref={setNodeRef} data-testid="agenda-block" style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`rounded-lg bg-background ${isDragging ? 'relative z-10 shadow-lg' : ''} ${isOver && !isDragging ? 'ring-2 ring-ring' : ''}`}>
      {titled && (
        <div className={`mb-2 flex flex-wrap items-center gap-2 rounded border-l-4 bg-muted/40 px-2 py-1.5 ${badge ? badge.frame : 'border-border'} ${selected ? 'ring-2 ring-primary' : ''}`}>
          {draggable && (
            <button ref={setActivatorNodeRef} type="button" aria-label={`Glisser pour déplacer « ${block.title} » et ses sous-éléments`}
              className="cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:bg-accent active:cursor-grabbing" {...attributes} {...listeners}>
              <GripVertical className="h-4 w-4" />
            </button>
          )}
          <button type="button" aria-expanded={open} aria-label={`${open ? 'Replier' : 'Déplier'} « ${block.title} »`} className="rounded p-0.5 text-muted-foreground hover:bg-accent" onClick={onToggle}>
            <Chevron className="h-4 w-4" />
          </button>
          {head && (
            <span className="flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded bg-muted">
              {image ? <img src={image} alt="" loading="lazy" className="h-full w-full object-contain" /> : <ImageIcon className="h-4 w-4 text-muted-foreground/40" />}
            </span>
          )}
          {head
            ? <button type="button" className="min-w-0 max-w-full truncate text-left text-sm font-semibold hover:underline" title="Voir son contenu" onClick={() => onSelect?.(head)}>{block.title}</button>
            : <span className="min-w-0 truncate text-sm font-semibold">{block.title}</span>}
          {badge && (
            <span className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold ${badge.badge}`}>
              {badge === DIFFUSED_STYLE && <Check className="h-3 w-3" aria-hidden />}{badge.label}
            </span>
          )}
          <span className={`ml-auto shrink-0 text-xs tabular-nums ${done > 0 ? DIFFUSED_STYLE.text : 'text-muted-foreground'}`}>{done} / {block.rows.length} présentés</span>
          {head && canDisplay && (
            <button type="button" className={LIVE_ACTION_CLASS} title={projectHint} onClick={() => onDisplay(head)}>
              <Play className="h-3 w-3" /> {onScreen ? LIVE_LABELS.projectAgain : LIVE_LABELS.project}
            </button>
          )}
        </div>
      )}
      {(open || !titled) && children}
    </section>
  );
}
