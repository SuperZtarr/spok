/*
 * LiveRegiePage — régie d'une séance pour l'animateur et les présentateurs (demande Thomas 2026-12-13 : la fenêtre
 * flottante servait peu en animation ; les éléments à projeter prennent toute la vue, présentés autrement).
 * Route /live/:spaceId/regie (spaceId = espace de la séance), dans la zone de vue du Layout (bandeau et barre latérale gardés, demande Thomas
 * 2026-12-22 : elle prenait tout l'écran) — la page remplit la hauteur de cette zone (flex-1 min-h-0). Ouverte par « Ouvrir la régie »
 * (bandeau de la séance LiveSessionBar, pastille de la séance en direct LiveWindow). Usage type : la régie sur
 * l'ordinateur de l'animateur, la vue participant (LiveParticipantPage) castée sur la TV.
 * - En-tête : nom et état de la séance (LIVE_STATUS_STYLE), mode Confidentiel / Ouvert (DiffusionModeSwitch, animateur —
 *   refonte 2026-12-19 : tout le comportement de diffusion en découle), « Suivant », « Vue participant » (nouvel onglet),
 *   Démarrer / Terminer (animateur, avec confirmation pour Terminer), retour à l'espace de la séance.
 *   Suivant (nextRowId, agendaProgress.ts) : en Ouvert, projette la prochaine ligne non présentée ; en Confidentiel,
 *   choisit la carte suivante sans rien montrer.
 * - Centre : la préparation en cartes rangées par grappe (AgendaPanel layout="cards", AgendaCards) — projeter, ordonner,
 *   ajouter. Un clic sur une carte la choisit, projeter une carte aussi.
 * - Séparation réglable entre les deux (RegieSplitter, largeur mémorisée — 2026-12-19). Petit écran : colonne sous les
 *   cartes, moitié de la hauteur au plus (sinon une carte choisie cachait la liste).
 * - Colonne de droite : « Élément » = tout ce que contient la carte choisie et ce qui en est diffusé (AgendaRowContents ;
 *   contenu source réservé à l'auteur de la ligne et à l'animateur, un message sinon) ; « À l'écran » = ce que voit la
 *   salle (LiveCurrentContent sur asParticipantView) ; « Rechercher » (PresenterPanel) = projeter un élément hors
 *   préparation, qui y est ajouté et suit le mode.
 * Flux temps réel : la page fait de cette séance la séance active (setActive) ; LiveSessionHost (monté sur cette
 * route, sans fenêtre flottante) tient le seul flux de l'onglet et la fenêtre « avec les sous-éléments ? » ; la page lit
 * le cache (useLiveSession sans stream).
 * Participant (pas de rôle) : la page le renvoie à la vue participant. Libellés : liveLabels.ts.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowLeft, SkipForward, Tv } from 'lucide-react';
import { useLiveSession } from '../hooks/useLiveSession';
import { useActiveLiveSessionStore } from '../stores/activeLiveSession';
import { AgendaPanel } from '../components/live/AgendaPanel';
import { LiveCurrentContent } from '../components/live/LiveCurrentContent';
import { DiffusionModeSwitch } from '../components/live/DiffusionModeSwitch';
import { RegieSplitter, useSideWidth } from '../components/live/RegieSplitter';
import { PresenterPanel } from '../components/live/PresenterPanel';
import { AgendaRowContents } from '../components/live/AgendaRowContents';
import { useAuthStore } from '../stores/auth';
import { asParticipantView, participantViewUrl } from '../components/live/participantView';
import { nextRowId, projectedRowId } from '../components/live/agendaProgress';
import { LIVE_LABELS, LIVE_MODES } from '../components/live/liveLabels';
import { LIVE_ACTION_CLASS, LIVE_PANEL_CLASS, LIVE_STATUS_STYLE } from '../components/live/liveStyles';
import { ConfirmModal } from '../components/ConfirmModal';
import { PageHelpButton } from '../help/PageHelpButton';
import { pageHint } from '../help/pageHint';

type Side = 'element' | 'screen' | 'search';

export function LiveRegiePage() {
  const { spaceId } = useParams();
  const setActive = useActiveLiveSessionStore((s) => s.setActive);
  useEffect(() => { if (spaceId) setActive(spaceId); }, [spaceId, setActive]);
  const live = useLiveSession(spaceId);
  const state = live.state;
  const [side, setSide] = useState<Side>('element');
  const [sideWidth, setSideWidth] = useSideWidth();
  const userId = useAuthStore((s) => s.user?.id) ?? '';
  // Carte choisie (son contenu dans l'onglet Élément) ; pour un élément projeté par la recherche, sa ligne arrive par le
  // flux : la carte est retrouvée par sa copie
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchedCopyId, setSearchedCopyId] = useState<string | null>(null);
  const select = (rowId: string) => { setSelectedId(rowId); setSearchedCopyId(null); setSide('element'); };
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
  const mode = state.session.diffusionMode;
  const projectedId = projectedRowId(state.agenda, state.current);
  const current = state.current;
  const selected = state.agenda.find((a) => (searchedCopyId ? a.copyItemId === searchedCopyId : a.id === selectedId)) ?? null;
  // Suivant : part de la carte choisie en Confidentiel (rien n'est montré), de la carte projetée en Ouvert
  const nextId = isLive ? nextRowId(state.agenda, (mode === 'CONFIDENTIAL' ? selected?.id : null) ?? projectedId) : null;
  const next = nextId ? state.agenda.find((a) => a.id === nextId) : null;
  const goNext = () => {
    if (!next) return;
    select(next.id);
    if (mode === 'OPEN') run(() => live.displayAgenda(next.id));
  };
  const canSee = (row: { presenter: { id: string } }) => isHost || row.presenter.id === userId;
  const tabBtn = (t: Side) => `px-2 py-1 text-xs rounded ${side === t ? 'bg-accent text-foreground font-semibold' : 'text-muted-foreground hover:bg-accent'}`;

  return (
    <div data-testid="live-regie-page" className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
      <header data-help-zone="live-regie:entete" className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
        <Link to={`/spaces/${spaceId}`} aria-label="Retour à l'espace de la séance" title="Retour à l'espace de la séance" className="rounded p-1 hover:bg-accent">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <span className={`${statusStyle.markClass}`} aria-hidden>{statusStyle.mark}</span>
        <span className="truncate text-lg font-medium">{state.spaceName}</span>
        <span className={`text-xs ${statusStyle.text}`}>{statusStyle.label}</span>
        <DiffusionModeSwitch mode={mode} disabled={!isHost || status === 'ENDED'} onChange={(m) => run(() => live.setMode(m))} />
        {/* Prend la place restante et se coupe, sans jamais pousser les boutons à la ligne */}
        <span className="min-w-0 flex-1 basis-0 truncate text-xs text-muted-foreground" title={LIVE_MODES[mode].hint}><span className="hidden lg:inline">{LIVE_MODES[mode].hint}</span></span>
        {error && <span className="text-xs text-red-600">{error}</span>}
        {isLive && (
          <button type="button" data-help-zone="live-regie:suivant" className={LIVE_ACTION_CLASS} disabled={!next}
            title={!next ? 'Rien d\'autre à présenter' : mode === 'OPEN' ? `Projeter « ${next.title} »` : `Choisir « ${next.title} », sans rien montrer`}
            onClick={goNext}>
            <SkipForward className="h-3.5 w-3.5 shrink-0" /> <span className="max-w-[16rem] truncate">{LIVE_LABELS.next}{next ? ` : ${next.title}` : ''}</span>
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
            onSelect={(row) => select(row.id)} />
        </main>
        <RegieSplitter width={sideWidth} onChange={setSideWidth} />
        <aside data-help-zone="live-regie:ecran" style={{ '--regie-side': `${sideWidth}px` } as CSSProperties}
          className="flex max-h-[50%] w-full shrink-0 flex-col border-t border-border md:max-h-none md:w-[var(--regie-side)] md:max-w-[75%] md:border-t-0">
          <div className="flex items-center gap-1 border-b border-border px-2 py-1">
            <button type="button" data-help-zone="live-regie:element" className={tabBtn('element')} onClick={() => setSide('element')}>{LIVE_LABELS.element}</button>
            <button type="button" className={tabBtn('screen')} onClick={() => setSide('screen')}>{LIVE_LABELS.onScreen}</button>
            {isLive && <button type="button" className={tabBtn('search')} onClick={() => setSide('search')}>{LIVE_LABELS.search}</button>}
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-3">
            {side === 'element' ? (
              !selected
                ? <p className="text-sm text-muted-foreground">Cliquez sur une carte pour voir ce qu'elle contient. Rien n'est envoyé à l'écran.</p>
                : !canSee(selected)
                  ? <p className="text-sm text-muted-foreground">« {selected.title} » est une ligne de {selected.presenter.name} : seuls son auteur et l'animateur voient son contenu.</p>
                  : <AgendaRowContents key={selected.id} sessionId={state.session.id} row={selected} mode={mode} onScreen={selected.id === projectedId}
                      isLive={isLive} readOnly={status === 'ENDED'} onDisplay={() => run(() => live.displayAgenda(selected.id))}
                      onRemove={() => run(() => live.removeFromAgenda(selected.id))}
                      onParts={(parts, diffuse) => run(() => live.setParts(selected.id, parts, diffuse))} />
            ) : side === 'search' && isLive ? (
              <PresenterPanel state={state} onDisplay={async (sourceSpaceId, itemId) => { setSearchedCopyId(await live.displayItem(itemId, sourceSpaceId)); setSide('element'); }} />
            ) : (
              <>
                {/* Ce que voit la salle (même rendu que la vue participant, en petit) */}
                <div className="rounded border border-border p-3">
                  {current
                    ? <>
                        <p className="mb-1 font-semibold">{current.item.title || 'Sans titre'}</p>
                        <LiveCurrentContent state={asParticipantView(state)} participantPreview />
                      </>
                    : <p className="text-sm text-muted-foreground">{isLive ? 'Rien à l\'écran pour l\'instant.' : statusStyle.label}</p>}
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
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
