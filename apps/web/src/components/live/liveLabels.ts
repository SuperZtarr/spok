/*
 * liveLabels — SEULE source des libellés des boutons et onglets d'une séance (bandeau LiveSessionBar, fenêtre en
 * direct LiveWindow, titres des fiches d'aide live-session / live-window). Décision Thomas 2026-12-04 : chaque libellé
 * dit l'action qu'il permet réellement, selon le rôle (la préparation : l'animateur et les présentateurs l'organisent,
 * un participant voit ce qui a été présenté et la complète).
 * Ne jamais réécrire ces libellés en dur ailleurs : importer LIVE_LABELS ou agendaLabel.
 */
import type { LiveSessionState } from '@spok/shared';

export const LIVE_LABELS = {
  agendaOrganize: 'Organiser la préparation',
  // Participant : voit ce qui a été présenté et ses propres ajouts, et peut ajouter (2026-11-04)
  agendaParticipant: 'Voir et compléter la préparation',
  timeline: 'Voir l\'historique',
  search: 'Rechercher',
  presenters: 'Choisir les présentateurs',
  invitees: 'Gérer les invités',
  start: 'Démarrer la séance',
  end: 'Terminer la séance',
  report: 'Ouvrir le compte-rendu',
  reportNew: 'Créer le compte-rendu',
  regenerate: 'Régénérer le compte-rendu',
  suite: 'Préparer la suite',
  current: 'En cours',
  // Vue participant dans un autre onglet, à caster sur une TV (2026-12-13)
  participantView: 'Vue participant',
  openParticipantView: 'Ouvrir la vue participant dans un nouvel onglet (à caster sur un écran)',
  // Préparation de la vue participant : consultation seule
  agendaPreview: 'Préparation',
  // Régie (2026-12-13) : page de pilotage de l'animateur et des présentateurs
  openRegie: 'Ouvrir la régie',
  next: 'Suivant',
  onScreen: 'À l\'écran',
  // Régie : rendu d'une carte avant projection, et ce qu'elle ne diffuse pas (2026-12-13)
  preview: 'Aperçu',
} as const;

/** Libellé du bouton de la préparation : l'animateur et les présentateurs l'organisent, un participant la consulte et la complète. */
export function agendaLabel(myRole: LiveSessionState['myRole'], count: number): string {
  return `${myRole === 'PARTICIPANT' ? LIVE_LABELS.agendaParticipant : LIVE_LABELS.agendaOrganize} (${count})`;
}
