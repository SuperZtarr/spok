/*
 * Actions « Séance » sur un item (menu contextuel via itemMenuGroups, pied de ItemEditModal) :
 * « Ajouter à la préparation » (séance active préparée ou en direct) et « Présenter en séance » (en direct),
 * pour la séance active (useActiveLiveSessionStore). Ajouter : tout membre de la séance (2026-11-04) ; Présenter :
 * animateur et présentateurs seulement.
 * « Ajouter à la préparation » passe par requestAddToAgenda : si l'élément a des sous-éléments, la question
 * « avec les sous-éléments ? » (tous niveaux, 2026-12-04) est posée (pendingAdd → AddChildrenDialog), sinon ajout direct.
 * L'espace source est résolu côté API (l'accès de l'utilisateur y est vérifié). Le résultat est posé dans le
 * cache ['live-session', spaceId] (préparation) ; l'affichage arrive par le flux. Pas de système de toast dans
 * l'app : les erreurs sont signalées par window.alert. Les libellés nomment la séance visée (séance active).
 * Élément déjà dans la préparation (paramètre inAgenda, passé par la fiche de l'item) : action grisée « Déjà dans la
 * préparation de … » (2026-10-28).
 * Séance préparée (2026-12-04) : « Ajouter à la préparation de … (séance pas démarrée) », pour qu'on ne le prenne pas
 * pour une présentation.
 * Préférence « Tout verrouiller » (2026-12-06, lockAll.ts) appliquée à l'ajout.
 * Préférence « Choisir ce qui est diffusé » (2026-12-13, chooseShare.ts) : après l'ajout, la fenêtre Diffuser s'ouvre
 * sur la ligne créée et sur ses sous-éléments ajoutés avec elle (queueShareOfNewRows, rendue par LiveSessionHost).
 * Vocabulaire : « préparation » partout (anciennement « programme », renommé le 2026-10-11, décision Thomas) ;
 * seul l'identifiant technique `agenda` (routes, champs, types) est conservé.
 */
import { ListPlus, Presentation } from 'lucide-react';
import type { LiveSessionState } from '@spok/shared';
import type { ItemAction } from '../components/ui/ItemActionMenu';
import { useActiveLiveSessionStore, type ActiveLiveInfo } from '../stores/activeLiveSession';
import { liveSessionsApi } from './api';
import { queryClient } from './queryClient';
import { lockAllOnAdd } from '../components/live/lockAll';
import { queueShareOfNewRows } from '../components/live/chooseShare';

const report = (e: unknown) => window.alert(e instanceof Error ? e.message : 'Action impossible');

/** Ajoute à la préparation et pose la liste renvoyée dans le cache de la séance. */
export async function addToAgenda(info: ActiveLiveInfo, liveSpaceId: string | null, itemId: string, includeChildren: boolean) {
  const key = ['live-session', liveSpaceId];
  const before = queryClient.getQueryData<LiveSessionState>(key);
  const agenda = await liveSessionsApi.addToAgenda(info.sessionId, itemId, undefined, includeChildren, false, lockAllOnAdd());
  queryClient.setQueryData<LiveSessionState>(key, (prev) => (prev ? { ...prev, agenda } : prev));
  // Préparation connue avant l'ajout : seules les lignes créées passent par la fenêtre Diffuser
  if (before?.session.id === info.sessionId) queueShareOfNewRows(info.sessionId, before.agenda, agenda);
}

/** « Ajouter à la préparation » : question sur les sous-éléments s'il y en a, sinon ajout direct. */
export async function requestAddToAgenda(itemId: string, info: ActiveLiveInfo, liveSpaceId: string | null) {
  const { count } = await liveSessionsApi.sourceChildren(info.sessionId, itemId);
  if (count > 0) useActiveLiveSessionStore.getState().setPendingAdd({ itemId, count });
  else await addToAgenda(info, liveSpaceId, itemId, false);
}

/** inAgenda : l'élément est déjà dans la préparation (fiche de l'item, lu dans le cache de la séance) → action grisée. */
export function buildLiveItemActions(itemId: string, info: ActiveLiveInfo | null, liveSpaceId: string | null, inAgenda = false): ItemAction[] {
  if (!info || info.status === 'ENDED') return [];
  // Séance préparée : le préciser, pour ne pas confondre l'ajout avec une présentation (2026-12-04)
  const notStarted = info.status === 'PREPARED' ? ' (séance pas démarrée)' : '';
  const actions: ItemAction[] = [{
    id: 'live-add-agenda',
    label: inAgenda ? `Déjà dans la préparation de ${info.spaceName}` : `Ajouter à la préparation de ${info.spaceName}${notStarted}`,
    icon: ListPlus,
    disabled: inAgenda,
    onClick: () => { requestAddToAgenda(itemId, info, liveSpaceId).catch(report); },
  }];
  if (info.status === 'LIVE' && info.myRole !== 'PARTICIPANT') {
    actions.push({
      id: 'live-present',
      label: `Présenter dans ${info.spaceName}`,
      icon: Presentation,
      onClick: () => { liveSessionsApi.display(info.sessionId, { sourceItemId: itemId }).catch(report); },
    });
  }
  return actions;
}
