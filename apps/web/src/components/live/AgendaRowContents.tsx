/*
 * AgendaRowContents — onglet « Aperçu » de la régie (LiveRegiePage, demandes Thomas 2026-12-13 : voir les images des
 * éléments avec un filtre sur ce qui n'est pas diffusé, et pouvoir voir le rendu d'un élément avant de le projeter).
 * Pour la carte choisie :
 * - « Rendu à l'écran » : ce que la salle verra si la ligne est projetée avec son réglage actuel — titre, « présenté
 *   par », description si diffusée, contenus diffusés rendus comme à l'affichage (ItemContentsRead, comme
 *   LiveCurrentContent). Note du présentateur : jamais projetée ; ses contenus cochés sont « montrés avec l'élément
 *   suivant ».
 * - « Non diffusé » : description et contenus réservés, estompés (CONFIDENTIAL_STYLE.media), pour soi seul.
 * Sort de chaque contenu : contentShare / descriptionShared (agendaShareSummary.ts). Données : GET
 * …/agenda/:agendaId/source (même requête et même cache que AgendaShareDialog), réservée à l'auteur de la ligne et à
 * l'animateur — l'appelant ne rend ce composant que pour eux. Le réglage (row) vient de l'état de la séance : l'aperçu
 * suit aussitôt un changement de diffusion.
 * Props : sessionId, row, canDisplay (en direct), onDisplay (Projeter), onShare (fenêtre Diffuser).
 */
import { useQuery } from '@tanstack/react-query';
import { Eye, Lock, Play } from 'lucide-react';
import type { ItemContent, LiveAgendaItem, LiveAgendaSource } from '@spok/shared';
import { liveSessionsApi } from '../../lib/api';
import { sanitizeHtml } from '../../lib/sanitizeHtml';
import { ItemContentsRead } from '../contents/ItemContentsSection';
import { contentLabel, contentThumb } from './sourceContent';
import { contentShare, descriptionShared } from './agendaShareSummary';
import { CONFIDENTIAL_STYLE, LIVE_ACTION_CLASS } from './liveStyles';

interface Props {
  sessionId: string;
  row: LiveAgendaItem;
  canDisplay: boolean;
  onDisplay: () => void;
  onShare: () => void;
}

/** Contenu source → forme d'un contenu d'item, pour le rendre comme à l'affichage (ordre de la source conservé). */
const asItemContents = (contents: LiveAgendaSource['contents'], itemId: string): ItemContent[] =>
  contents.map((c, i) => ({ ...c, itemId, kind: c.kind as ItemContent['kind'], position: i, createdAt: '', updatedAt: '' }));

export function AgendaRowContents({ sessionId, row, canDisplay, onDisplay, onShare }: Props) {
  const { data: source, isLoading, error } = useQuery({
    queryKey: ['live-agenda-source', sessionId, row.id],
    queryFn: () => liveSessionsApi.agendaSource(sessionId, row.id),
  });
  const contents = source?.contents ?? [];
  const note = row.presenterNote;
  const shown = contents.filter((c) => contentShare(row, c.id) !== 'reserved');
  const reserved = contents.filter((c) => contentShare(row, c.id) === 'reserved');
  const descShared = descriptionShared(row);
  const reservedDescription = !!source?.description && !descShared;

  return (
    <div data-testid="agenda-row-contents" className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {canDisplay && !note && (
          <button type="button" className={LIVE_ACTION_CLASS} onClick={onDisplay}><Play className="h-3 w-3" /> Projeter</button>
        )}
        <button type="button" className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-xs hover:bg-accent" onClick={onShare}>
          <Eye className="h-3 w-3" /> Régler la diffusion
        </button>
      </div>
      {isLoading && <p className="text-sm text-muted-foreground">Chargement…</p>}
      {error && <p className="text-sm text-red-600">{error instanceof Error ? error.message : 'Élément source illisible'}</p>}
      {source && (
        <>
          {/* Ce que verra la salle */}
          <section className="rounded border border-border p-3">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {note ? 'Note du présentateur — jamais projetée' : 'Rendu à l\'écran'}
            </p>
            {!note && (
              <>
                <p className="font-semibold">{row.title}</p>
                <p className="mb-2 text-xs text-muted-foreground">Présenté par {row.presenter.name}</p>
                {descShared && source.description && (
                  <div className="prose prose-sm dark:prose-invert max-w-none text-foreground"
                    dangerouslySetInnerHTML={{ __html: sanitizeHtml(source.description) }} />
                )}
              </>
            )}
            {note && shown.length > 0 && <p className="mb-1 text-xs text-muted-foreground">Montré avec l'élément suivant :</p>}
            {shown.length > 0 && <div className="mt-2"><ItemContentsRead contents={asItemContents(shown, row.sourceItemId)} /></div>}
            {!note && !descShared && shown.length === 0 && <p className="text-sm text-muted-foreground">Seul le titre sera montré.</p>}
            {note && shown.length === 0 && <p className="text-sm text-muted-foreground">Rien n'est montré avec l'élément suivant.</p>}
          </section>
          {/* Ce qui reste pour soi, estompé */}
          {(reservedDescription || reserved.length > 0) && (
            <section className={`p-3 ${CONFIDENTIAL_STYLE.box}`}>
              <p className={`mb-2 inline-flex items-center gap-1 text-xs font-medium ${CONFIDENTIAL_STYLE.text}`}>
                <Lock className="h-3 w-3" /> Non diffusé — pour vous seul
              </p>
              {reservedDescription && (
                <div className={`prose prose-sm dark:prose-invert max-w-none ${CONFIDENTIAL_STYLE.media}`}
                  dangerouslySetInnerHTML={{ __html: sanitizeHtml(source.description!) }} />
              )}
              {reserved.length > 0 && (
                <ul className="mt-2 grid grid-cols-2 gap-2">
                  {reserved.map((c) => {
                    const thumb = contentThumb(c);
                    return (
                      <li key={c.id} className="overflow-hidden rounded border border-border bg-background">
                        {thumb && <img src={thumb} alt="" loading="lazy" className={`aspect-video w-full object-contain ${CONFIDENTIAL_STYLE.media}`} />}
                        <span className={`block truncate px-1.5 py-1 text-xs ${CONFIDENTIAL_STYLE.media}`} title={contentLabel(c) ?? ''}>{contentLabel(c)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
          {!source.description && contents.length === 0 && <p className="text-sm text-muted-foreground">Ni description ni contenu.</p>}
        </>
      )}
    </div>
  );
}
