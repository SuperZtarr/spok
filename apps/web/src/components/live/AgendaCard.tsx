/*
 * AgendaCard — une ligne de la préparation en grande carte, pour la régie (LiveRegiePage via AgendaPanel
 * layout="cards", demande Thomas 2026-12-13 : les éléments à projeter prennent toute la vue).
 * Couleurs (refonte 2026-12-19, demande Thomas : « des vignettes vertes si déjà diffusées », « plus d'images blanchies ») :
 * carte et image déjà diffusées = cadre vert et coche (DIFFUSED_STYLE) ; à l'écran en ce moment = orange
 * (ON_SCREEN_STYLE) ; carte choisie = cerclée du jeton primary. Une image n'est JAMAIS estompée ni grisée.
 * Allégée le 2026-12-19 (demande Thomas : « c'est un peu confus ») : image ENTIÈRE (non rognée), titre, état, Projeter ;
 * plusieurs images = compteur « diffusées / total ». Espace d'origine, présentateur, heure, détail des images et retrait
 * sont dans l'onglet Élément (AgendaRowContents), au clic sur la carte. « ↳ » devant un sous-élément de sous-élément :
 * le premier niveau est déjà dit par la section (AgendaCards).
 * cardImage : première image de la ligne (row.images, sinon thumbnailUrl), aussi pour le titre d'une grappe.
 * Clic sur la carte hors boutons : onSelect — la régie montre son contenu, rien n'est envoyé à l'écran.
 * Actions : poignée (draggable), « Projeter ». Les droits arrivent par les props : pas de règle ici.
 */
import { Check, GripVertical, Image as ImageIcon, Play } from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { LiveAgendaItem } from '@spok/shared';
import { DIFFUSED_STYLE, LIVE_ACTION_CLASS, ON_SCREEN_STYLE } from './liveStyles';
import { LIVE_LABELS } from './liveLabels';
import { isSafeUrl } from '../../lib/sanitizeHtml';

const safeImages = (a: LiveAgendaItem) => (a.images ?? []).filter((img) => isSafeUrl(img.url));
export const cardImage = (a: LiveAgendaItem): string | null => safeImages(a)[0]?.url ?? a.thumbnailUrl;

export interface AgendaCardProps {
  row: LiveAgendaItem; projected: boolean;
  /** Données du glisser-déposer, lues par AgendaCards (carte et son bloc) */
  dragData?: Record<string, unknown>;
  /** Carte choisie (onglet Élément) ; onSelect = clic sur la carte hors boutons */
  selected?: boolean; onSelect?: () => void;
  /** Ce que fera « Projeter » dans le mode de la séance (infobulle) */
  projectHint: string;
  draggable: boolean; canDisplay: boolean; onDisplay: () => void;
}

export function AgendaCard({ row: a, dragData, projected, selected, onSelect, projectHint, draggable, canDisplay, onDisplay }: AgendaCardProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: a.id, data: dragData, disabled: { draggable: !draggable } });
  const style = { transform: CSS.Translate.toString(transform), transition };
  const images = safeImages(a);
  const shown = images.filter((img) => a.diffusedParts.includes(img.id)).length;
  const main = cardImage(a);
  const badge = projected ? ON_SCREEN_STYLE : a.presentedAt ? DIFFUSED_STYLE : null;
  return (
    <li ref={setNodeRef} style={style} data-testid="agenda-card" aria-selected={selected}
      onClick={(e) => { if (onSelect && !(e.target as HTMLElement).closest('button')) onSelect(); }}
      className={`relative flex flex-col overflow-hidden rounded-lg border-2 bg-background ${badge ? badge.frame : 'border-border'} ${selected ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''} ${onSelect ? 'cursor-pointer' : ''} ${isDragging ? 'z-10 shadow-lg' : ''}`}>
      <div className="relative flex h-32 shrink-0 items-center justify-center bg-muted/40">
        {main
          ? <img src={main} alt="" loading="lazy" className="h-full w-full object-contain" />
          : <ImageIcon className="h-8 w-8 text-muted-foreground/40" />}
        {badge && (
          <span className={`absolute right-2 top-2 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold ${badge.badge}`}>
            {!projected && <Check className="h-3 w-3" aria-hidden />}{badge.label}
          </span>
        )}
        {images.length > 1 && (
          <span title={`${shown} image${shown > 1 ? 's' : ''} diffusée${shown > 1 ? 's' : ''} sur ${images.length}`}
            className={`absolute bottom-2 right-2 rounded px-1.5 text-xs font-semibold tabular-nums ${shown ? DIFFUSED_STYLE.badge : 'bg-background/90 text-muted-foreground'}`}>
            {shown}/{images.length}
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
      <div className="flex flex-1 flex-col gap-1 p-2">
        <span className="line-clamp-2 text-sm font-medium" title={a.title}>
          {a.depth > 1 && <span className="text-muted-foreground">{'↳'.repeat(Math.min(a.depth - 1, 3))} </span>}
          {a.title}
        </span>
        {canDisplay && (
          <button type="button" className={`${LIVE_ACTION_CLASS} mt-auto self-start`} title={projectHint} onClick={onDisplay}>
            <Play className="h-3 w-3" /> {projected ? LIVE_LABELS.projectAgain : LIVE_LABELS.project}
          </button>
        )}
      </div>
    </li>
  );
}
