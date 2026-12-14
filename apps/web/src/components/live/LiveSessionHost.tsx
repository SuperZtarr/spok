/*
 * LiveSessionHost — hôte global de la séance active (monté une fois dans App.tsx, utilisateur connecté) : ouvre
 * l'UNIQUE flux SSE de l'onglet (useLiveSession(spaceId, { stream: true })), synchronise
 * useActiveLiveSessionStore.info et affiche LiveWindow sur toutes les pages tant que la séance est LIVE.
 * Vide la séance active si l'API répond null (séance supprimée) ou en erreur (accès retiré), ou sur « Quitter le direct ».
 * Rend aussi AddChildrenDialog (question « avec les sous-éléments ? ») et AgendaShareQueue (fenêtre Diffuser sur les
 * lignes venant d'être ajoutées, store shareQueue — 2026-12-13), quel que soit le statut de la séance ; la file n'est
 * montrée que pour la séance active. Régie /live/:spaceId/regie (2026-12-13) : l'hôte y reste monté (flux, fenêtres
 * d'ajout) mais n'affiche pas la fenêtre en direct ; la pastille des présentateurs y mène (onOpenRegie).
 * Ne jamais ouvrir un second flux ailleurs (SpacePage lit le cache partagé ['live-session', spaceId]).
 */
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useActiveLiveSessionStore } from '../../stores/activeLiveSession';
import { useLiveSession } from '../../hooks/useLiveSession';
import { LiveWindow } from './LiveWindow';
import { AddChildrenDialog } from './AddChildrenDialog';
import { AgendaShareQueue } from './AgendaShareQueue';
import { regieUrl } from './participantView';

export function LiveSessionHost() {
  const spaceId = useActiveLiveSessionStore((s) => s.spaceId);
  const setInfo = useActiveLiveSessionStore((s) => s.setInfo);
  const clear = useActiveLiveSessionStore((s) => s.clear);
  const shareQueue = useActiveLiveSessionStore((s) => s.shareQueue);
  const setShareQueue = useActiveLiveSessionStore((s) => s.setShareQueue);
  const live = useLiveSession(spaceId ?? undefined, { stream: true });
  const navigate = useNavigate();
  // Sur la régie, la séance est déjà en plein écran : ni fenêtre ni pastille (2026-12-13)
  const onRegie = /^\/live\/[^/]+\/regie$/.test(useLocation().pathname);
  const state = live.state;

  useEffect(() => {
    if (spaceId && (live.isError || state === null)) clear();
  }, [spaceId, live.isError, state, clear]);

  useEffect(() => {
    setInfo(state ? { sessionId: state.session.id, status: state.session.status, myRole: state.myRole, spaceName: state.spaceName } : null);
  }, [state?.session.id, state?.session.status, state?.myRole, state?.spaceName, setInfo]);

  return (
    <>
      <AddChildrenDialog />
      {shareQueue && state && state.session.id === shareQueue.sessionId && (
        <AgendaShareQueue sessionId={shareQueue.sessionId} agenda={state.agenda} rowIds={shareQueue.rowIds}
          onSave={(rowId, share) => live.setAgendaShare(rowId, share)} onDone={() => setShareQueue(null)} />
      )}
      {spaceId && state?.session.status === 'LIVE' && !onRegie && (
        <LiveWindow
          state={state}
          live={live}
          onOpenItem={(itemId) => navigate(`/spaces/${spaceId}?item=${itemId}`)}
          onGoToSession={() => navigate(`/spaces/${spaceId}`)}
          onLeave={clear}
          onOpenRegie={() => navigate(regieUrl(spaceId))}
        />
      )}
    </>
  );
}
