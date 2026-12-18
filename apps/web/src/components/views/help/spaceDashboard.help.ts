/* Aide utilisateur de la vue « Vue d'ensemble » d'un espace (spaceDashboard, DashboardView), écrite en éléments d'aide
   (help/elements.ts) : un texte par carte, repris par le « ? » (ViewHelpButton), le tour (useViewOnboarding) et le mode
   Aide. « À traiter » remplacé par le suivi des tâches le même jour. Nouvelle vue du 2026-12-18 : annoncée dans `changes`. Règles de calcul décrites ici = lib/spaceDashboard.ts
   (règle space-dashboard-overdue de businessRules.ts) — les garder alignées. */
import type { HelpEntry } from '../../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../../help/elements';
import { SPACE_TOOLBAR_STEPS } from '../../../help/commonTourSteps';
import { DASHBOARD_ACTIVITY_WEEKS, DASHBOARD_DORMANT_MONTHS, DASHBOARD_LIST_SIZE, DASHBOARD_SOON_DAYS, DASHBOARD_STALL_DAYS } from '../../../lib/spaceDashboard';

const DORMANT = DASHBOARD_DORMANT_MONTHS.join(', ');

const elements: HelpElements = {
  chiffres: {
    title: 'Chiffres clés',
    short: 'Combien d\'éléments, ouverts, terminés, en retard, à échéance proche.',
    text: `Le nombre d'éléments affichés, ceux encore ouverts, ceux terminés, ceux en retard et ceux dont l'échéance tombe dans les ${DASHBOARD_SOON_DAYS} prochains jours. Un élément est en retard s'il est ouvert et que son échéance est passée, ou si son statut est « En retard ». Les critères de la barre d'espace (types, statuts, tags, assignés, priorités, recherche) s'appliquent : les chiffres portent sur les éléments affichés.`,
    side: 'bottom',
    changes: [{ id: 'view-space-dashboard', kind: 'new', text: 'Nouvelle vue « Vue d\'ensemble », en premier favori de tous les modes : la synthèse d\'un espace sur une page — le suivi des tâches (à faire maintenant, en cours, à valider, bloquées, prêtes, charge par personne, « Mes tâches ») et le pilotage (avancement, rendez-vous), puis la supervision du contenu (composition, complétude, fraîcheur, tags, structure, discussions, questions, sous-espaces).', date: '2026-12-18' }],
  },
  'mes-taches': {
    title: 'Mes tâches',
    short: 'Restreindre tout le tableau de bord aux éléments qui vous sont assignés. Rien n\'est modifié.',
    text: 'Activez l\'interrupteur « Mes tâches » pour ne compter et n\'afficher que les éléments qui vous sont assignés, dans toutes les cartes. Désactivez-le pour revenir à tout l\'espace.',
    target: '[data-tour="spaceDashboard-mine"]',
    noZone: true,
    side: 'bottom',
  },
  maintenant: {
    title: 'À faire maintenant',
    short: 'Les tâches à traiter en premier, avec la raison de leur rang.',
    text: `Les tâches ouvertes dans l'ordre où les traiter : en retard, échéance aujourd'hui, priorité P1, échéance dans les ${DASHBOARD_SOON_DAYS} jours, priorité P2. La raison est indiquée à droite. Le nombre de ces tâches sans assigné est signalé dessous : personne ne s'en occupe. Cliquez une tâche pour ouvrir sa fiche.`,
    side: 'right',
  },
  'en-cours': {
    title: 'En cours',
    short: 'Les tâches en cours et depuis quand elles n\'ont pas bougé.',
    text: `Les tâches au statut « en cours », celles qui n'ont pas été modifiées depuis le plus longtemps en tête. Au-delà de ${DASHBOARD_STALL_DAYS} jours sans modification, une tâche est signalée « au point mort » : à relancer ou à remettre à plus tard.`,
    side: 'left',
  },
  'a-valider': {
    title: 'À valider',
    short: 'Les tâches faites qui attendent une validation.',
    text: 'Les tâches dont le statut est « à valider », les plus anciennes d\'abord. Ouvrez-les pour les valider (statut terminé) ou les renvoyer.',
    side: 'right',
  },
  bloquees: {
    title: 'Bloquées',
    short: 'Les tâches qu\'une autre tâche non terminée empêche de démarrer.',
    text: 'Une tâche est bloquée quand un autre élément, pas encore terminé, est relié à elle par la relation « bloque ». Le nom de ce qui bloque est indiqué. Dès qu\'il est terminé ou annulé, la tâche quitte cette liste.',
    side: 'left',
  },
  pretes: {
    title: 'Prêtes à démarrer',
    short: 'Ce qu\'on peut prendre ensuite : à faire, non bloqué.',
    text: `Les tâches à faire, pas encore commencées, non bloquées et absentes de « À faire maintenant », par priorité puis par échéance (${DASHBOARD_LIST_SIZE} au plus).`,
    side: 'right',
  },
  semaine: {
    title: 'Semaine à venir',
    short: 'Les échéances des 7 prochains jours, jour par jour.',
    text: `Les tâches ouvertes qui arrivent à échéance dans les ${DASHBOARD_SOON_DAYS} prochains jours, rangées par jour à partir d'aujourd'hui.`,
    side: 'left',
  },
  charge: {
    title: 'Charge par personne',
    short: 'Tâches en retard, en cours et à faire de chaque assigné.',
    text: 'Pour chaque personne, ses tâches ouvertes en barre : en retard, en cours, à faire (à valider compris), aux couleurs de ces statuts. Les chiffres à droite : en cours · à faire · en retard. « Non assigné » regroupe les tâches de personne.',
    side: 'top',
  },
  repartitions: {
    title: 'Répartitions',
    short: 'Les éléments par statut, par type, et les ouverts par assigné.',
    text: 'Trois répartitions en barres : tous les éléments par statut et par type (couleurs du statut et du type), et les éléments encore ouverts par assigné, pour voir qui porte la charge. Lecture seule.',
    side: 'top',
  },
  projets: {
    title: 'Avancement des projets',
    short: 'La part terminée de chaque projet, d\'après ses éléments enfants.',
    text: 'Chaque projet de l\'espace avec la part de ses éléments enfants (et de leurs enfants) terminés ; les éléments annulés ne comptent pas. Les projets les moins avancés sont en tête. Cliquez un projet pour ouvrir sa fiche.',
    side: 'top',
  },
  activite: {
    title: 'Activité récente',
    short: 'Les derniers éléments modifiés.',
    text: `Les ${DASHBOARD_LIST_SIZE} éléments modifiés le plus récemment, du plus récent au plus ancien. Cliquez un élément pour ouvrir sa fiche.`,
    side: 'top',
  },
  'rendez-vous': {
    title: 'Prochains rendez-vous',
    short: 'Les réunions et périodes à venir.',
    text: `Les réunions et périodes non terminées qui ne sont pas encore passées, de la plus proche à la plus lointaine (${DASHBOARD_LIST_SIZE} au plus). Cliquez pour ouvrir la fiche.`,
    side: 'top',
  },
  composition: {
    title: 'Composition',
    short: 'Combien d\'images, fichiers, liens, schémas et coordonnées porte l\'espace.',
    text: 'Le nombre de contenus de chaque sorte posés sur les éléments, et la part d\'éléments qui portent au moins un contenu. Lecture seule.',
    side: 'top',
  },
  completude: {
    title: 'Complétude',
    short: 'Les éléments à compléter : cliquez un compteur pour les voir.',
    text: 'Éléments sans description, sans tag, sans statut ; tâches encore ouvertes sans assigné ou sans échéance. Cliquez un compteur pour déplier la liste, puis un élément pour ouvrir sa fiche et le compléter.',
    side: 'top',
  },
  fraicheur: {
    title: 'Fraîcheur',
    short: 'Éléments dormants et activité des dernières semaines.',
    text: `À gauche, les éléments qui n'ont pas été modifiés depuis ${DORMANT} mois (cliquez pour les voir, les plus anciens d'abord). À droite, le nombre d'éléments créés et modifiés chaque semaine sur les ${DASHBOARD_ACTIVITY_WEEKS} dernières semaines : survolez une colonne pour ses chiffres.`,
    side: 'top',
  },
  auteurs: {
    title: 'Auteurs',
    short: 'Qui a créé les éléments de l\'espace.',
    text: 'Le nombre d\'éléments créés par chaque personne. Seul l\'auteur de la création est connu, pas celui des modifications.',
    side: 'top',
  },
  tags: {
    title: 'Tags',
    short: 'Les tags les plus posés, et ceux qui ne servent qu\'une fois.',
    text: 'Les tags les plus utilisés avec leur nombre d\'éléments, puis les tags posés sur un seul élément : souvent un doublon ou une faute de frappe à corriger dans les paramètres.',
    side: 'top',
  },
  structure: {
    title: 'Structure',
    short: 'Rangement des éléments : racine, sous un parent, profondeur.',
    text: 'Le nombre d\'éléments à la racine et rangés sous un parent, la profondeur maximale de l\'arborescence, et les éléments qui ont le plus d\'enfants.',
    side: 'top',
  },
  isoles: {
    title: 'Éléments isolés',
    short: 'Éléments sans parent, sans enfant ni relation.',
    text: 'Les éléments qui ne sont rattachés à rien : ni parent, ni enfant, ni relation. Ils n\'apparaissent dans aucune vue de liens ; rangez-les ou reliez-les. Cliquez le compteur pour les voir.',
    side: 'top',
  },
  discussions: {
    title: 'Discussions',
    short: 'Nombre de contributions et éléments les plus commentés.',
    text: `Le nombre total de contributions (commentaires) sur les éléments de l'espace, et les ${DASHBOARD_LIST_SIZE} éléments les plus commentés.`,
    side: 'top',
  },
  questions: {
    title: 'Questions',
    short: 'Questions ouvertes et décisions récentes.',
    text: 'Les questions encore ouvertes, puis celles qui ont reçu une réponse (Tranchée ou Arbitrée), les plus récentes d\'abord. Cliquez pour ouvrir la question.',
    side: 'top',
  },
  'sous-espaces': {
    title: 'Sous-espaces',
    short: 'Les sous-espaces et leur nombre d\'éléments.',
    text: 'Les sous-espaces directs de cet espace, du plus fourni au moins fourni. Cliquez pour y aller.',
    side: 'top',
  },
};

