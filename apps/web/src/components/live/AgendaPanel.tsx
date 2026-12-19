/*
 * AgendaPanel — préparation d'une séance : lignes ordonnées (vignette image/schéma, titre, espace source, présentateur,
 * « présenté à HH:MM », en vert avec une coche : DIFFUSED_STYLE). La vignette (thumbnailUrl) : l'animateur les reçoit toutes, un présentateur seulement
 * celles de ses lignes, un participant aucune (filtré par l'API) — afficher la vignette seulement si présente.
 * Animateur/présentateurs : Afficher (séance LIVE).
 * Ordre par glisser-déposer (demande Thomas 2026-12-04, remplace les flèches ↑/↓ retirées pour la place des titres) :
 * poignée ⋮⋮ à gauche des lignes déplaçables (@dnd-kit/sortable) — l'animateur toutes, un présentateur les siennes
 * (permutées entre leurs places, règles agendaOrder.ts, miroir de PUT /agenda/order), séance non terminée ; un
 * participant n'a pas de poignée. Ordre affiché aussitôt (optimiste), puis celui renvoyé par l'API (diffusé à tous).
 * Tout le monde, séance non terminée : Retirer (sa ligne ; l'animateur, toutes). Les participants n'ont pas Afficher.
 * compact = version resserrée pour la fenêtre en direct. readOnly (2026-12-13, vue participant LiveParticipantPage) :
 * la liste seule, sans aucune action. layout="cards" (2026-12-13, régie LiveRegiePage) : grandes cartes en grille
 * (AgendaCard), mêmes droits et mêmes actions ; selectedId / onSelect : carte choisie, dont la régie montre le contenu (projeter une carte la choisit aussi) ; la carte à l'écran est cerclée d'orange (projectedRowId, agendaProgress.ts).
 * « Ajouter des éléments » (tout membre de la séance, séance non terminée, aussi quand la préparation est vide —
 * demande Thomas 2026-11-04) : AddAgendaItemsDialog ; infobulle dans live-window.help.ts (hints). Bouton bleu de la
 * famille « ajout » (ACTION_BUTTON_CLASS.add, constants/actionColors.ts — 2026-12-04).
 * Phrase d'explication en tête (hors compact) : hints.agenda de live-session.help.ts (l'explication du bouton
 * « Préparation » du bandeau est ici, pas en infobulle — décision Thomas 2026-10-28).
 * Les lignes sont des liens vers les sources : rien n'est copié avant « Afficher ».
 * Indentation (demande Thomas 2026-12-05) : retrait selon row.depth (ancêtres présents dans la préparation, calculé
 * par l'API), plafonné à MAX_INDENT_LEVEL niveaux.
 * Diffusion (refonte 2026-12-19) : plus aucun réglage par ligne ici — « Afficher » suit le mode de la séance (LIVE_MODES,
 * infobulle) ; ce qui est diffusé se choisit dans la régie (AgendaRowContents).
 * Libellés affichés : « préparation » (anciennement « programme », renommé 2026-10-11).
 */
