/*
 * Types des séances de présentation en direct (étape 1 « Socle » + étape 2 « Préparation » : statut PREPARED,
 * préparation LiveAgendaItem, révélation progressive des sous-items — current.children = sous-items révélés ;
 * « suite » d'une séance terminée : previousSession / nextSession ; compte-rendu : reportItemId, événements
 * ended (porte le compte-rendu créé à la clôture) et report (compte-rendu créé ou régénéré après coup)).
 * LiveEvent = messages SSE de GET /live-sessions/:id/stream — le client les applique sur LiveSessionState.
 * Ne pas y mettre de données d'espaces sources : un participant ne reçoit que des copies de l'espace de séance.
 * Diffusion (2026-12-05) : chaque ligne de préparation dit ce que sa copie reprendra (shareDescription,
 * hiddenContentIds) ; LiveAgendaSource et LivePrivateNotes (données SOURCE) ne vont qu'à l'animateur / au présentateur.
 * depth : indentation de la préparation selon l'arbre des éléments. sharedContentKinds : résumé de ce que diffuse une
 * ligne (plusieurs versions d'un même item, chacune avec son réglage — 2026-12-05).
 * presenterNote (2026-12-05) : ligne « Note du présentateur » — jamais affichée ; LivePrivateNotes.notes = notes qui
 * précèdent la ligne affichée (animateur et auteur de la note seulement).
 * visibleAgenda (2026-12-13) : préparation selon qui regarde, partagée par l'API et la vue participant du web.
 */
import type { Item } from './item.js';

export type LiveSessionStatus = 'PREPARED' | 'LIVE' | 'ENDED';
export type LiveSessionRoleType = 'HOST' | 'PRESENTER';
export type LiveSessionEntryKind = 'DISPLAY' | 'JOIN';

export interface LiveUser { id: string; name: string; avatarUrl?: string | null }

export interface LiveSessionEntry {
  id: string;
  kind: LiveSessionEntryKind;
  createdAt: string;
  user: LiveUser;
  itemId: string | null;
  itemTitle: string | null;
}

export interface LiveSession {
  id: string;
  spaceId: string;
  parentSpaceId: string;
  hostId: string;
  status: LiveSessionStatus;
  controllerId: string | null;
  currentEntryId: string | null;
  startedAt: string;
  liveAt: string | null;
  endedAt: string | null;
  /** Séance précédente (cette séance en est la suite) et séance suivante, si elles existent. */
  previousSession: LiveSessionLink | null;
  nextSession: LiveSessionLink | null;
  /** Compte-rendu (Note de l'espace de séance générée à la clôture) ; null tant qu'il n'existe pas ou s'il a été supprimé. */
  reportItemId: string | null;
}

export interface LiveSessionLink { id: string; spaceId: string; spaceName: string }

/** Ligne de la préparation : lien vers un item source (pas de copie avant l'affichage). */
export interface LiveAgendaItem {
  id: string;
  presenter: LiveUser;
  sourceItemId: string;
  sourceSpaceId: string;
  sourceSpaceName: string | null;
  title: string;
  position: number;
  presentedAt: string | null;
  /** Vignette de l'élément SOURCE (image, aperçu de schéma) : animateur/présentateurs seulement, null pour les participants. */
  thumbnailUrl: string | null;
  /** Images de l'élément SOURCE (images et aperçus de schéma), diffusées ou non, dans l'ordre (2026-12-15 : cartes de la
   *  régie, l'image non diffusée estompée) — même visibilité que la vignette : vide pour les autres. */
  images: Array<{ id: string; url: string }>;
  /** Niveau dans l'arbre (2026-12-05) : nombre d'ancêtres de l'élément source eux-mêmes dans la préparation (0 = racine). */
  depth: number;
  /** Diffusion (2026-12-05) : false = description non copiée à l'affichage (réservée au présentateur). */
  shareDescription: boolean;
  /** Contenus de l'élément source NON copiés à l'affichage (ids de contenus source). */
  hiddenContentIds: string[];
  /** Note du présentateur (2026-12-05) : item d'introduction jamais affiché ni copié, réservé à l'animateur et à l'auteur. */
  presenterNote: boolean;
  /** Note du présentateur : contenus de l'item source montrés avec l'élément suivant (copiés dans sa copie). Aucun par défaut. */
  noteSharedContentIds: string[];
  /** Versions d'un item (2026-12-05) : sortes (IMAGE, FILE…) des contenus diffusés de l'élément source (pour une note :
   *  ceux montrés avec l'élément suivant), dans l'ordre —
   *  résumé « description · 1 image » de la ligne. Même visibilité que la vignette (vide sinon). */
  sharedContentKinds: string[];
}

/** Note du présentateur montrée dans l'encadré réservé : celles qui précèdent la ligne affichée. */
export interface LivePresenterNote { agendaId: string; title: string; description: string | null; contents: LiveAgendaSource['contents'] }

/** Élément source d'une ligne, pour régler sa diffusion (animateur ou auteur de la ligne). */
export interface LiveAgendaSource {
  description: string | null;
  contents: Array<{ id: string; kind: string; name: string | null; url: string | null; previewUrl: string | null; value: string | null }>;
}

