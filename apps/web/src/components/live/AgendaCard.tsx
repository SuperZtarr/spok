/*
 * AgendaCard — une ligne de la préparation en grande carte, pour la régie (LiveRegiePage via AgendaPanel
 * layout="cards", demande Thomas 2026-12-13 : les éléments à projeter prennent toute la vue).
 * Couleurs (refonte 2026-12-19, demande Thomas : « des vignettes vertes si déjà diffusées », « plus d'images blanchies ») :
 * carte et image déjà diffusées = cadre vert et coche (DIFFUSED_STYLE) ; à l'écran en ce moment = orange
 * (ON_SCREEN_STYLE) ; carte choisie = cerclée du jeton primary. Une image n'est JAMAIS estompée ni grisée.
 * Images : row.images (toutes celles de la source) — la première en grand, toutes en miniatures s'il y en a plusieurs.
 * Sans images reçues : la vignette thumbnailUrl, sinon un pictogramme. Sous-éléments : « ↳ » devant le titre (3 au plus).
 * Clic sur la carte hors boutons : onSelect — la régie montre son contenu, rien n'est envoyé à l'écran.
 * Actions : poignée (draggable), « Projeter », retrait. Les droits arrivent par les props : pas de règle ici.
 */
import { Check, GripVertical, Image as ImageIcon, Play, X } from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { LiveAgendaItem } from '@spok/shared';
import { DIFFUSED_STYLE, LIVE_ACTION_CLASS, ON_SCREEN_STYLE } from './liveStyles';
import { LIVE_LABELS } from './liveLabels';
import { PART_STATES } from './partState';
import { isSafeUrl } from '../../lib/sanitizeHtml';

const time = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export interface AgendaCardProps {
  row: LiveAgendaItem; index: number; projected: boolean;
  /** Régie : carte choisie (onglet Élément) ; onSelect = clic sur la carte hors boutons */
  selected?: boolean; onSelect?: () => void;
  /** Ce que fera « Projeter » dans le mode de la séance (infobulle) */
  projectHint: string;
  draggable: boolean; canRemove: boolean; canDisplay: boolean;
  onRemove: () => void; onDisplay: () => void;
}

export function AgendaCard({ row: a, index, projected, selected, onSelect, projectHint, draggable, canRemove, canDisplay, onRemove, onDisplay }: AgendaCardProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: a.id, disabled: !draggable });
  const style = { transform: CSS.Transform.toString(transform), transition };
  const images = (a.images ?? []).filter((img) => isSafeUrl(img.url));
  const main = images[0]?.url ?? a.thumbnailUrl;
  const badge = projected ? ON_SCREEN_STYLE : a.presentedAt ? DIFFUSED_STYLE : null;
  return (
    <li ref={setNodeRef} style={style} data-testid="agenda-card" aria-selected={selected}
      onClick={(e) => { if (onSelect && !(e.target as HTMLElement).closest('button')) onSelect(); }}
      className={`relative flex flex-col overflow-hidden rounded-lg border-2 bg-background ${badge ? badge.frame : 'border-border'} ${selected ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''} ${onSelect ? 'cursor-pointer' : ''} ${isDragging ? 'z-10 shadow-lg' : ''}`}>
      <div className="relative flex h-32 items-center justify-center bg-muted/40">
        {main
          ? <img src={main} alt="" loading="lazy" className="h-full w-full object-cover" />
          : <ImageIcon className="h-8 w-8 text-muted-foreground/40" />}
        <span className="absolute left-2 top-2 rounded bg-background/90 px-1.5 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
        {badge && (
          <span className={`absolute right-2 top-2 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold ${badge.badge}`}>
            {!projected && <Check className="h-3 w-3" aria-hidden />}{PART_STATES[projected ? 'onScreen' : 'diffused'].label}
          </span>
        )}
        {draggable && (
          <button ref={setActivatorNodeRef} type="button" data-tour="live-agenda-drag" aria-label="Glisser pour déplacer"
            className="absolute bottom-2 left-2 cursor-grab touch-none rounded bg-background/90 p-1 text-muted-foreground hover:bg-accent active:cursor-grabbing"
            {...attributes} {...listeners}>
            <GripVertical className="h-4 w-4" />
          </button>
        )}
      </div>
      {/* Toutes les images de l'élément, en vraies couleurs : cadre vert et coche si déjà diffusée (orange : à l'écran) */}
      {images.length > 1 && (
        <ul className="flex gap-1 overflow-x-auto px-2 pt-2" aria-label="Images de l'élément">
          {images.map((img) => {
            const done = a.diffusedParts.includes(img.id);
            const state = PART_STATES[!done ? 'hidden' : projected ? 'onScreen' : 'diffused'];
            return (
              <li key={img.id} title={state.label} className={`relative h-10 w-10 shrink-0 overflow-hidden rounded border-2 bg-muted/40 ${state.frame}`}>
                <img src={img.url} alt={state.label} loading="lazy" className="h-full w-full object-cover" />
                {done && <Check className={`absolute bottom-0 right-0 h-3.5 w-3.5 rounded-tl ${(projected ? ON_SCREEN_STYLE : DIFFUSED_STYLE).badge}`} aria-hidden />}
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-1 flex-col gap-1 p-2">
        <span className="line-clamp-2 text-sm font-medium" title={a.title}>
          {a.depth > 0 && <span className="text-muted-foreground">{'↳'.repeat(Math.min(a.depth, 3))} </span>}
          {a.title}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {a.sourceSpaceName ?? 'Espace indisponible'} · {a.presenter.name}
          {a.presentedAt && ` · présenté à ${time(a.presentedAt)}`}
        </span>
        <div className="mt-auto flex items-center gap-1 pt-1">
          {canDisplay && (
            <button type="button" className={LIVE_ACTION_CLASS} title={projectHint} onClick={onDisplay}>
              <Play className="h-3 w-3" /> {projected ? LIVE_LABELS.projectAgain : LIVE_LABELS.project}
            </button>
          )}
          <span className="flex-1" />
          {canRemove && (
            <button type="button" aria-label="Retirer de la préparation" className="rounded p-1 text-muted-foreground hover:bg-accent" onClick={onRemove}>
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
