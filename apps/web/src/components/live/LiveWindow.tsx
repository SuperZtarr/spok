/*
 * LiveWindow — fenêtre flottante « en direct » de la séance active, rendue par LiveSessionHost sur TOUTES les
 * pages tant que la séance est LIVE. Onglet « En cours » : copie présentée (titre, « présenté par », description
 * nettoyée par sanitizeHtml — règle user-html-sanitized —, contenus de la copie par ItemContentsRead comme la fiche
 * en mode Afficher (2026-12-04 ; clics sans ouvrir la fiche), sous-items révélés) + pour l'animateur SEUL la section
 * « À révéler » (PendingChildren). Onglet « Rechercher » (PresenterPanel) pour l'animateur/les présentateurs.
 * Préparation à côté de la fenêtre (demande Thomas 2026-12-04) : sur ordinateur, AgendaPanel compact s'affiche dans
 * un panneau collé à la fenêtre (à droite, sinon à gauche — sidePanelPlacement), qui la suit quand on la déplace ou la
 * redimensionne ; en plein écran, colonne à droite DANS la fenêtre ; masqué quand la fenêtre est réduite. Le bouton
 * « Organiser la préparation (N) » / « Voir et compléter la préparation (N) » (liveLabels) l'affiche ou le masque ;
 * choix mémorisé (geo.agendaOpen). Pas de place des deux côtés, ou écran étroit : la préparation redevient un onglet.
 * Libellés : liveLabels.ts, jamais en dur ici.
 * Déplaçable (barre de titre), redimensionnable (poignée bas-droite), réductible, plein écran ; géométrie
 * mémorisée (liveWindowGeometry). Portail sur document.body (z-40, sous les modales z-50) : ne jamais l'insérer
 * dans Layout.tsx. « Aller à la séance » ouvre l'espace de séance ; « Quitter le direct » oublie la séance active.
 * Écran étroit (< 768px, useIsNarrowScreen) : plein écran, sans déplacement ni redimensionnement ; « Voir l'espace »
 * réduit la fenêtre en barre en bas d'écran, « Retour au direct » la rouvre ; chaque nouvel affichage la ramène au premier plan.
 * Question affichée (2026-11-08) : QuestionPanel variant="live" sous le contenu — chacun vote, l'animateur note l'issue
 * en un clic ; décompte relu à chaque événement « question » du flux (useLiveSession). Ses clics n'ouvrent pas la fiche.
 * Description réservée (2026-12-05) : PrivateNotes, encadré « Réservé au présentateur », pour l'animateur et les
 * présentateurs (presenter) seulement — la copie diffusée, elle, n'a pas de description.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Maximize2, Minimize2, Radio, LogIn, X } from 'lucide-react';
import type { LiveSessionState } from '@spok/shared';
import type { LiveSessionHandle } from '../../hooks/useLiveSession';
import { clampGeometry, loadGeometry, saveGeometry, sidePanelPlacement, SIDE_PANEL_WIDTH, type Geometry } from './liveWindowGeometry';
import { AgendaPanel } from './AgendaPanel';
import { PresenterPanel } from './PresenterPanel';
import { PendingChildren } from './PendingChildren';
import { PrivateNotes } from './PrivateNotes';
import { QuestionPanel } from '../question/QuestionPanel';
import { PageHelpButton } from '../../help/PageHelpButton';
import { sanitizeHtml } from '../../lib/sanitizeHtml';
import { ItemContentsRead } from '../contents/ItemContentsSection';
import { LIVE_LABELS, agendaLabel } from './liveLabels';

interface Props {
  state: LiveSessionState;
  live: LiveSessionHandle;
  onOpenItem: (itemId: string) => void;
  onGoToSession: () => void;
  onLeave: () => void;
}

type Tab = 'live' | 'agenda' | 'search';

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });

const NARROW_QUERY = '(max-width: 767px)';

/** Écran étroit (mobile) — suit les changements de taille / d'orientation. */
function useIsNarrowScreen() {
  const [narrow, setNarrow] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(NARROW_QUERY).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(NARROW_QUERY);
    const onChange = () => setNarrow(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return narrow;
}

/** Taille de l'écran, suivie (place du panneau de préparation). */
function useViewport() {
  const [vp, setVp] = useState(viewport);
  useEffect(() => {
    const onResize = () => setVp(viewport());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return vp;
}

export function LiveWindow({ state, live, onOpenItem, onGoToSession, onLeave }: Props) {
  const [geo, setGeo] = useState<Geometry>(() => clampGeometry(loadGeometry(), viewport()));
  const [tab, setTab] = useState<Tab>('live');
  const [flash, setFlash] = useState(false);
  const drag = useRef<{ kind: 'move' | 'resize'; startX: number; startY: number; origin: Geometry } | null>(null);
  const currentId = state.current?.entry.id;
  const presenter = state.myRole !== 'PARTICIPANT';
  const narrow = useIsNarrowScreen();
  const vp = useViewport();
  const [mobileView, setMobileView] = useState<'live' | 'space'>('live');

  // Préparation à côté : collée à la fenêtre (mode normal, s'il y a la place) ou colonne interne (plein écran)
  const sideLeft = !narrow && geo.mode === 'normal' ? sidePanelPlacement(geo, vp) : null;
  const sideAvailable = !narrow && (geo.mode === 'maximized' || sideLeft !== null);
  const showSide = sideAvailable && geo.agendaOpen;
  const agendaText = agendaLabel(state.myRole, state.agenda.length);

  useEffect(() => { saveGeometry(geo); }, [geo]);
  useEffect(() => {
    if (!currentId) return;
    setTab('live');
    setMobileView('live');
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 1500);
    return () => clearTimeout(t);
  }, [currentId]);
  // La préparation a quitté les onglets (place retrouvée) : revenir à « En cours »
  useEffect(() => { if (sideAvailable && tab === 'agenda') setTab('live'); }, [sideAvailable, tab]);

  const onPointerDown = (kind: 'move' | 'resize') => (e: React.PointerEvent) => {
    if (geo.mode === 'maximized' || narrow) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { kind, startX: e.clientX, startY: e.clientY, origin: geo };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const next = d.kind === 'move'
      ? { ...d.origin, x: d.origin.x + dx, y: d.origin.y + dy }
      : { ...d.origin, width: d.origin.width + dx, height: d.origin.height + dy };
    setGeo(clampGeometry(next, viewport()));
  };
  const onPointerUp = () => { drag.current = null; };
  const toggleAgenda = () => setGeo((g) => ({ ...g, agendaOpen: !g.agendaOpen }));

  const current = state.current;

  // Mobile, espace visible : barre compacte en bas d'écran
  if (narrow && mobileView === 'space') {
    return createPortal(
      <div data-testid="live-window" className="fixed z-40 left-0 right-0 bottom-0 flex items-center gap-2 border-t border-border bg-background px-3 py-2 shadow-2xl">
        <Radio className="h-4 w-4 shrink-0 text-red-500" />
        <span className="flex-1 truncate text-sm">{current ? current.item.title || 'Sans titre' : 'En direct'}</span>
        <button className="rounded bg-orange-500 px-2 py-1 text-xs text-white" onClick={() => setMobileView('live')}>Retour au direct</button>
      </div>,
      document.body,
    );
  }

  const expanded = narrow || geo.mode !== 'minimized';
  const style: React.CSSProperties = narrow
    ? { inset: 0 }
    : geo.mode === 'maximized'
    ? { inset: 16 }
    : geo.mode === 'minimized'
      ? { left: geo.x, top: geo.y, width: 300 }
      : { left: geo.x, top: geo.y, width: geo.width, height: geo.height };
  const headerBtn = 'p-1 hover:bg-muted rounded';
  const tabBtn = (t: Tab) => `px-2 py-1 text-xs rounded ${tab === t ? 'bg-accent text-foreground font-semibold' : 'text-muted-foreground hover:bg-accent'}`;

  // Préparation à côté de la fenêtre : en-tête (libellé + masquer) et liste compacte
  const sideAgenda = (
    <>
      <div className="flex items-center gap-1 px-3 py-2 border-b border-border">
        <span className="flex-1 truncate text-sm font-medium">{agendaText}</span>
        <button aria-label="Masquer la préparation" title="Masquer la préparation" className={headerBtn} onClick={toggleAgenda}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-auto"><AgendaPanel state={state} live={live} compact /></div>
    </>
  );

  return createPortal(
    <>
    <div
      data-testid="live-window"
      className={`fixed z-40 flex flex-col rounded-lg border bg-background shadow-2xl ${flash ? 'border-orange-500 ring-2 ring-orange-500' : 'border-border'}`}
      style={style}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      <div data-tour="live-header" data-help-zone="live-window:barre" className="flex items-center gap-1 px-3 py-2 border-b border-border cursor-move select-none" onPointerDown={onPointerDown('move')}>
        <Radio className="h-4 w-4 shrink-0 text-red-500" />
        <span className="text-sm font-medium truncate flex-1" title={state.spaceName}>
          {current ? current.item.title || 'Sans titre' : 'En attente du premier élément'}
        </span>
        {narrow && (
          <button className="rounded border border-border px-2 py-0.5 text-xs" onClick={() => { setMobileView('space'); onGoToSession(); }}>Voir l'espace</button>
        )}
        {/* Aide : hors de la zone de déplacement */}
        <span onPointerDown={(e) => e.stopPropagation()}><PageHelpButton pageKey="live-window" /></span>
        <button aria-label="Aller à la séance" title="Aller à la séance" className={headerBtn} onPointerDown={(e) => e.stopPropagation()} onClick={onGoToSession}>
          <LogIn className="h-4 w-4" />
        </button>
        {!narrow && <>
        <button aria-label={geo.mode === 'minimized' ? 'Agrandir' : 'Réduire'} className={headerBtn} onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setGeo((g) => ({ ...g, mode: g.mode === 'minimized' ? 'normal' : 'minimized' }))}>
          <Minus className="h-4 w-4" />
        </button>
        <button aria-label={geo.mode === 'maximized' ? 'Restaurer' : 'Plein écran'} className={headerBtn} onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setGeo((g) => ({ ...g, mode: g.mode === 'maximized' ? 'normal' : 'maximized' }))}>
          {geo.mode === 'maximized' ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
        </>}
        <button aria-label="Quitter le direct" title="Quitter le direct" className={headerBtn} onPointerDown={(e) => e.stopPropagation()} onClick={onLeave}>
          <X className="h-4 w-4" />
        </button>
      </div>
      {expanded && (
        <div data-tour="live-tabs" data-help-zone="live-window:onglets" className="flex items-center gap-1 px-2 py-1 border-b border-border">
          <button className={tabBtn('live')} onClick={() => setTab('live')}>{LIVE_LABELS.current}</button>
          {/* Préparation en onglet seulement quand elle ne peut pas s'afficher à côté (mobile, pas de place) */}
          {!sideAvailable && <button className={tabBtn('agenda')} onClick={() => setTab('agenda')}>{agendaText}</button>}
          {presenter && <button className={tabBtn('search')} onClick={() => setTab('search')}>{LIVE_LABELS.search}</button>}
          {sideAvailable && (
            <button data-tour="live-agenda-toggle" aria-pressed={geo.agendaOpen} onClick={toggleAgenda}
              className={`ml-auto px-2 py-1 text-xs rounded ${geo.agendaOpen ? 'bg-accent text-foreground font-semibold' : 'text-muted-foreground hover:bg-accent'}`}>
              {agendaText}
            </button>
          )}
        </div>
      )}
      {expanded && (
        <div className="flex-1 min-h-0 flex">
          <div className="flex-1 min-w-0 flex flex-col">
            {tab === 'agenda' && !sideAvailable && (
              <div className="flex-1 overflow-auto"><AgendaPanel state={state} live={live} compact /></div>
            )}
            {tab === 'search' && presenter && (
              <div className="flex-1 overflow-auto">
                <PresenterPanel state={state} onDisplay={(spaceId, itemId) => live.displayItem(itemId, spaceId)} />
              </div>
            )}
            {(tab === 'live' || (tab === 'search' && !presenter)) && (
              <div data-tour="live-content" data-help-zone="live-window:contenu" className="flex-1 overflow-auto p-4 cursor-pointer" onClick={() => current && onOpenItem(current.item.id)}>
                {current && (
                  <>
                    <p className="text-xs text-muted-foreground mb-2">Présenté par {current.entry.user.name}</p>
                    {/* Description réservée (non diffusée) : animateur et présentateurs seulement */}
                    {presenter && <PrivateNotes sessionId={state.session.id} entryId={current.entry.id} />}
                    {current.item.description && (
                      <div
                        className="prose prose-sm dark:prose-invert max-w-none text-foreground"
                        dangerouslySetInnerHTML={{ __html: sanitizeHtml(current.item.description) }}
                      />
                    )}
                    {/* Contenus de la copie (images, fichiers, liens, schémas, coordonnées) : même affichage que la fiche en mode Afficher */}
                    {!!current.item.contents?.length && (
                      <div className="mt-3 cursor-default" onClick={(e) => e.stopPropagation()}>
                        <ItemContentsRead contents={current.item.contents} />
                      </div>
                    )}
                    {current.children.length > 0 && (
                      <ul className="mt-3 space-y-1 text-sm list-disc pl-5">
                        {current.children.map((c) => <li key={c.id}>{c.title || 'Sans titre'}</li>)}
                      </ul>
                    )}
                    {/* Question affichée : votes de tous, gros boutons d'issue pour l'animateur (l'API réserve l'issue à l'animateur) */}
                    {current.item.type === 'QUESTION' && (
                      <div data-help-zone="live-window:question" className="mt-3 cursor-default">
                        <QuestionPanel spaceId={state.session.spaceId} itemId={current.item.id} variant="live" />
                      </div>
                    )}
                    {state.myRole === 'HOST' && <PendingChildren sessionId={state.session.id} entryId={current.entry.id} live={live} />}
                  </>
                )}
              </div>
            )}
          </div>
          {/* Plein écran : la préparation en colonne à droite, dans la fenêtre */}
          {geo.mode === 'maximized' && showSide && !narrow && (
            <aside data-testid="live-agenda-side" data-help-zone="live-window:preparation" className="flex flex-col shrink-0 border-l border-border" style={{ width: SIDE_PANEL_WIDTH }}>
              {sideAgenda}
            </aside>
          )}
        </div>
      )}
      {!narrow && geo.mode === 'normal' && (
        <div aria-label="Redimensionner" className="absolute bottom-0 right-0 h-4 w-4 cursor-se-resize" onPointerDown={onPointerDown('resize')} />
      )}
    </div>
    {/* Mode normal : la préparation dans un panneau collé à la fenêtre, qui la suit */}
    {geo.mode === 'normal' && showSide && sideLeft !== null && (
      <div data-testid="live-agenda-side" data-help-zone="live-window:preparation"
        className="fixed z-40 flex flex-col rounded-lg border border-border bg-background shadow-2xl"
        style={{ left: sideLeft, top: geo.y, width: SIDE_PANEL_WIDTH, height: geo.height }}>
        {sideAgenda}
      </div>
    )}
    </>,
    document.body,
  );
}