/**
 * Marqueur de hiddenContentIds (2026-12-06, « Tout verrouiller ») : TOUS les contenus de la source sont réservés,
 * y compris ceux ajoutés après coup. Une ligne verrouillée = shareDescription:false + hiddenContentIds [ALL_CONTENTS_HIDDEN].
 * Toujours tester avec isContentHidden, jamais avec includes(id) seul.
 */
export const ALL_CONTENTS_HIDDEN = '*';
export const isContentHidden = (hiddenContentIds: readonly string[], contentId: string) =>
  hiddenContentIds.includes(ALL_CONTENTS_HIDDEN) || hiddenContentIds.includes(contentId);

/** Qui regarde la préparation (visibleAgenda) : userId null = participant qui n'a rien ajouté (vue participant,
 *  2026-12-13 : l'animateur voit dans un autre onglet ce que voit la salle). */
export interface LiveAgendaViewer { userId: string | null; isHost: boolean; hasRole: boolean }

/** Préparation visible — UNE règle pour l'API (état, flux) et la vue participant du web : toutes les lignes pour
 *  l'animateur/les présentateurs ; pour les participants, celles déjà présentées et celles qu'ils ont ajoutées
 *  (demande Thomas 2026-11-04). Vignette (URL d'un fichier de l'espace source, que les autres n'ont pas forcément le
 *  droit de voir) : animateur = toutes ; présentateur = celles de SES lignes ; participant = aucune. */
export function visibleAgenda(agenda: LiveAgendaItem[], viewer: LiveAgendaViewer): LiveAgendaItem[] {
  if (viewer.isHost) return agenda;
  if (viewer.hasRole) return agenda.map((a) => (a.presenter?.id === viewer.userId ? a : { ...a, thumbnailUrl: null, images: [], sharedContentKinds: [] }));
  return agenda
    .filter((a) => a.presentedAt || (viewer.userId !== null && a.presenter?.id === viewer.userId))
    .map((a) => ({ ...a, thumbnailUrl: null, images: [], sharedContentKinds: [] }));
}

/** Ce qui est réservé de l'élément affiché (animateur / présentateurs) : description et contenus de la source non
 *  diffusés (2026-12-06 : chacun publiable en direct), et notes du présentateur qui le précèdent. */
export interface LivePrivateNotes { description: string | null; contents: LiveAgendaSource['contents']; notes: LivePresenterNote[] }

/** Item affiché dans la fenêtre en direct : la copie + ses sous-items déjà révélés. */
export interface LiveDisplayedItem { item: Item; children: Item[] }

export interface LiveSessionState {
  session: LiveSession;
  spaceName: string;
  roles: Array<{ userId: string; role: LiveSessionRoleType; user: LiveUser }>;
  myRole: LiveSessionRoleType | 'PARTICIPANT';
  entries: LiveSessionEntry[];          // chronologique ascendant
  agenda: LiveAgendaItem[];             // ordonné par position
  current: (LiveDisplayedItem & { entry: LiveSessionEntry }) | null;
  presence: LiveUser[];
}

export type LiveEvent =
  | { type: 'display'; entry: LiveSessionEntry; displayed: LiveDisplayedItem }
  | { type: 'join'; entry: LiveSessionEntry }
  | { type: 'presence'; presence: LiveUser[] }
  | { type: 'roles'; roles: LiveSessionState['roles'] }
  | { type: 'ended'; endedAt: string; reportItemId?: string | null }
  | { type: 'report'; reportItemId: string }
  | { type: 'started'; liveAt: string }
  | { type: 'agenda'; agenda: LiveAgendaItem[] }
  | { type: 'reveal'; parentItemId: string; child: Item }
  /** Question de la séance modifiée (votes, issue, options) : le client relit GET …/items/:itemId/question */
  | { type: 'question'; itemId: string };

/** Sous-item de l'élément courant pas encore révélé (vu seulement par l'animateur/les présentateurs). */
export interface LivePendingChild { sourceItemId: string; title: string }

/** Séance en cours (préparée ou en direct) à laquelle l'utilisateur est convié — bouton de l'en-tête. */
export interface LiveSessionOngoing {
  id: string;
  spaceId: string;
  spaceName: string;
  parentSpaceName: string;
  status: LiveSessionStatus;
  isMember: boolean;
  myRole: LiveSessionRoleType | 'PARTICIPANT';
}

/** Résumé d'une séance pour la liste de l'espace parent. */
export interface LiveSessionSummary {
  id: string;
  spaceId: string;
  spaceName: string;
  status: LiveSessionStatus;
  startedAt: string;
  isMember: boolean;
}

/** Invité d'une séance (membre de la communauté sans accès à l'espace parent). */
export interface LiveInvitee { userId: string; user: LiveUser; invitedAt: string }

/** Membre de la communauté pouvant être invité (aucun accès à l'espace parent). */
export interface LiveInviteCandidate { userId: string; name: string; email: string }