import { useState } from 'react';
import { Check, GripVertical, ListPlus, Play, X } from 'lucide-react';
import { DndContext, PointerSensor, KeyboardSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, rectSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { LiveAgendaItem, LiveSessionState } from '@spok/shared';
import { useAuthStore } from '../../stores/auth';
import type { LiveSessionHandle } from '../../hooks/useLiveSession';
import { HelpHint } from '../../help/HelpHint';
import { PAGE_HELP } from '../../help/pageHelp';
import { pageHint } from '../../help/pageHint';
import { AddAgendaItemsDialog } from './AddAgendaItemsDialog';
import { ACTION_BUTTON_CLASS } from '../../constants/actionColors';
import { canDragRow, reorderIds } from './agendaOrder';
import { DIFFUSED_STYLE } from './liveStyles';
import { LIVE_MODES } from './liveLabels';
import { AgendaCard } from './AgendaCard';
import { projectedRowId } from './agendaProgress';

/** Retrait par niveau (px), plafonné pour garder la place des titres dans la fenêtre en direct. */
const INDENT_PX = 14;
const MAX_INDENT_LEVEL = 6;

const time = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

interface Props {
  state: LiveSessionState; live: LiveSessionHandle; compact?: boolean; readOnly?: boolean; layout?: 'list' | 'cards';
  /** Cartes de la régie : carte choisie et choix d'une carte (onglet Élément) */
  selectedId?: string | null; onSelect?: (row: LiveAgendaItem) => void;
}

export function AgendaPanel({ state, live, compact, readOnly = false, layout = 'list', selectedId, onSelect }: Props) {
  const cards = layout === 'cards';
  const userId = useAuthStore((s) => s.user?.id) ?? '';
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // Ordre affiché pendant l'envoi d'un déplacement (optimiste) ; null = ordre de la séance
  const [pendingOrder, setPendingOrder] = useState<string[] | null>(null);
  const isHost = state.myRole === 'HOST';
  // Lecture seule (vue participant, 2026-12-13) : ni ajout, ni retrait, ni diffusion, ni ordre
  const canAdd = !readOnly && state.session.status !== 'ENDED';
  const canReorder = state.myRole !== 'PARTICIPANT' && canAdd;
  const canDisplay = !readOnly && state.myRole !== 'PARTICIPANT' && state.session.status === 'LIVE';
  const projectHint = LIVE_MODES[state.session.diffusionMode].project;
  const byId = new Map(state.agenda.map((a) => [a.id, a]));
  const agenda = pendingOrder && pendingOrder.every((id) => byId.has(id)) && pendingOrder.length === state.agenda.length
    ? pendingOrder.map((id) => byId.get(id)!)
    : state.agenda;
  // Ligne à l'écran (régie : carte cerclée d'orange)
  const projectedId = projectedRowId(state.agenda, state.current);
  // Colonne de vignettes seulement si au moins une ligne en a une (titres alignés entre eux)
  const anyThumbnail = agenda.some((a) => a.thumbnailUrl);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); }
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return;
    const ids = reorderIds(agenda, String(active.id), String(over.id), userId, isHost);
    if (!ids) return;
    setPendingOrder(ids);
    run(() => live.reorderAgenda(ids)).finally(() => setPendingOrder(null));
  };

  const addButton = canAdd && (
    <>
      <HelpHint text={PAGE_HELP['live-window'].hints?.addAgendaItems} className="inline-flex">
        <button type="button" className={ACTION_BUTTON_CLASS.add} onClick={() => setAdding(true)}>
          <ListPlus className="w-3.5 h-3.5" /> Ajouter des éléments
        </button>
      </HelpHint>
      {adding && <AddAgendaItemsDialog state={state} live={live} onClose={() => setAdding(false)} />}
    </>
  );

  if (agenda.length === 0) {
    return (
      <div className={`space-y-2 ${compact ? 'p-2' : 'p-3'}`}>
        <p className="text-sm text-muted-foreground">
          Préparation vide.{canAdd && ' Ajoutez des éléments ci-dessous ou depuis le menu d\'un élément (« Ajouter à la préparation »).'}
        </p>
        {addButton}
      </div>
    );
  }

  return (
    <div className={compact ? 'p-2' : 'p-3'}>
      {!compact && <p className="text-xs text-muted-foreground mb-1">{pageHint('live-session', 'agenda')}</p>}
      {addButton && <div className="mb-1">{addButton}</div>}
      {error && <p className="text-xs text-red-600 mb-1">{error}</p>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={agenda.map((a) => a.id)} strategy={cards ? rectSortingStrategy : verticalListSortingStrategy}>
          {cards ? (
            <ol className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
              {agenda.map((a, i) => (
                <AgendaCard
                  key={a.id}
                  row={a}
                  index={i}
                  projected={a.id === projectedId}
                  selected={a.id === selectedId}
                  onSelect={onSelect && (() => onSelect(a))}
                  projectHint={projectHint}
                  draggable={canReorder && canDragRow(a, userId, isHost)}
                  canRemove={canAdd && (isHost || a.presenter.id === userId)}
                  canDisplay={canDisplay}
                  onRemove={() => run(() => live.removeFromAgenda(a.id))}
                  onDisplay={() => { onSelect?.(a); run(() => live.displayAgenda(a.id)); }}
                />
              ))}
            </ol>
          ) : (
          <ol className={`divide-y divide-border text-sm overflow-auto ${compact ? 'max-h-full' : 'max-h-96'}`}>
            {agenda.map((a, i) => (
              <AgendaRow
                key={a.id}
                row={a}
                index={i}
                compact={compact}
                anyThumbnail={anyThumbnail}
                projectHint={projectHint}
                draggable={canReorder && canDragRow(a, userId, isHost)}
                canRemove={canAdd && (isHost || a.presenter.id === userId)}
                canDisplay={canDisplay}
                onRemove={() => run(() => live.removeFromAgenda(a.id))}
                onDisplay={() => run(() => live.displayAgenda(a.id))}
              />
            ))}
          </ol>
          )}
        </SortableContext>
      </DndContext>
    </div>
  );
}

