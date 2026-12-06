/*
 * PrivateNotes — encadré « Réservé au présentateur — non diffusé » de la fenêtre en direct (2026-12-05) :
 * - les notes du présentateur (lignes presenterNote) placées juste avant la ligne affichée dans la préparation :
 *   titre, description et contenus (SourceView) — celles de l'utilisateur, toutes pour l'animateur ;
 * - ce qui est réservé de l'élément affiché (2026-12-06, « Tout verrouiller ») : sa description et chacun de ses
 *   contenus non diffusés, chacun avec « Diffuser » (publié aussitôt : recopié dans l'élément affiché, réaffiché à
 *   tous, il quitte l'encadré) ; « Tout diffuser » quand il y a plusieurs pièces, avec confirmation en place.
 *   POST …/publish { description?, contentIds? } ; l'encadré se relit ensuite.
 * Aide-mémoire de l'animateur et des présentateurs : ne le rendre QUE pour eux (state.myRole !== 'PARTICIPANT') ;
 * l'API le refuse aux participants et filtre ce que chacun peut lire (GET /live-sessions/:id/private-notes).
 * Props : sessionId, entryId (affichage courant : la requête est relue à chaque nouvel affichage).
 * Rien n'est rendu quand il n'y a ni pièce réservée ni note. Textes : hints publishPiece / publishAll.
 * Zones confidentielles en rouge clair (CONFIDENTIAL_STYLE, liveStyles.ts — 2026-12-05).
 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Send } from 'lucide-react';
import { liveSessionsApi } from '../../lib/api';
import { safeHref, sanitizeHtml } from '../../lib/sanitizeHtml';
import { SourceView } from './SourceView';
import { CONFIDENTIAL_STYLE } from './liveStyles';
import { contentLabel, contentThumb } from './sourceContent';
import { PAGE_HELP } from '../../help/pageHelp';

const BTN = 'inline-flex shrink-0 items-center gap-1 rounded border border-border bg-background px-2 py-1 text-xs font-medium hover:bg-accent disabled:opacity-50';

export function PrivateNotes({ sessionId, entryId }: { sessionId: string; entryId: string }) {
  const { data } = useQuery({
    queryKey: ['live-private-notes', sessionId, entryId],
    queryFn: () => liveSessionsApi.privateNotes(sessionId),
    staleTime: Infinity,
  });
  const qc = useQueryClient();
  const hints = PAGE_HELP['live-window'].hints;
  // Pièce en cours de publication ('description', id de contenu, ou 'all') ; « Tout diffuser » : deux clics
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const publish = async (key: string, body: { description?: boolean; contentIds?: string[] }) => {
    setBusy(key);
    setError(null);
    try {
      await liveSessionsApi.publish(sessionId, body);
      setConfirmingAll(false);
      await qc.invalidateQueries({ queryKey: ['live-private-notes', sessionId, entryId] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Diffusion impossible');
    } finally {
      setBusy(null);
    }
  };
  const notes = data?.notes ?? [];
  const contents = data?.contents ?? [];
  const pieces = (data?.description ? 1 : 0) + contents.length;
  if (pieces === 0 && notes.length === 0) return null;
  const publishButton = (key: string, label: string, body: { description?: boolean; contentIds?: string[] }) => (
    <button type="button" className={BTN} disabled={busy !== null} title={hints?.publishPiece} aria-label={`Diffuser ${label}`}
      onClick={() => publish(key, body)}>
      <Send className="h-3 w-3" /> {busy === key ? 'Diffusion…' : 'Diffuser'}
    </button>
  );
  return (
    <div data-help-zone="live-window:diffusion" className={`mb-3 space-y-3 p-2 cursor-default ${CONFIDENTIAL_STYLE.box}`} onClick={(e) => e.stopPropagation()}>
      <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
        <Lock className="h-3 w-3" /> Réservé au présentateur — non diffusé
      </p>
      {notes.map((n) => (
        <section key={n.agendaId} aria-label={`Note : ${n.title}`}>
          <p className="mb-1 text-sm font-semibold">{n.title}</p>
          <SourceView description={n.description} contents={n.contents} />
        </section>
      ))}
      {pieces > 0 && (
        <section aria-label="Réservé de l'élément présenté" data-tour="live-publish-pieces" className="space-y-2">
          {notes.length > 0 && <p className="text-xs font-medium text-muted-foreground">Élément présenté</p>}
          {data?.description && (
            <div className="flex items-start gap-2">
              <div className="prose prose-sm dark:prose-invert min-w-0 flex-1 max-w-none text-foreground"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(data.description) }} />
              {publishButton('description', 'la description', { description: true })}
            </div>
          )}
          {contents.length > 0 && (
            <ul className="space-y-1">
              {contents.map((c) => {
                const thumb = contentThumb(c);
                const href = safeHref(c.url ?? undefined);
                const label = contentLabel(c) ?? '';
                const body = (
                  <span className="flex min-w-0 items-center gap-2">
                    {thumb && <img src={thumb} alt="" className="h-10 w-14 shrink-0 rounded border object-cover" />}
                    <span className="truncate text-sm" title={label}>{label}</span>
                  </span>
                );
                return (
                  <li key={c.id} className="flex items-center justify-between gap-2">
                    {href ? <a href={href} target="_blank" rel="noopener noreferrer" className="min-w-0 hover:underline">{body}</a> : body}
                    {publishButton(c.id, label, { contentIds: [c.id] })}
                  </li>
                );
              })}
            </ul>
          )}
          {pieces > 1 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {!confirmingAll ? (
                <button type="button" className={BTN} disabled={busy !== null} title={hints?.publishAll} onClick={() => setConfirmingAll(true)}>
                  <Send className="h-3 w-3" /> Tout diffuser
                </button>
              ) : (
                <>
                  <span>Tous les participants verront ces {pieces} éléments.</span>
                  <button type="button" disabled={busy !== null} className="rounded bg-orange-600 px-2 py-1 font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
                    onClick={() => publish('all', { description: !!data?.description, contentIds: contents.map((c) => c.id) })}>
                    {busy === 'all' ? 'Diffusion…' : 'Confirmer'}
                  </button>
                  <button type="button" disabled={busy !== null} className="rounded border border-border bg-background px-2 py-1 hover:bg-accent" onClick={() => setConfirmingAll(false)}>Annuler</button>
                </>
              )}
            </div>
          )}
          {error && <p className="text-xs text-red-600">{error}</p>}
        </section>
      )}
    </div>
  );
}
