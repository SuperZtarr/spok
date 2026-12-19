/* Aide utilisateur d'une séance de présentation : bandeau de l'espace de séance (LiveSessionBar), ses panneaux
   (Préparation, Fil, Présenter, Présentateurs, Invités) et la fenêtre « Préparer la séance » (NewSessionDialog).
   Écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris par le « ? » du bandeau (PageHelpButton
   pageKey="live-session"), le tour et le mode Aide (data-help-zone="live-session:…") — registre help/pageHelp.ts.
   Texte court (`short`) des boutons : rappels lus par pageHint('live-session', …), affichés en tête des panneaux, dans la
   confirmation de « Terminer », en infobulle pour « Démarrer » seulement — vérifiés contre apps/api/src/routes/live-sessions.ts.
   Ces clés (agenda, timeline, present, presenters, invitees, start, end, report, reportnew, regenerate) ne doivent pas
   changer. Compte-rendu (2026-11-08) : report et reportnew en infobulle (ils n'ouvrent pas de panneau), regenerate
   dans sa confirmation — vérifiés contre apps/api/src/utils/liveReport.ts.
   « Créer la suite » s'explique dans sa fenêtre (live-window.help.ts, hints.suiteIntro).
   Décision Thomas 2026-10-28 : l'explication d'un bouton du bandeau est affichée DANS ce qu'il ouvre (panneau,
   confirmation, fenêtre), pas en infobulle au survol. Seul « Démarrer la séance », qui n'ouvre rien, a une infobulle.
   Mode admin (2026-11-20) : le résumé de la fiche dit que l'admin a les droits de l'animateur (businessRules
   live-session-admin-mode) ; fonction réservée à l'admin, pas d'annonce dans les nouveautés.
   Libellés (2026-12-04) : titres des boutons tirés de components/live/liveLabels.ts (jamais réécrits ici) ; « Présenter »
   est devenu « Rechercher » (clé present conservée). Mode préparation : élément prepared (pastille bleue du bandeau, zone
   live-session:prepared) et hints preparedHost / preparedPresenter / preparedParticipant. Pas d'annonce (libellés).
   « Ouvrir la régie » (2026-12-13) : élément regie (repère live-regie) ; l'annonce est dans la fiche de la régie. */
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';
import { LIVE_LABELS } from '../live/liveLabels';

