/*
 * LiveSessionBar — bandeau d'un espace de séance, rendu en 3e ligne de SpaceToolbar (liveSessionBarSlot) :
 * statut (préparée / en direct / terminée), présence, boutons « Préparation » (AgendaPanel — la préparation ;
 * libellé renommé à la demande de Thomas 2026-10-11), « Fil » (SessionTimeline), « Présenter » (recherche, en direct, host/présentateurs),
 * « Présentateurs » (host : choix parmi les membres de l'espace parent), « Invités » (host, toute séance : InviteesPanel —
 * invités qui voient la séance sans l'espace parent ; ajout tant que non terminée, retrait toujours), « Démarrer la séance » (host, préparée)
 * et « Terminer » (host, en direct, avec confirmation) ; séance terminée : « Créer la suite » (host, si pas encore
 * de suite) → SuiteDialog (date prévue de la suite, qui la nomme) ; liens « Suite de … » / « Suite : … » vers les séances liées. Panneaux en popover simples, pas de modale.
 * members = membres de l'espace PARENT (on peut désigner quelqu'un qui n'a pas encore rejoint).
 * Boutons (liveStyles.ts) : panneaux en gris neutre (2026-12-04, avant orange clair), actions en orange vif, panneau
 * ouvert = bouton cerclé ; « Terminer » aussi en orange vif (confirmation conservée).
 * Aide (2026-10-28) : « ? » en tête du bandeau (fiche components/help/live-session.help.ts, tour sur les repères
 * live-*) ; l'explication d'un bouton est affichée DANS ce qu'il ouvre (décision Thomas) : en tête du panneau
 * (pageHint('live-session', <panneau>) — Préparation : par AgendaPanel), dans la confirmation de « Terminer », dans la
 * fenêtre de « Créer la suite » ; seul « Démarrer », qui n'ouvre rien, a une infobulle. Zones du mode Aide
 * live-session:bar / live-session:panel. Tout bouton ajouté = son texte dans la fiche.
 * Compte-rendu (2026-11-08, séance terminée) : « Compte-rendu » ouvre la Note pour tous (infobulle) ; l'animateur a
 * « Régénérer » (confirmation : tout ce qui précède « Décisions » est réécrit) ou, si la Note manque (séance close avant
 * la fonction, échec, Note supprimée), « Créer le compte-rendu ». Les deux ouvrent la Note ensuite.
 * Mobile : le bandeau passe à la ligne (flex-wrap) pour que tous les boutons restent visibles ; panneaux bornés à
 * la largeur de l'écran.
 * Libellés (décision Thomas 2026-12-04) : ils disent l'action réelle et viennent TOUS de liveLabels.ts (« Organiser la
 * préparation (N) » / « Voir et compléter la préparation (N) », « Voir l'historique », « Rechercher » — ancien « Présenter »,
 * « Choisir les présentateurs », « Gérer les invités », « Terminer la séance », « Ouvrir / Créer / Régénérer le
 * compte-rendu », « Préparer la suite »). Les noms de panneaux ci-dessus sont les anciens noms, gardés comme clés.
 * « Ouvrir la régie » (2026-12-13) : animateur et présentateurs, séance préparée ou en direct → LiveRegiePage (plein
 * écran : préparation en cartes, Suivant, À l'écran, vue participant).
 * Mode préparation (2026-12-04) : séance préparée → pastille bleue (information) DANS la ligne du bandeau, à la place
 * de l'état — « Mode préparation » + message court selon le rôle (hints preparedHost / preparedPresenter /
 * preparedParticipant). Pas de ligne à part (trop de lignes dans la barre, Thomas). « Démarrer la séance » en bout de ligne.
 * Confirmations (Terminer, Régénérer) rendues en portail sur document.body : la fenêtre en direct (z-40, portail) les
 * recouvrait sinon (contexte d'empilement de la barre d'outils).
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { liveSessionsApi } from '../../lib/api';
import { useActiveLiveSessionStore } from '../../stores/activeLiveSession';
import { SuiteDialog } from './SuiteDialog';
import { LIVE_ACTION_CLASS, LIVE_PANEL_CLASS, LIVE_PANEL_ACTIVE } from './liveStyles';
import { HelpHint } from '../../help/HelpHint';
import { PageHelpButton } from '../../help/PageHelpButton';
import { pageHint } from '../../help/pageHint';
import type { LiveSessionState, SpaceMember } from '@spok/shared';
import { SessionTimeline } from './SessionTimeline';
import { PresenterPanel } from './PresenterPanel';
import { AgendaPanel } from './AgendaPanel';
import { InviteesPanel } from './InviteesPanel';
import { ConfirmModal } from '../ConfirmModal';
import { LIVE_LABELS, agendaLabel } from './liveLabels';
import { regieUrl } from './participantView';
import type { LiveSessionHandle } from '../../hooks/useLiveSession';

type Panel = 'agenda' | 'timeline' | 'present' | 'presenters' | 'invitees' | null;

interface Props {
  state: LiveSessionState;
  live: LiveSessionHandle;
  members: SpaceMember[];
  onOpenItem: (id: string) => void;
}

const STATUS_LABEL = { PREPARED: 'Mode préparation', LIVE: '● Séance en direct', ENDED: 'Séance terminée' } as const;
/** Message du mode préparation selon le rôle (hints de live-session.help.ts). */
const PREPARED_HINT = { HOST: 'preparedHost', PRESENTER: 'preparedPresenter', PARTICIPANT: 'preparedParticipant' } as const;

