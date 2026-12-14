/*
 * LiveParticipantPage — vue participant d'une séance, dans son propre onglet (demande Thomas 2026-12-13 : animer avec
 * son compte dans un onglet, et caster sur la TV un autre onglet qui montre ce que voit un simple participant).
 * Route /live/:spaceId/participant (spaceId = espace de la séance), ouverte par « Vue participant » de la fenêtre en
 * direct (LiveWindow). Hors Layout : plein écran, sans barre latérale ni bandeau ; LiveSessionHost n'est PAS monté sur
 * cette route (App.tsx) — la page ouvre le seul flux SSE de l'onglet (useLiveSession stream: true).
 * Affiche l'état ramené à un participant (asParticipantView, participantView.ts) : élément présenté en grand
 * (LiveCurrentContent size="screen", question sans boutons d'issue), préparation telle qu'un participant la voit, en
 * lecture seule (AgendaPanel readOnly), masquée par défaut (choix mémorisé). « Plein écran » = plein écran du navigateur.
 * Aperçu d'affichage seulement : le compte garde ses droits (un vote reste le vote de l'animateur).
 * Séance pas commencée ou terminée : message d'attente. Pas d'accès : message (l'API refuse).
 */
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Maximize2, Minimize2, Radio } from 'lucide-react';
import { useLiveSession } from '../hooks/useLiveSession';
import { LiveCurrentContent } from '../components/live/LiveCurrentContent';
import { AgendaPanel } from '../components/live/AgendaPanel';
import { asParticipantView } from '../components/live/participantView';
import { LIVE_LABELS } from '../components/live/liveLabels';

const AGENDA_KEY = 'spok-live-participant-agenda';

export function LiveParticipantPage() {
  const { spaceId } = useParams();
  const live = useLiveSession(spaceId, { stream: true });
  const [agendaOpen, setAgendaOpen] = useState(() => {
    try { return localStorage.getItem(AGENDA_KEY) === '1'; } catch { return false; }
  });
  const [fullscreen, setFullscreen] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  useEffect(() => {
    try { localStorage.setItem(AGENDA_KEY, agendaOpen ? '1' : '0'); } catch { /* réglage pour la page seulement */ }
  }, [agendaOpen]);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const raw = live.state;
  const state = raw ? asParticipantView(raw) : raw;
  useEffect(() => { document.title = state ? `${state.spaceName} — vue participant` : 'Vue participant'; }, [state?.spaceName]); // eslint-disable-line react-hooks/exhaustive-deps

  const message = live.isError
    ? 'Vous n\'avez pas accès à cette séance.'
    : state === null
      ? 'Cette page ne correspond à aucune séance.'
      : !state
        ? 'Chargement…'
        : state.session.status === 'PREPARED'
          ? 'La séance n\'a pas encore commencé.'
          : state.session.status === 'ENDED'
            ? 'La séance est terminée.'
            : !state.current
              ? 'En attente du premier élément…'
              : null;

  const btn = 'inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-sm hover:bg-accent';

  return (
    <div data-testid="live-participant-page" className="flex h-screen flex-col bg-background text-foreground">
      <header className="flex items-center gap-3 border-b border-border px-4 py-2">
        <Radio className="h-5 w-5 shrink-0 text-red-500" />
        <span className="flex-1 truncate text-lg font-medium">{state?.spaceName ?? 'Séance'}</span>
        <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">{LIVE_LABELS.participantView}</span>
        {state && (
          <button type="button" className={btn} aria-pressed={agendaOpen} onClick={() => setAgendaOpen((v) => !v)}>
            {`${LIVE_LABELS.agendaPreview} (${state.agenda.length})`}
          </button>
        )}
        <button type="button" className={btn} onClick={toggleFullscreen} aria-label={fullscreen ? 'Quitter le plein écran' : 'Plein écran'}>
          {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </header>
      <div className="flex min-h-0 flex-1">
        <main className="min-w-0 flex-1 overflow-auto px-10 py-8">
          {message
            ? <p className="mt-24 text-center text-3xl text-muted-foreground">{message}</p>
            : state && <div className="mx-auto max-w-6xl"><LiveCurrentContent state={state} live={live} size="screen" participantPreview /></div>}
        </main>
        {state && agendaOpen && (
          <aside className="w-96 shrink-0 overflow-auto border-l border-border">
            <AgendaPanel state={state} live={live} compact readOnly />
          </aside>
        )}
      </div>
    </div>
  );
}
