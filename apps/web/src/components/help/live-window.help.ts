/* Aide utilisateur de la fenêtre « en direct » d'une séance (LiveWindow), écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris par le
   « ? » (PageHelpButton), le tour et le mode Aide — registre help/pageHelp.ts.
   hints : infobulles du panneau Préparation (AgendaPanel), texte de la fenêtre d'ajout groupé (AddAgendaItemsDialog)
   et aide du champ « Date de la séance » (SessionDateField : Préparer la séance, Créer la suite).
   2026-12-04 : préparation affichée à côté de la fenêtre (élément preparation, zone live-window:preparation) ; libellés
   tirés de components/live/liveLabels.ts. Pas d'annonce : mise en page et libellés.
   Ajout groupé depuis un autre espace (menus Communauté / Espace, 2026-12-04) : hint addAgendaIntro, annonce
   live-agenda-other-space sur l'élément preparation. Liste à cocher sur tous les niveaux (2026-12-04) : annonce
   live-agenda-all-levels, même élément.
   Diffusion (refonte 2026-12-19) : l'élément diffusion, ses annonces et les hints de l'œil, des versions, des notes du
   présentateur et de « Tout verrouiller » sont retirés avec ces réglages ; tout est dans la fiche de la régie
   (pages/help/live-regie.help.ts, élément mode).
   Vue participant dans un nouvel onglet, à caster sur une TV (2026-12-13, LiveParticipantPage) : élément participant
   et son annonce : déplacés dans la fiche de la régie (pages/help/live-regie.help.ts) le même jour. Régie (2026-12-13) :
   pour l'animateur et les présentateurs, la fenêtre devient une pastille (élément pastille, zone live-window:pastille).
   Images diffusées sur toute la largeur (2026-12-15, ItemContentsRead fill) : élément contenu, sans annonce (présentation). */
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';
import { LIVE_LABELS } from '../live/liveLabels';