const elements: HelpElements = {
  bar: {
    title: 'Bandeau de séance',
    short: 'Pilote la séance de cet espace.',
    text: 'Pilote la séance de cet espace : son état, la préparation, le fil, les rôles et les invités. Les boutons dépendent de votre rôle et de l\'état de la séance.',
    side: 'bottom',
  },
  panel: {
    title: 'Panneau de séance',
    short: 'Le contenu du bouton choisi.',
    text: 'Le contenu du bouton choisi dans le bandeau. Il se referme en recliquant sur ce bouton.',
    side: 'bottom',
  },
  prepared: {
    title: 'Mode préparation',
    short: 'La séance n\'est pas encore démarrée.',
    text: 'Tant que l\'animateur n\'a pas cliqué sur « Démarrer la séance », la séance est en préparation : on organise la liste des éléments, on choisit les présentateurs et les invités, mais rien n\'est présenté et les participants ne voient encore aucun élément.',
    target: '[data-tour="live-prepared"]',
    side: 'bottom',
  },
  status: {
    title: 'État',
    short: 'Mode préparation, en direct ou terminée.',
    text: 'Mode préparation (pas encore démarrée), en direct ou terminée ; en direct, le nombre de personnes connectées.',
    target: '[data-tour="live-status"]',
    noZone: true,
    side: 'bottom',
  },
  agenda: {
    title: LIVE_LABELS.agendaOrganize,
    short: 'Les éléments à présenter, dans l\'ordre. Glissez une ligne par sa poignée ⋮⋮ pour la déplacer. Chaque ligne est un lien vers l\'élément d\'origine : rien n\'est copié avant « Afficher ». L\'animateur déplace et retire toutes les lignes, un présentateur seulement les siennes ; les participants ne voient que les éléments déjà présentés.',
    text: `La liste ordonnée des éléments à présenter, à compléter et à ranger en glissant les lignes. Pour un participant, le bouton s'appelle « ${LIVE_LABELS.agendaParticipant} » : il n'en voit que ce qui a déjà été présenté et ce qu'il a ajouté ; l'animateur peut afficher ses lignes.`,
    target: '[data-tour="live-agenda"]',
    noZone: true,
    side: 'bottom',
    changes: [{
      id: 'live-agenda-drag',
      kind: 'evolution',
      text: 'La préparation d\'une séance se range en glissant les lignes par leur poignée ⋮⋮, à la place des flèches.',
      date: '2026-12-04',
    }],
  },
  timeline: {
    title: LIVE_LABELS.timeline,
    short: 'Le journal de la séance, dans l\'ordre : éléments présentés et arrivées. Cliquez sur un élément pour ouvrir sa fiche.',
    text: 'Le journal de la séance : ce qui a été présenté, quand, et qui a rejoint.',
    target: '[data-tour="live-timeline"]',
    noZone: true,
    side: 'bottom',
  },
  present: {
    title: LIVE_LABELS.search,
    short: 'Les éléments de l\'espace absents de la préparation s\'affichent d\'emblée ; tapez pour chercher dans n\'importe quel espace auquel vous avez accès. « Projeter » le met à l\'écran de tous selon le mode de la séance (titre seul en Confidentiel, tout en Ouvert) et l\'ajoute à la préparation ; il remplace le précédent.',
    text: 'Afficher à tous un élément qui n\'était pas prévu : d\'abord ceux de l\'espace absents de la préparation, puis la recherche. L\'élément est copié, verrouillé, dans l\'espace de séance : les participants voient la copie, jamais l\'espace d\'origine.',
    target: '[data-tour="live-present"]',
    noZone: true,
    side: 'bottom',
  },
  presenters: {
    title: LIVE_LABELS.presenters,
    short: 'Membres de l\'espace parent, y compris ceux qui n\'ont pas encore rejoint. Cochés : ils peuvent ajouter des éléments à la préparation et les présenter ; décochés, ils perdent ce rôle (leurs lignes restent). Démarrer, terminer et inviter restent réservés à l\'animateur.',
    text: 'L\'animateur choisit, parmi les membres de l\'espace parent, qui peut préparer et présenter.',
    target: '[data-tour="live-presenters"]',
    noZone: true,
    side: 'bottom',
  },
  invitees: {
    title: LIVE_LABELS.invitees,
    short: 'Des membres de la communauté sans accès à l\'espace parent. Invités, ils sont notifiés et voient la séance (éléments présentés, fil, commentaires), jamais l\'espace parent. Les retirer leur enlève l\'accès.',
    text: 'Ouvrir la séance à des membres de la communauté qui n\'ont pas accès à l\'espace parent : ils voient la séance et rien d\'autre.',
    target: '[data-tour="live-invitees"]',
    noZone: true,
    side: 'bottom',
  },
  regie: {
    title: LIVE_LABELS.openRegie,
    short: 'Animateur et présentateurs : piloter la séance en plein écran — préparation en grandes cartes, « Suivant », ce que voit la salle, vue participant à caster sur une TV.',
    text: 'Ouvre la régie, en plein écran : projeter les éléments de la préparation, passer au suivant, choisir ce qui est diffusé, voir ce que voit la salle.',
    target: '[data-tour="live-regie"]',
    noZone: true,
    side: 'bottom',
  },
  start: {
    title: LIVE_LABELS.start,
    short: 'Démarrer la séance : elle passe en direct pour tous. La fenêtre en direct s\'ouvre, la séance apparaît dans le bouton « en direct » de l\'en-tête des personnes conviées, et les présentations deviennent possibles. Pas de retour au mode préparation.',
    text: 'Passe la séance en direct : les présentations deviennent possibles.',
    target: '[data-tour="live-start"]',
    noZone: true,
    side: 'bottom',
  },
  end: {
    title: LIVE_LABELS.end,
    short: 'Plus aucun élément ne pourra être présenté et la fenêtre en direct se fermera chez tous. Un compte-rendu est créé dans l\'espace de séance. L\'espace de séance, le fil et la préparation restent consultables. C\'est irréversible.',
    text: 'Termine la séance pour tous et crée son compte-rendu ; l\'espace de séance reste consultable. C\'est irréversible.',
    target: '[data-tour="live-end"]',
    noZone: true,
    side: 'bottom',
  },
  report: {
    title: LIVE_LABELS.report,
    short: 'Ouvre le compte-rendu de la séance : une note de l\'espace de séance créée à la fin. Elle donne qui était là, ce qui a été présenté et quand, les commentaires et relations ajoutés pendant la séance, l’issue et les votes de chaque question, ce qui n\'a pas été présenté et ce qui a été créé. L\'animateur y écrit les décisions, sous le titre « Décisions ».',
    text: 'Une note créée à la fin de la séance : présents, éléments présentés dans l\'ordre, commentaires et relations ajoutés, éléments non présentés. Les décisions s\'y écrivent après coup, sous le titre « Décisions ».',
    target: '[data-tour="live-report"]',
    noZone: true,
    side: 'bottom',
    changes: [{
      id: 'live-session-compte-rendu',
      kind: 'new',
      text: 'À la fin d\'une séance, SPOK crée son compte-rendu : une note avec les présents, le déroulé, les commentaires et ce qui n\'a pas été présenté. L\'animateur y ajoute les décisions.',
      date: '2026-11-08',
    }],
  },
  reportnew: {
    title: LIVE_LABELS.reportNew,
    short: 'Crée le compte-rendu de cette séance terminée, dans l\'espace de séance, à partir du fil, de la préparation et des commentaires. Utile pour une séance terminée avant l\'arrivée de cette fonction ou si la note a été supprimée.',
    text: 'Crée le compte-rendu d\'une séance terminée qui n\'en a pas.',
    target: '[data-tour="live-report-create"]',
    noZone: true,
    side: 'bottom',
  },
  regenerate: {
    title: LIVE_LABELS.regenerate,
    short: 'Le compte-rendu est recalculé à partir du fil, de la préparation et des commentaires. Tout ce qui précède le titre « Décisions » est remplacé, y compris vos retouches ; la section « Décisions » et ce qui la suit sont conservés.',
    text: 'Recalcule le compte-rendu en gardant la section « Décisions ».',
    target: '[data-tour="live-report-regenerate"]',
    noZone: true,
    side: 'bottom',
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Séance',
  summary: 'Une séance présente en direct, à un groupe, des éléments venant de plusieurs espaces, et garde la trace de ce qui a été montré. Elle vit dans son propre espace, sous l\'espace qui l\'a lancée. Rôles : l\'animateur (qui a créé la séance) dirige tout ; les présentateurs préparent et présentent ; les participants regardent, commentent, réorganisent ce qui a été présenté et ajoutent des éléments à la préparation. En mode admin, un administrateur a sur toutes les séances les droits de l\'animateur, sans le devenir.',
  ...derived,
  hints: {
    ...derived.hints,
    // Mode préparation (séance préparée) : message du bandeau selon le rôle (LiveSessionBar)
    // Texte court : affiché dans la pastille « Mode préparation », sur la ligne du bandeau
    preparedHost: `séance pas démarrée, les participants ne voient encore rien avant « ${LIVE_LABELS.start} ».`,
    preparedPresenter: 'séance pas démarrée : organisez vos éléments, l\'animateur la démarrera.',
    preparedParticipant: 'séance pas encore démarrée.',
    // Phrase d'explication de la création
    newSessionIntro: 'Tous les éléments de l\'espace, dans l\'ordre de l\'arbre, à ajouter à la préparation. La flèche déplie les sous-éléments, à tous les niveaux ; cocher ou décocher un élément fait de même pour tous ses sous-éléments, puis ajustez ligne par ligne. Un sous-élément décoché n\'est pas perdu : « Rechercher » permet de le projeter en séance. Vous pourrez compléter la préparation ensuite.',
  },
  tour: elementTourSteps('live-session', elements),
};
