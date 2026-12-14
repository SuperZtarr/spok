/*
 * useLiveSession(spaceId, { stream }) : état d'une séance live à partir de son espace (+ abonnement SSE si stream).
 * queryKey ['live-session', spaceId] ; state null = pas une séance (200 null) ; 403 = pas d'accès (isError, pas de retry).
 * UN SEUL flux par onglet : seul LiveSessionHost passe stream: true ; SpacePage et les autres lisent le cache partagé.
 * Les événements sont appliqués sur le cache (applyLiveEvent) ; à chaque reconnexion l'état complet est refetch.
 * Un display plus ancien que le courant (entry.createdAt) est ignoré — convergence si deux présentateurs.
 * Invalide ['items', spaceId] à chaque display/reveal : les copies apparaissent dans les vues de l'espace.
 * Compte-rendu : session.reportItemId (posé par les événements ended/report) ; generateReport() le crée ou le régénère ;
 * end() et ces événements invalident ['items', spaceId] pour que la Note apparaisse.
 * start()/end() refetch aussitôt ; les mutations de préparation (dont l'ajout groupé addToAgendaBulk) posent la
 * liste renvoyée dans le cache. addToAgendaBulk(items, sourceSpaceId?) : éléments d'un autre espace que le parent (2026-12-04).
 * Préparation : complet pour l'animateur/les présentateurs, lignes déjà présentées pour les participants (filtré par l'API).
 * Question (2026-11-08) : l'événement « question » relit la question concernée (invalidateQuestion) et les items.
 * Démarrage / fin (start, end, événements started / ended) : invalide aussi ['sidebar-spaces'] — couleur de l'espace
 * de séance dans la barre latérale (2026-12-05).
 * setAgendaShare (2026-12-05) : diffusion d'une ligne (description, contenus copiés à l'affichage, note du présentateur).
 * addToAgenda / addToAgendaBulk : presenterNote = ajout comme note du présentateur (jamais affichée). addToAgenda
 * renvoie la préparation (la fenêtre d'ajout ouvre « Diffuser » sur la ligne créée). Ligne verrouillée dès l'ajout (ni
 * description ni contenu diffusés) si la préférence « Tout verrouiller » est cochée (lockAll.ts, 2026-12-06).
 * Visiteur anonyme : aucune requête (séances réservées aux membres, route authentifiée) — state reste undefined.
 */
import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { LiveAgendaItem, LiveEvent, LiveSessionState } from '@spok/shared';
import { liveSessionsApi } from '../lib/api';
import { openLiveStream } from '../lib/liveStream';
import { invalidateQuestion } from './useQuestion';
import { lockAllOnAdd } from '../components/live/lockAll';
import { useAuthStore } from '../stores/auth';

export function applyLiveEvent(state: LiveSessionState, event: LiveEvent): LiveSessionState {
  switch (event.type) {
    case 'display': {
      const entries = [...state.entries.filter((e) => e.id !== event.entry.id), event.entry]
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      if (state.current && state.current.entry.createdAt > event.entry.createdAt) return { ...state, entries };
      return {
        ...state,
        session: { ...state.session, currentEntryId: event.entry.id },
        entries,
        current: { entry: event.entry, ...event.displayed },
      };
    }
    case 'reveal': {
      if (!state.current || state.current.item.id !== event.parentItemId) return state;
      if (state.current.children.some((c) => c.id === event.child.id)) return state;
      return { ...state, current: { ...state.current, children: [...state.current.children, event.child] } };
    }
    case 'join': return { ...state, entries: [...state.entries, event.entry] };
    case 'presence': return { ...state, presence: event.presence };
    case 'roles': return { ...state, roles: event.roles };
    case 'agenda': return { ...state, agenda: event.agenda };
    case 'started': return { ...state, session: { ...state.session, status: 'LIVE', liveAt: event.liveAt } };
    case 'ended': return {
      ...state,
      session: { ...state.session, status: 'ENDED', endedAt: event.endedAt, reportItemId: event.reportItemId ?? state.session.reportItemId },
    };
    case 'report': return { ...state, session: { ...state.session, reportItemId: event.reportItemId } };
    // Question (votes, issue) : l'état de la séance ne change pas, la question est relue (onEvent)
    case 'question': return state;
  }
}