export const help: HelpEntry = {
  title: 'Vue d\'ensemble',
  summary: 'La synthèse de l\'espace sur une page : le pilotage (chiffres clés, tâches à faire maintenant, en cours, à valider, bloquées, prêtes, semaine, charge par personne, projets, rendez-vous, répartitions, activité) puis la supervision du contenu (composition, complétude, fraîcheur, auteurs, tags, structure, isolés, discussions, questions, sous-espaces).',
  short: 'Synthèse de l\'espace',
  empty: 'Aucun élément à résumer. Créez des éléments, ou videz les critères de la barre d\'espace pour tous les voir.',
  ...helpFromElements(elements),
  tour: [
    {
      popover: {
        title: 'Vue d\'ensemble',
        description: 'Pour savoir en un coup d\'œil où en est l\'espace : en haut le suivi des tâches (quoi faire maintenant, ce qui est en cours ou bloqué, qui porte quoi), en bas l\'état du contenu (ce qui manque, ce qui dort, ce qui est mal rangé).',
      },
    },
    ...elementTourSteps('spaceDashboard', elements),
    // Pas d'ITEM_MENU_STEP : la vue n'a pas de menu ⋮ (lecture seule, un clic ouvre la fiche)
    ...SPACE_TOOLBAR_STEPS,
  ],
};