const elements: HelpElements = {
  barre: {
    title: 'Barre de la fenêtre',
    short: 'Déplacez la fenêtre et pilotez son affichage.',
    text: 'Glissez-la pour déplacer la fenêtre ; le coin bas-droit la redimensionne. Ses boutons : aller à la séance (ouvre son espace), réduire, plein écran, quitter le direct.',
    target: '[data-tour="live-header"]',
    side: 'bottom',
  },
  onglets: {
    title: 'Onglets',
    short: `${LIVE_LABELS.current} et la préparation.`,
    text: `« ${LIVE_LABELS.current} » : ce qui est affiché. Le bouton « ${LIVE_LABELS.agendaParticipant} » affiche ou masque la liste à côté de la fenêtre ; sur un petit écran, c'est un onglet. L'animateur et les présentateurs n'ont pas cette fenêtre : ils pilotent depuis la régie (« ${LIVE_LABELS.openRegie} »).`,
    target: '[data-tour="live-tabs"]',
    side: 'bottom',
  },

  preparation: {
    title: 'La préparation, à côté',
    short: 'La liste à présenter, toujours sous les yeux.',
    text: 'La préparation s\'affiche à côté de la fenêtre et la suit quand vous la déplacez (en plein écran : colonne à droite). L\'animateur et les présentateurs y affichent les éléments, et peuvent cocher d\'un coup des éléments de l\'espace de la séance ou de tout autre espace qu\'ils peuvent lire (choix de la communauté puis de l\'espace). « Ajouter des éléments » cherche dans l\'espace, la communauté ou tous vos espaces, et reste ouvert à tous les participants. Masquez-la avec × ou le bouton de la préparation.',
    target: '[data-tour="live-agenda-toggle"]',
    side: 'bottom',
    changes: [{
      id: 'live-agenda-other-space',
      kind: 'evolution',
      text: 'Préparation d\'une séance : « Ajouter des éléments » permet de cocher d\'un coup des éléments d\'un autre espace, choisi par sa communauté puis son nom.',
      date: '2026-12-04',
    }, {
      id: 'live-agenda-all-levels',
      kind: 'evolution',
      text: 'Préparation d\'une séance : la liste à cocher montre tous les niveaux de sous-éléments (flèche pour déplier) ; cocher un élément coche tous ses sous-éléments.',
      date: '2026-12-04',
    }],
  },
  pastille: {
    title: 'Pastille En direct',
    short: 'Animateur et présentateurs : la séance en cours, et la régie.',
    text: `Pour l'animateur et les présentateurs, la séance en direct tient dans une pastille en bas à droite, sur toutes les pages : l'élément à l'écran et « ${LIVE_LABELS.openRegie} », qui ouvre la régie en plein écran (préparation en cartes, « ${LIVE_LABELS.next} », ce que voit la salle, vue participant). × quitte le direct sur cet onglet. Les participants gardent la fenêtre décrite ici.`,
    side: 'left',
  },
  contenu: {
    title: 'L\'élément présenté',
    short: 'Cliquez pour ouvrir sa fiche.',
    text: 'Son titre, qui le présente, sa description, ses contenus et ses sous-éléments déjà présentés : seulement ce que l\'animateur a choisi de diffuser, ce qui s\'ajoute en direct compris. Les images diffusées prennent toute la largeur de la fenêtre, entières ; un clic en ouvre une en grand. Fichiers, liens, schémas et coordonnées s\'affichent comme dans la fiche. Cliquez sur le texte pour ouvrir la fiche de l\'élément ; un contenu s\'ouvre directement.',
    target: '[data-tour="live-content"]',
    side: 'top',
  },
  question: {
    title: 'Question en direct',
    short: 'Votez ; l’animateur note l’issue.',
    text: 'Quand l’élément présenté est une question, chacun vote ici et le décompte se met à jour en direct. L’animateur note l’issue en un clic : une option, Reportée ou Sans conclusion. Une question Reportée revient dans la préparation de la suite.',
    side: 'top',
    changes: [{ id: 'live-question', kind: 'new', text: 'Une question présentée en séance se vote en direct, et l’animateur note son issue en un clic.', date: '2026-11-08' }],
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Séance en direct',
  summary: 'La fenêtre de la séance en cours : l\'élément présenté, avec la préparation à côté, à laquelle chacun peut ajouter ; pour l\'animateur et les présentateurs, la recherche pour afficher ce qui n\'était pas prévu.',
  ...derived,
  // Panneau Préparation (AgendaPanel, bandeau et fenêtre en direct) et fenêtre d'ajout groupé (AddAgendaItemsDialog)
  hints: {
    ...derived.hints,
    suiteIntro: 'Nouvelle séance préparée, liée à celle-ci (« Suite de … ») : elle reprend les présentateurs et les invités toujours autorisés, les éléments non présentés de la préparation, et recopie les éléments déjà présentés. Le fil et les commentaires ne sont pas repris.',
    sessionDate:'Date prévue de la séance : elle donne son nom (« Séance AAAA-MM-JJ », suivi de (2) si ce nom existe déjà). Vous pourrez renommer l\'espace de séance ensuite.',
    addAgendaItems: 'Ajouter des éléments : cherchez dans cet espace, la communauté ou tous vos espaces. Ils s\'ajoutent à la fin de la préparation, avec vous comme présentateur. Rien n\'est copié avant l\'affichage ; vous retirez vos lignes avec ×.',
    addAgendaSearch: 'Cherchez un élément, en choisissant où chercher. « Ajouter » le place aussitôt à la fin de la préparation (sans ses sous-éléments) et vous en êtes le présentateur. Rien n\'est copié avant son affichage en séance.',
    addAgendaIntro: 'Ou cochez parmi les éléments d\'un espace, à tous les niveaux (la flèche déplie les sous-éléments ; cocher un élément coche tous ses sous-éléments) : choisissez la communauté puis l\'espace (par défaut, l\'espace de la séance ; tout espace que vous pouvez lire). Ceux qui ne sont pas encore dans la préparation sont cochés ; ceux qui y sont déjà sont grisés : un élément n\'y figure qu\'une fois.',
  },
  tour: [
    {
      popover: {
        title: 'Séance en direct',
        description: 'Ce qui est présenté en ce moment, sur toutes les pages tant que la séance est en direct.',
      },
    },
    ...elementTourSteps('live-window', elements),
  ],
};