export function useLiveSession(spaceId: string | undefined, options: { stream?: boolean } = {}) {
  const queryClient = useQueryClient();
  const key = ['live-session', spaceId];
  const isLoggedIn = useAuthStore((s) => !!s.user);
  const { data: state, isError, refetch } = useQuery({
    queryKey: key,
    queryFn: () => liveSessionsApi.getBySpace(spaceId!),
    enabled: !!spaceId && isLoggedIn,
    retry: false,
    staleTime: Infinity,
  });
  const sessionId = state?.session.id;

  useEffect(() => {
    if (!sessionId || !options.stream) return;
    let first = true;
    return openLiveStream(sessionId, {
      onOpen: () => { if (!first) refetch(); first = false; },
      onEvent: (event) => {
        queryClient.setQueryData<LiveSessionState>(['live-session', spaceId], (prev) => (prev ? applyLiveEvent(prev, event) : prev));
        // Changement de rôles : la préparation visible dépend du rôle (complète / déjà présentée) → état rechargé
        if (event.type === 'roles') refetch();
        // Démarrage / fin : le bouton « séances en cours » de l'en-tête et la couleur de l'espace dans la barre latérale
        if (event.type === 'started' || event.type === 'ended') {
          queryClient.invalidateQueries({ queryKey: ['live-sessions-ongoing'] });
          queryClient.invalidateQueries({ queryKey: ['sidebar-spaces'] });
        }
        // Compte-rendu créé (fin) ou régénéré : la Note apparaît / change dans les vues de l'espace
        if (event.type === 'ended' || event.type === 'report') queryClient.invalidateQueries({ queryKey: ['items', spaceId] });
        // Question de la séance : décompte et issue relus en direct (le statut change dans les vues)
        if (event.type === 'question') {
          invalidateQuestion(queryClient, event.itemId);
          queryClient.invalidateQueries({ queryKey: ['items', spaceId] });
        }
        if (event.type === 'display' || event.type === 'reveal') {
          queryClient.invalidateQueries({ queryKey: ['items', spaceId] });
          queryClient.invalidateQueries({ queryKey: ['live-pending', sessionId] });
        }
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, options.stream]);

  const setAgenda = (agenda: LiveAgendaItem[]) =>
    queryClient.setQueryData<LiveSessionState>(key, (prev) => (prev ? { ...prev, agenda } : prev));

  return {
    state,
    isError,
    isLiveSpace: !!state && !isError,
    displayItem: async (sourceItemId: string, sourceSpaceId?: string) => {
      await liveSessionsApi.display(sessionId!, { sourceItemId, sourceSpaceId });
    },
    displayAgenda: async (agendaItemId: string) => { await liveSessionsApi.display(sessionId!, { agendaItemId }); },
    reveal: async (sourceItemId: string) => { await liveSessionsApi.reveal(sessionId!, sourceItemId); },
    start: async () => {
      await liveSessionsApi.start(sessionId!); await refetch();
      queryClient.invalidateQueries({ queryKey: ['live-sessions-ongoing'] });
      queryClient.invalidateQueries({ queryKey: ['sidebar-spaces'] }); // couleur de l'espace de séance
    },
    end: async () => {
      await liveSessionsApi.end(sessionId!); await refetch();
      queryClient.invalidateQueries({ queryKey: ['live-sessions-ongoing'] });
      queryClient.invalidateQueries({ queryKey: ['sidebar-spaces'] }); // couleur de l'espace de séance
      queryClient.invalidateQueries({ queryKey: ['items', spaceId] }); // compte-rendu créé à la clôture
    },
    /** Crée ou régénère le compte-rendu (animateur, séance terminée) ; renvoie l'id de la Note. */
    generateReport: async () => {
      const { reportItemId } = await liveSessionsApi.report(sessionId!);
      queryClient.setQueryData<LiveSessionState>(key, (prev) => (prev ? { ...prev, session: { ...prev.session, reportItemId } } : prev));
      queryClient.invalidateQueries({ queryKey: ['items', spaceId] });
      queryClient.invalidateQueries({ queryKey: ['item', spaceId, reportItemId] });
      return reportItemId;
    },
    setPresenters: async (userIds: string[]) => { await liveSessionsApi.setPresenters(sessionId!, userIds); },
    /** Renvoie la préparation à jour (l'appelant y retrouve la ligne créée : version d'un item, 2026-12-05). */
    addToAgenda: async (sourceItemId: string, sourceSpaceId?: string, presenterNote = false) => {
      const agenda = await liveSessionsApi.addToAgenda(sessionId!, sourceItemId, sourceSpaceId, false, presenterNote, lockAllOnAdd());
      setAgenda(agenda);
      return agenda;
    },
    /** Renvoie la préparation à jour (l'appelant y retrouve les lignes créées : fenêtre Diffuser, 2026-12-13). */
    addToAgendaBulk: async (items: Array<{ sourceItemId: string; includeChildren?: boolean }>, sourceSpaceId?: string, presenterNote = false) => {
      const agenda = await liveSessionsApi.addToAgendaBulk(sessionId!, items, sourceSpaceId, presenterNote, lockAllOnAdd());
      setAgenda(agenda);
      return agenda;
    },
    removeFromAgenda: async (agendaId: string) => { setAgenda(await liveSessionsApi.removeFromAgenda(sessionId!, agendaId)); },
    reorderAgenda: async (ids: string[]) => { setAgenda(await liveSessionsApi.reorderAgenda(sessionId!, ids)); },
    /** Diffusion d'une ligne (2026-12-05) : ce que la copie reprendra à l'affichage. */
    setAgendaShare: async (agendaId: string, share: { shareDescription: boolean; hiddenContentIds: string[]; presenterNote?: boolean; noteSharedContentIds?: string[] }) => {
      setAgenda(await liveSessionsApi.setAgendaShare(sessionId!, agendaId, share));
    },
  };
}

export type LiveSessionHandle = ReturnType<typeof useLiveSession>;
