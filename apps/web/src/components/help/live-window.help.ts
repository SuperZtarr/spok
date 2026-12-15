/* Aide utilisateur de la fenêtre « en direct » d'une séance (LiveWindow), écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris par le
   « ? » (PageHelpButton), le tour et le mode Aide — registre help/pageHelp.ts.
   hints : infobulles du panneau Préparation (AgendaPanel), texte de la fenêtre d'ajout groupé (AddAgendaItemsDialog)
   et aide du champ « Date de la séance » (SessionDateField : Préparer la séance, Créer la suite).
   2026-12-04 : préparation affichée à côté de la fenêtre (élément preparation, zone live-window:preparation) ; libellés
   tirés de components/live/liveLabels.ts. Pas d'annonce : mise en page et libellés.
   Ajout groupé depuis un autre espace (menus Communauté / Espace, 2026-12-04) : hint addAgendaIntro, annonce
   live-agenda-other-space sur l'élément preparation. Liste à cocher sur tous les niveaux (2026-12-04) : annonce
   live-agenda-all-levels, même élément. Diffuser (2026-12-05) : élément diffusion (œil d'une ligne, encadré
   « Réservé au présentateur » — zone live-window:diffusion), hint agendaShare (AgendaShareDialog), annonce
   live-agenda-share ; indentation de la préparation dite dans le même texte. Note du présentateur (2026-12-05) : hint
   addAgendaPresenterNote (AddAgendaItemsDialog, AgendaShareDialog), dite dans l'élément diffusion et l'annonce.
   Versions d'un item (2026-12-05) : hint addAgendaVersions (case « Choisir ce qui est diffusé »), addAgendaSearch
   (« Ajouter une version »), élément diffusion et annonce live-agenda-share. Contenus d'une note montrés avec
   l'élément suivant (2026-12-05) : hint noteSharedContents (AgendaShareDialog), élément diffusion, annonce.
   « Tout verrouiller » à l'ajout et diffusion pièce par pièce en direct (2026-12-06) : hints lockAll (LockAllToggle),
   publishPiece et publishAll (PrivateNotes), élément diffusion, annonce sans date live-lock-all.
   Zones confidentielles en rouge clair (2026-12-05) : couleur lue dans CONFIDENTIAL_STYLE (élément diffusion), sans annonce.
   « Choisir ce qui est diffusé » étendu à tous les ajouts (2026-12-13 : arbre à cocher, menu et fiche d'un élément ;
   réglage mémorisé, chooseShare.ts) : hint addAgendaVersions, élément diffusion, annonce sans date live-choose-share-all.
   Vue participant dans un nouvel onglet, à caster sur une TV (2026-12-13, LiveParticipantPage) : élément participant
   et son annonce : déplacés dans la fiche de la régie (pages/help/live-regie.help.ts) le même jour. Régie (2026-12-13) :
   pour l'animateur et les présentateurs, la fenêtre devient une pastille (élément pastille, zone live-window:pastille).
   Images diffusées sur toute la largeur (2026-12-15, ItemContentsRead fill) : élément contenu, sans annonce (présentation). */
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';
import { LIVE_LABELS } from '../live/liveLabels';
import { CONFIDENTIAL_STYLE } from '../live/liveStyles';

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
    short: `${LIVE_LABELS.current}, ${LIVE_LABELS.search} et la préparation.`,
    text: `« ${LIVE_LABELS.current} » : ce qui est affiché. « ${LIVE_LABELS.search} » (animateur et présentateurs) : les éléments de l'espace absents de la préparation, ou n'importe quel élément cherché, à afficher à tous. Le bouton de la préparation (« ${LIVE_LABELS.agendaOrganize} », ou « ${LIVE_LABELS.agendaParticipant} » pour un participant) affiche ou masque la liste à côté de la fenêtre ; sur un petit écran, c'est un onglet.`,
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
  diffusion: {
    title: 'Diffuser ou réserver',
    short: 'Réservez la description, choisissez les contenus partagés.',
    text: `L'œil d'une ligne de la préparation (son auteur ou l'animateur) règle ce qui sera diffusé quand elle sera affichée : la description et chaque contenu (images, fichiers, liens…). Ce qui est décoché n'est pas copié dans l'espace de la séance : aucun participant ne peut le lire, ni dans la fenêtre, ni dans la fiche. Œil barré = diffusion partielle. Ce qui est confidentiel (réservé au présentateur) est en ${CONFIDENTIAL_STYLE.colorName}. Ce qui est réservé de l'élément affiché reste sous vos yeux, dans un encadré « Réservé au présentateur » : la description et chaque contenu ont leur bouton « Diffuser », qui les publie aussitôt à tous, et « Tout diffuser » publie le reste. Par défaut, tout est diffusé — sauf si « Tout verrouiller » est coché dans la fenêtre d'ajout (réglage mémorisé) : les éléments ajoutés n'en diffusent alors rien tant que vous ne publiez pas en direct ; un élément affiché depuis « Rechercher » diffuse tout, comme les sous-éléments révélés. Une « note du présentateur » (cadenas, ligne en ${CONFIDENTIAL_STYLE.colorName}, réglée à l'ajout ou dans l'œil) n'est jamais affichée :`
      + ' son contenu vous apparaît dans cet encadré quand vous affichez l\'élément qui la suit ; dans son œil, vous pouvez cocher des contenus de la note (une image) montrés aux participants avec cet élément, le texte restant pour vous. Avec « Choisir ce qui est diffusé » (coché par défaut, réglage mémorisé), la fenêtre « Diffuser » s\'ouvre après chaque ajout — recherche, éléments cochés, menu ou fiche d\'un élément, sous-éléments compris — sur chaque ligne ajoutée, l\'une après l\'autre (« Passer » garde le réglage, « Tout passer » arrête). Un même élément peut avoir plusieurs versions (« Ajouter une version »), chacune avec sa diffusion, résumée sous son titre (« Diffuse : … »). Les lignes sont en retrait sous leur élément parent.',
    target: '[data-tour="live-agenda-share"]',
    side: 'left',
    changes: [{
      id: 'live-agenda-share',
      kind: 'new',
      text: 'Séances : l\'œil d\'une ligne de la préparation permet de réserver la description et de choisir les contenus diffusés ; un item peut être ajouté comme note du présentateur, jamais diffusée, ou en plusieurs versions (une image chacune, par exemple) ; la préparation est indentée selon les niveaux.',
      date: '2026-12-05',
    }, {
      id: 'live-lock-all',
      kind: 'evolution',
      text: 'Séances : « Tout verrouiller » ajoute les éléments à la préparation sans rien en diffuser ; en direct, vous publiez au fil de la présentation leur description et chacune de leurs images ou contenus.',
      date: '2026-12-06',
    }, {
      id: 'live-choose-share-all',
      kind: 'evolution',
      text: 'Séances : « Choisir ce qui est diffusé » vaut maintenant pour tous les ajouts à la préparation — éléments cochés, menu ou fiche d\'un élément, sous-éléments compris : la fenêtre « Diffuser » s\'ouvre sur chaque ligne ajoutée, l\'une après l\'autre.',
      date: '2026-12-14',
    }, {
      id: 'live-note-shared-contents',
      kind: 'evolution',
      text: 'Séances : une note du présentateur peut montrer certaines de ses images avec l\'élément qui la suit, son texte restant réservé au présentateur.',
      date: '2026-12-05',
    }],
  },
  contenu: {
    title: 'L\'élément présenté',
    short: 'Cliquez pour ouvrir sa fiche.',
    text: 'Son titre, qui le présente, sa description, ses contenus et ses sous-éléments révélés. Les images diffusées prennent toute la largeur de la fenêtre, entières ; un clic en ouvre une en grand. Fichiers, liens, schémas et coordonnées s\'affichent comme dans la fiche. Cliquez sur le texte pour ouvrir la fiche de l\'élément ; un contenu s\'ouvre directement.',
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
    addAgendaSearch: 'Cherchez un élément, en choisissant où chercher. « Ajouter » le place aussitôt à la fin de la préparation (sans ses sous-éléments) et vous en êtes le présentateur ; « Ajouter une version » ajoute de nouveau un élément déjà présent, juste après lui. Rien n\'est copié avant son affichage en séance.',
    addAgendaVersions: 'Après chaque ajout — ici, par le menu ou la fiche d\'un élément —, choisissez ce que chaque ligne ajoutée diffusera (description, chaque image ou contenu), l\'une après l\'autre. Réglage mémorisé. Pour présenter un même élément en plusieurs fois — une image, puis une autre, puis la description — ajoutez-le plusieurs fois avec « Ajouter une version » et cochez à chaque fois ce que la version montre.',
    addAgendaPresenterNote: 'Pour un item d\'introduction qui vous guide : il reste à sa place dans la préparation mais n\'est jamais affiché ni copié. Quand vous affichez l\'élément qui le suit, son contenu apparaît pour vous dans l\'encadré « Réservé au présentateur » ; « Voir » l\'ouvre à tout moment. Seuls l\'animateur et vous le voyez.',
    publishPiece: 'Publier maintenant : ajouté à l\'élément affiché, tous les participants le voient aussitôt.',
    publishAll: 'Publier tout ce qui reste réservé de l\'élément affiché (description et contenus) ; une confirmation est demandée.',
    lockAll:'Cochée, chaque élément ajouté à la préparation arrive verrouillé : ni sa description ni ses images ou autres contenus ne sont diffusés. En direct, l\'encadré « Réservé au présentateur » vous les montre, chacun avec « Diffuser » pour le publier quand vous le décidez. L\'œil d\'une ligne règle encore sa diffusion à l\'avance. Réglage mémorisé.',
    noteSharedContents:'Cochez les contenus (une image, par exemple) que les participants verront avec l\'élément qui suit la note, quand vous l\'afficherez. Le texte de la note reste pour vous seul. Aucun par défaut.',
    agendaShare:'Décochez ce que les participants ne doivent pas voir : ce qui est décoché ne sera pas copié dans l\'espace de la séance à l\'affichage (ni dans la fenêtre, ni dans la fiche). La description réservée reste visible pour vous dans un encadré « Réservé au présentateur ». Le réglage vaut pour le prochain affichage de la ligne.',
    addAgendaIntro: 'Ou cochez parmi les éléments d\'un espace, à tous les niveaux (la flèche déplie les sous-éléments ; cocher un élément coche tous ses sous-éléments) : choisissez la communauté puis l\'espace (par défaut, l\'espace de la séance ; tout espace que vous pouvez lire). Ceux qui ne sont pas encore dans la préparation sont cochés ; ceux qui y sont déjà sont décochés (les recocher les ajoute une seconde fois).',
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
