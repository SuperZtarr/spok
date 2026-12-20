/*
 * Types des séances de présentation en direct (étape 1 « Socle » + étape 2 « Préparation » : statut PREPARED,
 * préparation LiveAgendaItem ; current.children = sous-éléments déjà présentés, rangés sous leur parent ;
 * « suite » d'une séance terminée : previousSession / nextSession ; compte-rendu : reportItemId, événements
 * ended (porte le compte-rendu créé à la clôture) et report (compte-rendu créé ou régénéré après coup)).
 * LiveEvent = messages SSE de GET /live-sessions/:id/stream — le client les applique sur LiveSessionState.
 * Ne pas y mettre de données d'espaces sources : un participant ne reçoit que des copies de l'espace de séance.
 * Diffusion (refonte 2026-12-19, demande Thomas : une seule règle à comprendre) : session.diffusionMode (CONFIDENTIAL /
 * OPEN) décide de ce que fait « Projeter » ; chaque ligne retient ce qui est déjà diffusé (diffusedParts) et ce que
 * l'animateur garde (withheldParts). Un composant = DESCRIPTION_PART ou l'id d'un contenu de la source. partsToProject
 * = LA règle, partagée par l'API et la régie. LiveAgendaSource (donnée SOURCE) ne va qu'à l'animateur / à l'auteur.
 * depth : indentation de la préparation selon l'arbre des éléments.
 * visibleAgenda (2026-12-13) : préparation selon qui regarde, partagée par l'API et la vue participant du web.
 */
import type { Item } from './item.js';

export type LiveSessionStatus = 'PREPARED' | 'LIVE' | 'ENDED';
export type LiveSessionRoleType = 'HOST' | 'PRESENTER';
export type LiveSessionEntryKind = 'DISPLAY' | 'JOIN';
/** Mode de la régie : Confidentiel (rien n'est montré sans un clic) ou Ouvert (projeter montre tout sauf ce qu'on garde). */
export const LIVE_DIFFUSION_MODES = ['CONFIDENTIAL', 'OPEN'] as const;
export type LiveDiffusionMode = typeof LIVE_DIFFUSION_MODES[number];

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
  diffusionMode: LiveDiffusionMode;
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
  /** Images de l'élément SOURCE (images et aperçus de schéma), diffusées ou non, dans l'ordre — même visibilité que la
   *  vignette : vide pour les autres. */
  images: Array<{ id: string; url: string }>;
  /** Niveau dans l'arbre (2026-12-05) : nombre d'ancêtres de l'élément source eux-mêmes dans la préparation (0 = racine). */
  depth: number;
  /** Grappe (2026-12-19) : ligne de son plus haut ancêtre présent dans la préparation ; sa propre ligne s'il n'en a pas. */
  rootId: string;
  /** Composants déjà diffusés (présents dans la copie de la séance). Même visibilité que la vignette. */
  diffusedParts: string[];
  /** Composants gardés par l'animateur : « Projeter » en mode Ouvert ne les montre pas. Même visibilité que la vignette. */
  withheldParts: string[];
  /** Copie de la ligne dans l'espace de séance ; null = jamais projetée. À l'écran si c'est l'élément affiché. */
  copyItemId: string | null;
}

/** Élément source d'une ligne, pour régler sa diffusion (animateur ou auteur de la ligne). */
export interface LiveAgendaSource {
  description: string | null;
  contents: Array<{ id: string; kind: string; name: string | null; url: string | null; previewUrl: string | null; value: string | null }>;
}

/** Composant « description » d'un élément ; les autres composants sont les ids de ses contenus. */
export const DESCRIPTION_PART = 'description';

/** Composants d'un élément source, dans l'ordre d'affichage. */
export const sourceParts = (source: { description?: string | null; contents?: Array<{ id: string }> }): string[] =>
  [...(source.description ? [DESCRIPTION_PART] : []), ...(source.contents ?? []).map((c) => c.id)];

/** Ce que « Projeter » montre en plus du titre : ce qui est déjà diffusé et, en mode Ouvert, tout ce qui n'est pas gardé. */
export const partsToProject = (
  mode: LiveDiffusionMode, parts: readonly string[], row: { diffusedParts: readonly string[]; withheldParts: readonly string[] },
): string[] => parts.filter((p) => row.diffusedParts.includes(p) || (mode === 'OPEN' && !row.withheldParts.includes(p)));

/** Qui regarde la préparation (visibleAgenda) : userId null = participant qui n'a rien ajouté (vue participant,
 *  2026-12-13 : l'animateur voit dans un autre onglet ce que voit la salle). */
export interface LiveAgendaViewer { userId: string | null; isHost: boolean; hasRole: boolean }

/** Ligne sans rien de l'élément source que l'autre n'a pas forcément le droit de voir. */
const withoutSource = (a: LiveAgendaItem): LiveAgendaItem => ({ ...a, thumbnailUrl: null, images: [], diffusedParts: [], withheldParts: [] });

/** Préparation visible — UNE règle pour l'API (état, flux) et la vue participant du web : toutes les lignes pour
 *  l'animateur/les présentateurs ; pour les participants, celles déjà présentées et celles qu'ils ont ajoutées
 *  (demande Thomas 2026-11-04). Vignette (URL d'un fichier de l'espace source, que les autres n'ont pas forcément le
 *  droit de voir) : animateur = toutes ; présentateur = celles de SES lignes ; participant = aucune. */
export function visibleAgenda(agenda: LiveAgendaItem[], viewer: LiveAgendaViewer): LiveAgendaItem[] {
  if (viewer.isHost) return agenda;
  if (viewer.hasRole) return agenda.map((a) => (a.presenter?.id === viewer.userId ? a : withoutSource(a)));
  // rootId ramené à la ligne elle-même : son parent n'est peut-être pas encore présenté
  return agenda
    .filter((a) => a.presentedAt || (viewer.userId !== null && a.presenter?.id === viewer.userId))
    .map((a) => ({ ...withoutSource(a), rootId: a.id }));
}

/** Item affiché dans la fenêtre en direct : la copie + ses sous-éléments déjà présentés. */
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
  | { type: 'mode'; mode: LiveDiffusionMode }
  /** Question de la séance modifiée (votes, issue, options) : le client relit GET …/items/:itemId/question */
  | { type: 'question'; itemId: string };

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
/** Sans e-mail : les noms suffisent pour inviter (règle members-email-scope). */
export interface LiveInviteCandidate { userId: string; name: string }