interface RowProps {
  row: LiveAgendaItem; index: number; compact?: boolean; anyThumbnail: boolean;
  /** Ce que fera « Afficher » dans le mode de la séance (infobulle) */
  projectHint: string;
  draggable: boolean; canRemove: boolean; canDisplay: boolean;
  onRemove: () => void; onDisplay: () => void;
}

/** Ligne de préparation, déplaçable par sa poignée si draggable, en retrait selon son niveau (depth). */
function AgendaRow({ row: a, index, compact, anyThumbnail, projectHint, draggable, canRemove, canDisplay, onRemove, onDisplay }: RowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: a.id, disabled: !draggable });
  const style = { transform: CSS.Transform.toString(transform), transition };
  return (
    <li ref={setNodeRef} style={style}
      className={`flex items-center gap-2 py-1.5 bg-background ${isDragging ? 'relative z-10 shadow-md' : ''}`}>
      {draggable ? (
        <button ref={setActivatorNodeRef} type="button" data-tour="live-agenda-drag" aria-label="Glisser pour déplacer"
          className="cursor-grab touch-none p-0.5 rounded text-muted-foreground hover:bg-accent active:cursor-grabbing"
          {...attributes} {...listeners}>
          <GripVertical className="w-3.5 h-3.5" />
        </button>
      ) : (
        <span className="w-[18px] shrink-0" />
      )}
      <span className="w-5 text-right text-muted-foreground tabular-nums">{index + 1}.</span>
      {/* Retrait selon le niveau dans l'arbre (sous-éléments sous leur parent) */}
      {a.depth > 0 && <span aria-hidden className="shrink-0" style={{ width: Math.min(a.depth, MAX_INDENT_LEVEL) * INDENT_PX }} />}
      {/* Vignette de l'image / du schéma source (null pour les participants : jamais d'URL source chez eux) */}
      {anyThumbnail && (
        <span className={`shrink-0 rounded border bg-muted overflow-hidden ${compact ? 'w-6 h-6' : 'w-8 h-8'}`}>
          {a.thumbnailUrl && (
            <img src={a.thumbnailUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
          )}
        </span>
      )}
      <span className="flex-1 min-w-0">
        <span className="block truncate font-medium">{a.title}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {a.sourceSpaceName ?? 'Espace indisponible'} · {a.presenter.name}
          {a.presentedAt && <span className={DIFFUSED_STYLE.text}> · <Check className="inline h-3 w-3" aria-hidden /> présenté à {time(a.presentedAt)}</span>}
        </span>
      </span>
      {canRemove && (
        <button aria-label="Retirer de la préparation" className="p-1 rounded hover:bg-accent text-muted-foreground" onClick={onRemove}>
          <X className="w-3.5 h-3.5" />
        </button>
      )}
      {canDisplay && (
        <button title={projectHint} className="inline-flex items-center gap-1 rounded bg-orange-500 px-2 py-0.5 text-white text-xs" onClick={onDisplay}>
          <Play className="w-3 h-3" /> Afficher
        </button>
      )}
    </li>
  );
}
