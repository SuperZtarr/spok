/*
 * participantView — vue participant d'une séance (demande Thomas 2026-12-13 : animer avec son compte et, dans un autre
 * onglet casté sur la TV, montrer ce que voit un simple participant).
 * - asParticipantView(state) : l'état de la séance ramené à un participant qui n'a rien ajouté — myRole 'PARTICIPANT'
 *   et préparation filtrée par visibleAgenda (@spok/shared, la même règle que l'API). Aperçu d'affichage seulement :
 *   les droits réels restent ceux du compte (l'API n'est pas concernée).
 * - participantViewUrl(spaceId) : adresse de l'onglet (route /live/:spaceId/participant, LiveParticipantPage) ;
 *   regieUrl(spaceId) : adresse de la régie (/live/:spaceId/regie, LiveRegiePage).
 * Ne pas recalculer ailleurs ce qu'un participant voit : passer par asParticipantView.
 */
import { visibleAgenda, type LiveSessionState } from '@spok/shared';

export const asParticipantView = (state: LiveSessionState): LiveSessionState => ({
  ...state,
  myRole: 'PARTICIPANT',
  agenda: visibleAgenda(state.agenda, { userId: null, isHost: false, hasRole: false }),
});

export const participantViewUrl = (spaceId: string) => `/live/${spaceId}/participant`;

/** Adresse de la régie de l'animateur et des présentateurs (LiveRegiePage, 2026-12-13). */
export const regieUrl = (spaceId: string) => `/live/${spaceId}/regie`;
