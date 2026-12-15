/*
 * LiveRegiePage — régie d'une séance pour l'animateur et les présentateurs (demande Thomas 2026-12-13 : la fenêtre
 * flottante servait peu en animation ; les éléments à projeter prennent toute la vue, présentés autrement).
 * Route /live/:spaceId/regie (spaceId = espace de la séance), hors Layout, plein écran. Ouverte par « Ouvrir la régie »
 * (bandeau de la séance LiveSessionBar, pastille de la séance en direct LiveWindow). Usage type : la régie sur
 * l'ordinateur de l'animateur, la vue participant (LiveParticipantPage) castée sur la TV.
 * - En-tête : nom et état de la séance (LIVE_STATUS_STYLE), « Suivant » (projette la prochaine ligne non présentée,
 *   nextRowId — agendaProgress.ts), « Vue participant » (nouvel onglet), Démarrer / Terminer (animateur, avec
 *   confirmation pour Terminer), retour à l'espace de la séance.
 * - Centre : la préparation en grandes cartes (AgendaPanel layout="cards") — projeter, diffuser, ordonner, ajouter.
 * - Colonne de droite : en tête, quel que soit l'onglet (2026-12-15, demande Thomas : les boutons « Diffuser » des
 *   contenus disparaissaient sur l'onglet Aperçu), l'encadré réservé de l'élément à l'écran (PrivateNotes, Diffuser
 *   pièce par pièce) et « À révéler » (PendingChildren, animateur) ; onglet « À l'écran » : ce que voit la salle
 *   (LiveCurrentContent sur asParticipantView) ; onglet « Rechercher »
 *   (PresenterPanel) pour projeter un élément hors préparation.
 * - Onglet « Aperçu » (2026-12-13) : clic sur une carte → son rendu à l'écran avec sa diffusion actuelle, puis ce
 *   qu'elle ne diffuse pas, estompé (AgendaRowContents) ; Projeter, Régler la diffusion. Contenu source réservé à
 *   l'auteur de la ligne et à l'animateur : pour une autre ligne, un message.
 * Flux temps réel : la page fait de cette séance la séance active (setActive) ; LiveSessionHost (monté sur cette
 * route, sans fenêtre flottante) tient le seul flux de l'onglet et les fenêtres « avec les sous-éléments ? » /
 * « Diffuser » ; la page lit le cache (useLiveSession sans stream).
 * Participant (pas de rôle) : la page le renvoie à la vue participant. Libellés : liveLabels.ts.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowLeft, SkipForward, Tv } from 'lucide-react';
import { useLiveSession } from '../hooks/useLiveSession';
import { useActiveLiveSessionStore } from '../stores/activeLiveSession';
import { AgendaPanel } from '../components/live/AgendaPanel';
import { LiveCurrentContent } from '../components/live/LiveCurrentContent';
import { PrivateNotes } from '../components/live/PrivateNotes';
import { PendingChildren } from '../components/live/PendingChildren';
import { PresenterPanel } from '../components/live/PresenterPanel';
import { AgendaRowContents } from '../components/live/AgendaRowContents';
import { AgendaShareDialog } from '../components/live/AgendaShareDialog';
import { useAuthStore } from '../stores/auth';
import { asParticipantView, participantViewUrl } from '../components/live/participantView';
import { nextRowId, projectedRowId } from '../components/live/agendaProgress';
import { LIVE_LABELS } from '../components/live/liveLabels';
import { LIVE_ACTION_CLASS, LIVE_PANEL_CLASS, LIVE_STATUS_STYLE } from '../components/live/liveStyles';
import { ConfirmModal } from '../components/ConfirmModal';
import { PageHelpButton } from '../help/PageHelpButton';
import { pageHint } from '../help/pageHint';

type Side = 'screen' | 'preview' | 'search';

export function LiveRegiePage() {
  const { spaceId } = useParams();
  const setActive = useActiveLiveSessionStore((s) => s.setActive);
  useEffect(() => { if (spaceId) setActive(spaceId); }, [spaceId, setActive]);
  const live = useLiveSession(spaceId);
  const state = live.state;
  const [side, setSide] = useState<Side>('screen');
  const userId = useAuthStore((s) => s.user?.id) ?? '';
  // Carte choisie : son aperçu (rendu à l'écran, ce qui n'est pas diffusé) dans l'onglet Aperçu
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { document.title = state ? `${state.spaceName} — régie` : 'Régie'; }, [state?.spaceName]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); }
  };

  if (live.isError) return <p className="p-10 text-center text-lg text-muted-foreground">Vous n'avez pas accès à cette séance.</p>;
  if (state === null) return <p className="p-10 text-center text-lg text-muted-foreground">Cette page ne correspond à aucune séance.</p>;
  if (!state || !spaceId) return <p className="p-10 text-center text-muted-foreground">Chargement…</p>;
  // Un participant n'a rien à piloter : la vue participant lui montre la séance
  if (state.myRole === 'PARTICIPANT') return <Navigate to={participantViewUrl(spaceId)} replace />;

  const status = state.session.status;
  const isHost = state.myRole === 'HOST';
  const isLive = status === 'LIVE';
  const statusStyle = LIVE_STATUS_STYLE[status];
  const projectedId = projectedRowId(state.agenda, state.current);
  const nextId = isLive ? nextRowId(state.agenda, projectedId) : null;
  const next = nextId ? state.agenda.find((a) => a.id === nextId) : null;
  const current = state.current;
  const selected = selectedId ? state.agenda.find((a) => a.id === selectedId) ?? null : null;
  const sharing = sharingId ? state.agenda.find((a) => a.id === sharingId) ?? null : null;
  const canSee = (row: { presenter: { id: string } }) => isHost || row.presenter.id === userId;
  const tabBtn = (t: Side) => `px-2 py-1 text-xs rounded ${side === t ? 'bg-accent text-foreground font-semibold' : 'text-muted-foreground hover:bg-accent'}`;

  return (
    <div data-testid="live-regie-page" className="flex h-screen flex-col bg-background text-foreground">
      <header data-help-zone="live-regie:entete" className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
        <Link to={`/spaces/${spaceId}`} aria-label="Retour à l'espace de la séance" title="Retour à l'espace de la séance" className="rounded p-1 hover:bg-accent">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <span className={`${statusStyle.markClass}`} aria-hidden>{statusStyle.mark}</span>
        <span className="truncate text-lg font-medium">{state.spaceName}</span>
        <span className={`text-xs ${statusStyle.text}`}>{statusStyle.label}</span>
        <span className="flex-1" />
        {error && <span className="text-xs text-red-600">{error}</span>}
        {isLive && (
          <button type="button" data-help-zone="live-regie:suivant" className={LIVE_ACTION_CLASS} disabled={!next}
            title={next ? `Projeter « ${next.title} »` : 'Tout a été présenté'}
            onClick={() => next && run(() => live.displayAgenda(next.id))}>
            <SkipForward className="h-3.5 w-3.5" /> {LIVE_LABELS.next}{next ? ` : ${next.title}` : ''}
          </button>
        )}
        <button type="button" data-help-zone="live-regie:participant" className={LIVE_PANEL_CLASS} title={LIVE_LABELS.openParticipantView}
          onClick={() => window.open(participantViewUrl(spaceId), '_blank', 'noopener')}>
          <Tv className="h-3.5 w-3.5" /> {LIVE_LABELS.participantView}
        </button>
        {isHost && status === 'PREPARED' && <button type="button" className={LIVE_ACTION_CLASS} onClick={() => run(live.start)}>{LIVE_LABELS.start}</button>}
        {isHost && isLive && <button type="button" className={LIVE_ACTION_CLASS} onClick={() => setConfirmEnd(true)}>{LIVE_LABELS.end}</button>}
        <PageHelpButton pageKey="live-regie" />
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <main data-help-zone="live-regie:preparation" className="min-w-0 flex-1 overflow-auto">
          <AgendaPanel state={state} live={live} layout="cards" selectedId={selected?.id ?? null}
            onSelect={(row) => { setSelectedId(row.id); setSide('preview'); }} />
        </main>
        <aside data-help-zone="live-regie:ecran" className="flex w-full shrink-0 flex-col border-t border-border md:w-[26rem] md:border-l md:border-t-0">
          <div className="flex items-center gap-1 border-b border-border px-2 py-1">
            <button type="button" className={tabBtn('screen')} onClick={() => setSide('screen')}>{LIVE_LABELS.onScreen}</button>
            <button type="button" data-help-zone="live-regie:apercu" className={tabBtn('preview')} onClick={() => setSide('preview')}>{LIVE_LABELS.preview}</button>
            {isLive && <button type="button" className={tabBtn('search')} onClick={() => setSide('search')}>{LIVE_LABELS.search}</button>}
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-3">
            {/* Élément à l'écran, pour vous seul et quel que soit l'onglet (2026-12-15) : ce qui reste réservé, avec
                « Diffuser » pièce par pièce, et les sous-éléments à révéler */}
            {current && (
              <div data-help-zone="live-regie:reserve" className="mb-3 space-y-2">
                <PrivateNotes sessionId={state.session.id} entryId={current.entry.id} />
                {isHost && <PendingChildren sessionId={state.session.id} entryId={current.entry.id} live={live} />}
              </div>
            )}
            {side === 'preview' ? (
              !selected
                ? <p className="text-sm text-muted-foreground">Cliquez sur une carte pour voir son rendu à l'écran et ce qu'elle ne diffuse pas.</p>
                : !canSee(selected)
                  ? <p className="text-sm text-muted-foreground">« {selected.title} » est une ligne d'un autre présentateur : seuls son auteur et l'animateur voient son contenu.</p>
                  : <AgendaRowContents sessionId={state.session.id} row={selected} canDisplay={isLive}
                      onDisplay={() => run(() => live.displayAgenda(selected.id))} onShare={() => setSharingId(selected.id)} />
            ) : side === 'search' && isLive ? (
              <PresenterPanel state={state} onDisplay={(sourceSpaceId, itemId) => live.displayItem(itemId, sourceSpaceId)} />
            ) : (
              <>
                {/* Ce que voit la salle (même rendu que la vue participant, en petit) */}
                <div className="rounded border border-border p-3">
                  {current
                    ? <>
                        <p className="mb-1 font-semibold">{current.item.title || 'Sans titre'}</p>
                        <LiveCurrentContent state={asParticipantView(state)} live={live} participantPreview />
                      </>
                    : <p className="text-sm text-muted-foreground">{isLive ? 'Rien à l\'écran pour l\'instant.' : statusStyle.label}</p>}
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
      {sharing && (
        <AgendaShareDialog sessionId={state.session.id} row={sharing}
          onSave={(share) => live.setAgendaShare(sharing.id, share)} onClose={() => setSharingId(null)} />
      )}
      {createPortal(
        <ConfirmModal
          isOpen={confirmEnd}
          onClose={() => setConfirmEnd(false)}
          onConfirm={() => { setConfirmEnd(false); run(live.end); }}
          title={LIVE_LABELS.end}
          message={pageHint('live-session', 'end') ?? ''}
          confirmLabel={LIVE_LABELS.end}
          confirmVariant="destructive"
        />,
        document.body,
      )}
    </div>
  );
}