export function LiveSessionBar({ state, live, members, onOpenItem }: Props) {
  const [panel, setPanel] = useState<Panel>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [suiteOpen, setSuiteOpen] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setActive = useActiveLiveSessionStore((s) => s.setActive);
  const status = state.session.status;
  const { previousSession, nextSession, reportItemId } = state.session;
  const isLive = status === 'LIVE';
  const isHost = state.myRole === 'HOST';
  const canOrganize = state.myRole !== 'PARTICIPANT';
  const canPresent = state.myRole !== 'PARTICIPANT' && isLive;
  const presenterIds = new Set(state.roles.filter((r) => r.role === 'PRESENTER').map((r) => r.userId));
  const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));
  const hint = (key: string) => pageHint('live-session', key);
  // Boutons à panneau (Préparation, Fil, Présenter, Présentateurs, Invités) : orange clair ; actions : orange vif
  const btn = (p: Panel) => `${LIVE_PANEL_CLASS}${panel === p ? ` ${LIVE_PANEL_ACTIVE}` : ''}`;

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); }
  };

  const createSuite = (name: string) => run(async () => {
    const suite = await liveSessionsApi.createSuite(state.session.id, name);
    setSuiteOpen(false);
    queryClient.invalidateQueries({ queryKey: ['spaces'] });
    queryClient.invalidateQueries({ queryKey: ['sidebar-spaces'] }); // barre latérale (Layout.tsx)
    queryClient.invalidateQueries({ queryKey: ['live-sessions-ongoing'] }); // bouton de l'en-tête
    queryClient.invalidateQueries({ queryKey: ['live-session', state.session.spaceId] });
    setActive(suite.session.spaceId);
    navigate(`/spaces/${suite.session.spaceId}`);
  });

  const togglePresenter = (userId: string, checked: boolean) => {
    const next = new Set(presenterIds);
    if (checked) next.add(userId); else next.delete(userId);
    run(() => live.setPresenters([...next]));
  };

  return (
    <div className="relative flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-2 text-sm" data-help-zone="live-session:bar">
      <PageHelpButton pageKey="live-session" />
      {/* Mode préparation (2026-12-04) : pastille bleue dans la ligne (pas de ligne à part) — la séance n'est pas démarrée */}
      {status === 'PREPARED' ? (
        <span data-tour="live-prepared" data-help-zone="live-session:prepared"
          className="inline-flex flex-wrap items-baseline gap-x-1.5 rounded-md border border-blue-300 bg-blue-50 px-2.5 py-1 text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
          <span data-tour="live-status" className="font-semibold">{STATUS_LABEL[status]}</span>
          <span className="text-xs">{hint(PREPARED_HINT[state.myRole])}</span>
        </span>
      ) : (
        <span data-tour="live-status" className={`font-medium ${isLive ? 'text-orange-600' : 'text-muted-foreground'}`}>
          {STATUS_LABEL[status]}
        </span>
      )}
      {isLive && (
        <span className="text-muted-foreground" title={state.presence.map((u) => u.name).join(', ')}>
          {state.presence.length} connecté{state.presence.length > 1 ? 's' : ''}
        </span>
      )}
      {previousSession && (
        <Link to={`/spaces/${previousSession.spaceId}`} className="text-xs text-muted-foreground hover:underline">Suite de {previousSession.spaceName}</Link>
      )}
      {nextSession && (
        <Link to={`/spaces/${nextSession.spaceId}`} className="text-xs text-muted-foreground hover:underline">Suite : {nextSession.spaceName}</Link>
      )}
      {error && <span className="text-xs text-red-600">{error}</span>}
      <div className="flex-1" />
      {/* Explications dans ce que chaque bouton ouvre (panneau, confirmation, fenêtre) — pas d'infobulle, sauf Démarrer */}
      <button className={btn('agenda')} data-tour="live-agenda" onClick={() => toggle('agenda')}>{agendaLabel(state.myRole, state.agenda.length)}</button>
      <button className={btn('timeline')} data-tour="live-timeline" onClick={() => toggle('timeline')}>{LIVE_LABELS.timeline}</button>
      {canPresent && <button className={btn('present')} data-tour="live-present" onClick={() => toggle('present')}>{LIVE_LABELS.search}</button>}
      {isHost && status !== 'ENDED' && <button className={btn('presenters')} data-tour="live-presenters" onClick={() => toggle('presenters')}>{LIVE_LABELS.presenters}</button>}
      {isHost && <button className={btn('invitees')} data-tour="live-invitees" onClick={() => toggle('invitees')}>{LIVE_LABELS.invitees}</button>}
      {/* Régie plein écran (2026-12-13) : animateur et présentateurs, séance non terminée */}
      {canOrganize && status !== 'ENDED' && (
        <button className={LIVE_PANEL_CLASS} data-tour="live-regie" onClick={() => navigate(regieUrl(state.session.spaceId))}>{LIVE_LABELS.openRegie}</button>
      )}
      {isHost && status === 'PREPARED' && (
        <HelpHint text={hint('start')} className="inline-flex">
          <button className={LIVE_ACTION_CLASS} data-tour="live-start" onClick={() => run(live.start)}>{LIVE_LABELS.start}</button>
        </HelpHint>
      )}
      {isHost && isLive && <button className={LIVE_ACTION_CLASS} data-tour="live-end" onClick={() => setConfirmEnd(true)}>{LIVE_LABELS.end}</button>}
      {/* Compte-rendu (séance terminée) : ouvrir pour tous ; créer (s'il manque) ou régénérer pour l'animateur */}
      {status === 'ENDED' && reportItemId && (
        <HelpHint text={hint('report')} className="inline-flex">
          <button className={LIVE_PANEL_CLASS} data-tour="live-report" onClick={() => onOpenItem(reportItemId)}>{LIVE_LABELS.report}</button>
        </HelpHint>
      )}
      {isHost && status === 'ENDED' && !reportItemId && (
        <HelpHint text={hint('reportnew')} className="inline-flex">
          <button className={LIVE_ACTION_CLASS} data-tour="live-report-create" onClick={() => run(async () => onOpenItem(await live.generateReport()))}>{LIVE_LABELS.reportNew}</button>
        </HelpHint>
      )}
      {isHost && status === 'ENDED' && reportItemId && (
        <button className={LIVE_PANEL_CLASS} data-tour="live-report-regenerate" onClick={() => setConfirmRegenerate(true)}>{LIVE_LABELS.regenerate}</button>
      )}
      {isHost && status === 'ENDED' && !nextSession && (
        <button className={LIVE_ACTION_CLASS} data-tour="live-suite" onClick={() => { setError(null); setSuiteOpen(true); }}>{LIVE_LABELS.suite}</button>
      )}
      {suiteOpen && <SuiteDialog error={error} onCreate={createSuite} onClose={() => setSuiteOpen(false)} />}
      {panel && (
        <div className="absolute right-4 top-full z-30 mt-1 w-[min(36rem,calc(100vw-2rem))] rounded-lg border border-border bg-background shadow-xl" data-help-zone="live-session:panel">
          {/* Explication du panneau ouvert (Préparation : affichée par AgendaPanel lui-même) */}
          {panel !== 'agenda' && <p className="px-3 pt-2 text-xs text-muted-foreground">{hint(panel)}</p>}
          {panel === 'agenda' && <AgendaPanel state={state} live={live} />}
          {panel === 'timeline' && (
            <SessionTimeline entries={state.entries} onOpenItem={(id) => { setPanel(null); onOpenItem(id); }} />
          )}
          {panel === 'present' && (
            <PresenterPanel state={state} onDisplay={async (spaceId, itemId) => { await live.displayItem(itemId, spaceId); }} />
          )}
          {panel === 'invitees' && (
            <InviteesPanel sessionId={state.session.id} parentSpaceId={state.session.parentSpaceId} ended={status === 'ENDED'} />
          )}
          {panel === 'presenters' && (
            <ul className="max-h-72 overflow-auto p-2">
              {members.filter((m) => m.userId !== state.session.hostId).map((m) => (
                <li key={m.userId}>
                  <label className="flex items-center gap-2 px-2 py-1 cursor-pointer">
                    <input type="checkbox" checked={presenterIds.has(m.userId)} onChange={(e) => togglePresenter(m.userId, e.target.checked)} />
                    {m.name || m.email}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {/* Confirmations en portail sur document.body : sinon piégées sous la fenêtre en direct (z-40, elle-même en portail)
          par le contexte d'empilement de la barre d'outils (bug 2026-12-04 : « Terminer la séance » derrière la fenêtre) */}
      {createPortal(<>
      <ConfirmModal
        isOpen={confirmEnd}
        onClose={() => setConfirmEnd(false)}
        onConfirm={() => { setConfirmEnd(false); run(live.end); }}
        title={LIVE_LABELS.end}
        message={hint('end') ?? ''}
        confirmLabel={LIVE_LABELS.end}
        confirmVariant="destructive"
      />
      <ConfirmModal
        isOpen={confirmRegenerate}
        onClose={() => setConfirmRegenerate(false)}
        onConfirm={() => { setConfirmRegenerate(false); run(async () => onOpenItem(await live.generateReport())); }}
        title={LIVE_LABELS.regenerate}
        message={hint('regenerate') ?? ''}
        confirmLabel={LIVE_LABELS.regenerate}
      />
      </>, document.body)}
    </div>
  );
}
