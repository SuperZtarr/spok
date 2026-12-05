/*
 * PrivateNotes — encadré « Réservé au présentateur — non diffusé » de la fenêtre en direct (2026-12-05) :
 * - la description de l'élément SOURCE quand la ligne affichée ne la diffuse pas (AgendaShareDialog) ;
 * - les notes du présentateur (lignes presenterNote) placées juste avant la ligne affichée dans la préparation :
 *   titre, description et contenus (SourceView) — celles de l'utilisateur, toutes pour l'animateur.
 * Aide-mémoire de l'animateur et des présentateurs : ne le rendre QUE pour eux (state.myRole !== 'PARTICIPANT') ;
 * l'API le refuse aux participants et filtre ce que chacun peut lire (GET /live-sessions/:id/private-notes).
 * Props : sessionId, entryId (affichage courant : la requête est relue à chaque nouvel affichage).
 * Rien n'est rendu quand il n'y a ni description réservée ni note.
 * Zones confidentielles en rouge clair (CONFIDENTIAL_STYLE, liveStyles.ts — 2026-12-05).
 */
import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { liveSessionsApi } from '../../lib/api';
import { sanitizeHtml } from '../../lib/sanitizeHtml';
import { SourceView } from './SourceView';
import { CONFIDENTIAL_STYLE } from './liveStyles';

export function PrivateNotes({ sessionId, entryId }: { sessionId: string; entryId: string }) {
  const { data } = useQuery({
    queryKey: ['live-private-notes', sessionId, entryId],
    queryFn: () => liveSessionsApi.privateNotes(sessionId),
    staleTime: Infinity,
  });
  const notes = data?.notes ?? [];
  if (!data?.description && notes.length === 0) return null;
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
      {data?.description && (
        <section aria-label="Description réservée">
          {notes.length > 0 && <p className="mb-1 text-xs font-medium text-muted-foreground">Description de l'élément présenté</p>}
          <div className="prose prose-sm dark:prose-invert max-w-none text-foreground"
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(data.description) }} />
        </section>
      )}
    </div>
  );
}
