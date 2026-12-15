/*
 * AgendaCard — une ligne de la préparation en grande carte, pour la régie (LiveRegiePage via AgendaPanel
 * layout="cards", demande Thomas 2026-12-13 : les éléments à projeter prennent toute la vue).
 * Même contenu et mêmes droits que la ligne de liste (AgendaRow d'AgendaPanel, qui calcule tout) : vignette en grand,
 * titre, espace source · présentateur · « présenté à », résumé de diffusion, note du présentateur en rouge clair
 * (CONFIDENTIAL_STYLE). Sous-éléments : « ↳ » devant le titre, autant que de niveaux (plafonné à 3).
 * Clic sur la carte hors boutons (2026-12-13) : onSelect — la régie montre son aperçu ; carte choisie cerclée du
 * jeton primary (l'orange reste à la carte projetée).
 * Actions : poignée de déplacement (draggable), « Projeter » (orange séance en direct, LIVE_ACTION_CLASS), œil
 * « Diffuser », « Voir » (note), retrait. Carte projetée : cadre orange et pastille « À l'écran ».
 * Images (2026-12-15, demande Thomas : voir les images des éléments sur les cartes, celles non diffusées sous un
 * filtre) : row.images (toutes les images de la source, même visibilité que la vignette) — en grand la première
 * diffusée, sinon la première ; bande de miniatures s'il y en a plusieurs ; non diffusée = CONFIDENTIAL_STYLE.media
 * (contentShare, agendaShareSummary.ts). Sans images reçues : la vignette thumbnailUrl, sinon un pictogramme.
 * Ne pas y mettre de règle de droits : elles arrivent par les props.
 */
import { BookOpen, Eye, EyeOff, GripVertical, Image as ImageIcon, Lock, Play, X } from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { LiveAgendaItem } from '@spok/shared';
import { CONFIDENTIAL_STYLE, LIVE_ACTION_CLASS } from './liveStyles';
import { contentShare } from './agendaShareSummary';
import { isSafeUrl } from '../../lib/sanitizeHtml';

const time = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export interface AgendaCardProps {
  row: LiveAgendaItem; index: number;
  shareSummary: string | null; partial: boolean; projected: boolean;
  /** Régie : carte choisie (onglet Aperçu) ; onSelect = clic sur la carte hors boutons */
  selected?: boolean; onSelect?: () => void;
  draggable: boolean; canRemove: boolean; canDisplay: boolean; canShare: boolean;
  onRemove: () => void; onDisplay: () => void; onShare: () => void; onView: () => void;
}

export function AgendaCard({ row: a, index, shareSummary, partial, projected, selected, onSelect, draggable, canRemove, canDisplay, canShare, onRemove, onDisplay, onShare, onView }: AgendaCardProps) {
  const note = a.presenterNote;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: a.id, disabled: !draggable });
  const style = { transform: CSS.Transform.toString(transform), transition };
  // Images de la source (régie, 2026-12-15) : en grand la première diffusée, sinon la première, estompée
  const images = (a.images ?? []).filter((img) => isSafeUrl(img.url));
  const reserved = (id: string) => contentShare(a, id) === 'reserved';
  const main = images.find((img) => !reserved(img.id)) ?? images[0] ?? null;
  const frame = projected ? 'border-orange-500 ring-2 ring-orange-500' : selected ? 'border-primary ring-2 ring-primary/50' : 'border-border';
  return (
    <li ref={setNodeRef} style={style} data-testid="agenda-card" aria-selected={selected}
      onClick={(e) => { if (onSelect && !(e.target as HTMLElement).closest('button')) onSelect(); }}
      className={`relative flex flex-col overflow-hidden rounded-lg border ${frame} ${onSelect ? 'cursor-pointer' : ''} ${note ? CONFIDENTIAL_STYLE.row : 'bg-background'} ${a.presentedAt && !projected ? 'opacity-60' : ''} ${isDragging ? 'z-10 shadow-lg' : ''}`}>
      <div className="relative flex h-32 items-center justify-center bg-muted/40">
        {main
          ? <img src={main.url} alt="" loading="lazy" className={`h-full w-full object-cover ${reserved(main.id) ? CONFIDENTIAL_STYLE.media : ''}`} />
          : a.thumbnailUrl
            ? <img src={a.thumbnailUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
            : note ? <Lock className={`h-8 w-8 ${CONFIDENTIAL_STYLE.text}`} /> : <ImageIcon className="h-8 w-8 text-muted-foreground/40" />}
        <span className="absolute left-2 top-2 rounded bg-background/90 px-1.5 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
        {projected && <span className="absolute right-2 top-2 rounded bg-orange-600 px-1.5 py-0.5 text-xs font-semibold text-white">À l'écran</span>}
        {draggable && (
          <button ref={setActivatorNodeRef} type="button" data-tour="live-agenda-drag" aria-label="Glisser pour déplacer"
            className="absolute bottom-2 left-2 cursor-grab touch-none rounded bg-background/90 p-1 text-muted-foreground hover:bg-accent active:cursor-grabbing"
            {...attributes} {...listeners}>
            <GripVertical className="h-4 w-4" />
          </button>
        )}
      </div>
      {/* Toutes les images de l'élément : celles qui ne seront pas diffusées sont estompées */}
      {images.length > 1 && (
        <ul className="flex gap-1 overflow-x-auto px-2 pt-2" aria-label="Images de l'élément">
          {images.map((img) => (
            <li key={img.id} className="h-10 w-10 shrink-0 overflow-hidden rounded border border-border bg-muted/40"
              title={reserved(img.id) ? 'Non diffusée' : 'Diffusée'}>
              <img src={img.url} alt={reserved(img.id) ? 'Image non diffusée' : 'Image diffusée'} loading="lazy"
                className={`h-full w-full object-cover ${reserved(img.id) ? CONFIDENTIAL_STYLE.media : ''}`} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-1 flex-col gap-1 p-2">
        <span className={`line-clamp-2 text-sm font-medium ${note ? `italic ${CONFIDENTIAL_STYLE.text}` : ''}`} title={a.title}>
          {a.depth > 0 && <span className="text-muted-foreground">{'↳'.repeat(Math.min(a.depth, 3))} </span>}
          {a.title}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {note && 'Note du présentateur, jamais diffusée · '}
          {a.sourceSpaceName ?? 'Espace indisponible'} · {a.presenter.name}
          {a.presentedAt && ` · présenté à ${time(a.presentedAt)}`}
        </span>
        {shareSummary && <span className="truncate text-xs text-muted-foreground">{shareSummary}</span>}
        <div className="mt-auto flex items-center gap-1 pt-1">
          {canDisplay && !note && (
            <button type="button" className={LIVE_ACTION_CLASS} onClick={onDisplay}>
              <Play className="h-3 w-3" /> {projected ? 'Reprojeter' : 'Projeter'}
            </button>
          )}
          {note && canShare && (
            <button type="button" onClick={onView} className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-xs hover:bg-accent">
              <BookOpen className="h-3 w-3" /> Voir
            </button>
          )}
          <span className="flex-1" />
          {canShare && (
            <button type="button" onClick={onShare} data-tour="live-agenda-share"
              aria-label={partial ? 'Diffusion partielle — régler ce qui est diffusé' : 'Diffuser : régler ce qui est diffusé'}
              title={partial ? 'Diffusion partielle (description ou contenus réservés)' : 'Tout est diffusé — régler'}
              className={`rounded p-1 hover:bg-accent ${partial ? 'text-foreground' : 'text-muted-foreground'}`}>
              {partial ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}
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
