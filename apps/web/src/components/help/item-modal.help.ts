/* Aide utilisateur de la fiche d'un élément (ItemEditModal), écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris par le « ? »
   (HelpButton), le tour (usePageTourPulse) et le mode Aide : `elements` est exporté, shellZones.ts en dérive les zones item-* correspondantes (posées
   en data-devzone, d'où noZone ici). Registre help/pageHelp.ts.
   hints.copySheet / copySheetDone : infobulle HelpHint du bouton « Copier la fiche » (pied de la modale et mode Lire).
   hints.copyThumbnail / copyThumbnailDone / copyThumbnailDownloaded / copyThumbnailError : bouton « Copier la vignette » (mêmes endroits).
   Lot 5 contenus multiples : copySheet et annonce copy-sheet-all-contents (élément actions) — tous les contenus copiés.
   hints.readMode / readModeUnsaved / editMode / composeMode / composeModeUnsaved : sélecteur Lire / Modifier / Composer (ItemModeSwitch, data-tour item-mode-switch) ;
   hints.print : Imprimer du mode Lire.
   hints.save / saveAndClose : rappellent que les zones en orange (champs modifiés, lib/itemFormChanges.ts) seront enregistrées
   (2026-12-04, sans annonce) ;
   hints.unsavedLeave / unsavedSaveAndLeave : boutons de la confirmation de fermeture (useUnsavedGuard) ; annonce unsaved-save-and-leave sans date.
   Lot 4 (panneau compact) : texte de l'élément dates, hints.datesSummary, annonce item-panel-compact (élément dates, sans date) ; fields lus en rappel au survol des libellés.
   Lot 3 (deux colonnes) : textes champs et historique, hints.actionCopyId / copyIdDone, annonce item-two-columns (élément champs, sans date).
   hints.moreFields / lessFields + annonce item-header-common (élément titre, sans date) : en-tête commun, lot 2 de la réorganisation.
   Élément lien + hints.copyLink / copyLinkDone : identifiant et « Copier le lien » du pied (règle item-share-link) ; annonce item-share-link sans date.
   Élément actions + hints.action* : pied commun et menu « Actions » (itemSheetActions.ts) ; annonce item-actions-menu sans date.
   Élément references + fields.externalRefs : champ Références externes (ExternalRefsField) ; annonce item-external-refs sans date.
   Élément brouillon + hints.draftExplain / draftChangedSince / draftResume / draftDiscard : bandeau ItemDraftBanner (lib/itemDraft.ts) ; annonce item-draft-local sans date.
   Élément historique + hints.historyToggle / historyEmpty : section Historique (ItemHistorySection) ; annonce item-history-members sans date.
   hints.contributionVote / contributionVotePending : vote gardé par chaque contribution (ContributionVoteBadge) ; annonce contribution-vote-kept sans date.
   Aide par section (2026-11-12) : chaque élément est aussi lu par le « ? » de sa section (help/ElementHelp, posé dans
   ItemEditModal) ; hints.sectionHelp = phrase du « ? » compact de l'en-tête. La composition d'un article (panneau, gestes)
   est sur sa page depuis le 2026-11-26 : son aide est dans pages/help/article.help.ts ; ici seulement composeMode /
   openArticleUnsaved (bouton « Composer » de la fiche). Vocabulaire unique (2026-11-26) : annonce item-modes-common-sheet sans date.
   Annonce item-section-help sans date : la session MEP la date. Annonce `item-types-simplified` (lot 4 contenus multiples) sans date : la session MEP la date. La clé `contentTypes` de l'élément est lue par ItemEditModal : ne pas la renommer.
   Élément statut : bouton « Passer à … » du menu ⋮ (pas de fiche propre au menu) ; annonce item-menu-next-status sans date (2026-11-20).
   Élément modes : copie de séance verrouillée, modifiable en mode admin (2026-12-15, sans annonce : réservé à l'admin). */
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';
import { collapsedModesLabel } from '../../lib/modeTexts';

export const elements = {
  chemin: {
    title: 'Fil d\'Ariane',
    short: 'Communauté, espace et parents de l\'élément.',
    text: 'Communauté → Espace → Parents. Le nom de l\'espace ferme la fiche et ouvre l\'espace de l\'élément, utile quand vous l\'avez trouvé par une recherche ou depuis une page globale (Aujourd\'hui, Mes tâches…). Un parent ouvre la fiche de ce parent.',
    changes: [{ id: 'item-open-space', kind: 'new', text: 'La fiche affiche l\'espace de l\'élément en haut : cliquez dessus pour ouvrir cet espace, même si vous avez trouvé l\'élément par une recherche.', date: '2026-11-19' }],
    target: '[data-tour="item-breadcrumb"]',
    noZone: true,
    side: 'bottom',
  },
  titre: {
    title: 'Titre',
    short: 'Cliquez pour modifier le titre.',
    text: 'Cliquez pour modifier le titre. L\'icône à gauche indique le type de l\'élément.',
    changes: [{ id: 'item-header-common', kind: 'evolution', text: 'En-tête de la fiche réorganisé, le même dans tous les modes : le chemin, puis le titre sur toute la largeur, puis les modes, « Plus de champs » et un seul « ? » pour l\'aide et le tutoriel.', date: '2026-11-13' }],
    target: '[data-tour="item-title"]',
    noZone: true,
    side: 'bottom',
  },
  modes: {
    title: 'Modes de la fiche',
    short: 'Lire, Modifier ou Composer.',
    text: 'Les trois affichages d\'un élément, avec les mêmes mots partout (fiche, page d\'un article, canevas d\'un process, menu ⋮). Lire présente l\'élément comme un document : description mise en forme, contenus (images, schémas) en grand, prête à copier ou imprimer ; pour un article, Lire montre ses blocs ; pour un process, son canevas en consultation (sans grille). Modifier revient à la fiche complète, avec tous ses champs. Composer ouvre, dans la fiche en plein écran, l\'atelier d\'un article (placer ses blocs à la souris) ou d\'un process (poser et relier des éléments) : la vue et sa barre restent derrière ; il est grisé tant que l\'élément n\'est pas enregistré dans ce type ou qu\'une modification attend. Sans droit de modifier, seul Lire est proposé. Une copie de séance (bandeau orange en haut) est verrouillée : tags et commentaires seulement — sauf en mode admin, où elle se modifie comme tout élément.',
    target: '[data-tour="item-mode-switch"]',
    noZone: true,
    side: 'bottom',
    changes: [
      { id: 'item-section-help', kind: 'evolution', text: 'Chaque section de la fiche a son propre « ? », qui explique cette seule section. Le « ? » en haut à droite garde le tutoriel et le mode Aide.', date: '2026-11-11' },
      { id: 'item-modes-common-sheet', kind: 'evolution', text: 'Un seul vocabulaire partout : Lire, Modifier, Composer — dans la fiche, sur la page d\'un article, sur le canevas d\'un process et dans les menus. « Afficher », « Ouvrir » et « Fiche » disparaissent.', date: '2026-11-27' },
    ],
  },
  // Présent dans tous les modes ; fiche réduite, les étapes Type → Relations n'apparaissent qu'une fois dépliée (Tags : toujours)
  champs: {
    title: 'Plus de champs',
    short: 'Déplie ou replie la fiche.',
    text: 'Dépliez la fiche (« Plus de champs ») pour ouvrir à droite le panneau Pilotage : type, statut, priorité, dates, assignation, parent, références externes, dépendances, enfants et historique. « Moins de champs » le referme. La colonne de gauche ne change pas : tags, contenus, description et contributions restent au même endroit. Les zones qui contiennent une information sont colorées, les zones vides restent neutres. La fiche s\'ouvre réduite en mode ' + collapsedModesLabel() + ', complète dans les autres modes.',
    target: '[data-tour="item-more-fields"]',
    noZone: true,
    side: 'bottom',
    changes: [{ id: 'item-two-columns', kind: 'evolution', text: 'Fiche complète en deux colonnes : la colonne de gauche est la même qu\'en fiche réduite (tags, description, contenus, contributions), « Plus de champs » ajoute à droite le panneau Pilotage. L\'identifiant se copie depuis le menu Actions.', date: '2026-11-13' }],
  },
  type: {
    title: 'Type',
    short: 'La nature de l\'élément.',
    text: 'La nature de l\'élément : Élément (par défaut : texte, image, fichier, lien…), Tâche, Projet, Réunion, Période, Article ou Question. Elle détermine les statuts proposés et le rangement dans les vues. Ce que l\'élément porte (images, fichiers, liens, schémas) se joint dans la zone « Contenus » ; son classement (ex. « bug », « config ») passe par les tags.',
    changes: [{ id: 'item-types-simplified', kind: 'evolution', text: 'Types simplifiés : Note, Image, Lien, Document et Diagramme deviennent des « Éléments » (leurs médias sont des contenus) ; une anomalie est une Tâche taguée « bug », une configuration un Élément tagué « config ».', date: '2026-11-11' }],
    target: '[data-tour="item-type-selector"]',
    noZone: true,
    side: 'bottom',
  },
  contentTypes: {
    title: 'Type de contenu',
    short: 'Type de l\'élément : Élément (par défaut : un texte, une photo, un fichier ou un lien), Article (assemblage d\'éléments) ou Question, enregistré avec « Enregistrer ». Quel que soit le type, fichiers, images, liens et schémas se joignent dans la zone « Contenus » sous la description (enregistrés tout de suite). Tâches, projets, dates et statuts : « Plus de champs ».',
    text: 'Fiche réduite : choisissez Élément, Article ou Question. Fichiers, images, liens et schémas se joignent dans la zone « Contenus », quel que soit le type.',
    target: '[data-tour="item-content-types"]',
    noZone: true,
    side: 'bottom',
  },
  description: {
    title: 'Description',
    short: 'Le texte de l\'élément.',
    text: 'Éditeur riche : texte formaté, liens, images, @mentions de membres et #références d\'items. Titres de niveau 1, 2 et 3 (boutons de la barre ou « / » puis « Titre 1 », « Titre 2 », « Titre 3 »), affichés en bleu ; « Éclater en sous-éléments » découpe la description selon ces titres.',
    changes: [{
      id: 'editor-heading-1-blue',
      kind: 'evolution',
      text: 'L\'éditeur propose maintenant le titre de niveau 1, en plus des niveaux 2 et 3. Les titres s\'affichent en bleu, pour les distinguer d\'un texte en gras.',
      date: '2026-12-02',
    }],
    target: '[data-tour="item-description"]',
    noZone: true,
    side: 'right',
  },
  reactions: {
    title: 'Réactions',
    short: 'Votre avis d\'un clic.',
    text: 'Exprimez votre avis d\'un clic : utile, intéressant, urgent… Cliquez le smiley pour choisir. Réservé aux utilisateurs connectés : un visiteur voit seulement les compteurs.',
    target: '[data-tour="item-reactions"]',
    noZone: true,
    side: 'top',
  },
  contributions: {
    title: 'Contributions',
    short: 'Discussions sur cet élément.',
    text: 'Discussions et commentaires sur cet élément. Pour contribuer, choisissez d\'abord votre vote (Contribution, Pertinent, Trollage…) : la contribution le garde et l\'affiche après votre nom, même si vous votez autrement ensuite. Chaque contribution a aussi ses propres réactions.',
    target: '[data-tour="item-contributions"]',
    noZone: true,
    side: 'top',
    changes: [{
      id: 'contribution-vote-kept',
      kind: 'evolution',
      text: 'Chaque contribution garde le vote avec lequel elle a été écrite (Pertinent, Trollage…), affiché après le nom de son auteur.',
      date: '2026-11-12',
    }],
  },
  brouillon: {
    title: 'Saisie retrouvée',
    short: 'Vos modifications non enregistrées, gardées par le navigateur.',
    text: 'Tant qu\'une fiche a des modifications non enregistrées (champs, contribution en cours), le navigateur en garde une copie. Si la session expire, si le réseau coupe ou si la fiche se ferme sans enregistrer (croix, Échap), un bandeau la propose à la prochaine ouverture : « Reprendre » remet la saisie, à enregistrer ensuite ; « Ignorer » l\'efface. La copie est propre à votre compte et à ce navigateur, effacée après enregistrement, « Quitter sans enregistrer » ou au bout de 7 jours.',
    target: '[data-tour="item-draft"]',
    noZone: true,
    side: 'bottom',
    changes: [{
      id: 'item-draft-local',
      kind: 'new',
      text: 'Une saisie non enregistrée n\'est plus perdue (session expirée, coupure, fiche fermée) : à la réouverture, la fiche propose de la reprendre.',
      date: '2026-11-12',
    }],
  },
  historique: {
    title: 'Historique',
    short: 'Qui a changé quoi, et quand.',
    text: 'Dépliez « Historique » (en bas de la fiche réduite, en bas du panneau Pilotage de la fiche complète) pour voir les changements de l\'élément, du plus récent au plus ancien : création, titre, type, statut, priorité, dates, parent, assigné, tags, description, contenus (images, fichiers, liens, schémas) et relations, avec leur auteur et leur date. Visible par toute personne qui peut lire l\'élément ; rien ne s\'y modifie. Les tags, l\'assigné et les contenus y figurent depuis le 12/11/2026.',
    target: '[data-tour="item-history"]',
    noZone: true,
    side: 'top',
    changes: [{
      id: 'item-history-members',
      kind: 'new',
      text: 'Nouvelle section « Historique » en bas de la fiche : qui a changé le statut, les dates, les tags, les contenus… et quand.',
      date: '2026-11-12',
    }],
  },
  statut: {
    title: 'Statut',
    short: 'L\'avancement de l\'élément.',
    text: 'L\'avancement de l\'élément : cliquez sur un statut pour le sélectionner (À faire, En cours, Terminé, À valider…). À la création, il est prérempli selon le type : À faire pour une tâche, un projet ou un process, À organiser pour une réunion, Planifié pour une période, Brouillon pour un article, Ouverte pour une question ; un élément de type Élément reste sans statut. Il définit sa colonne dans le Kanban. Un statut Terminé ou Annulé remplit la date de fin si elle est vide, tout statut remplit la date de début vide, « Non défini » efface les deux — comme depuis le Kanban ou le menu ⋮. Dans le menu ⋮ d\'un élément, « Passer à … » le fait avancer d\'un cran (À faire → Planifié → En cours → À valider → Terminé, ou le parcours propre à une réunion, un article, une question) ; la flèche à côté ouvre la liste de tous les statuts.',
    changes: [{ id: 'item-default-status', kind: 'evolution', text: 'Un nouvel élément reçoit le statut de départ de son type : À faire pour une tâche, À organiser pour une réunion, Planifié pour une période, Brouillon pour un article… au lieu de « Non défini ».', date: '2026-11-25' }, { id: 'item-menu-next-status', kind: 'new', text: 'Menu ⋮ d\'un élément : « Passer à En cours » (ou au statut suivant) change le statut en un clic ; la flèche à côté ouvre toujours la liste des statuts.', date: '2026-11-20' }],
    target: '[data-tour="item-status"]',
    noZone: true,
    side: 'left',
  },
  dates: {
    title: 'Dates',
    short: 'Début, fin et échéance.',
    text: 'Date de début, de fin et d\'échéance, résumées sur une ligne : cliquez dessus pour les déplier et les modifier (« Replier les dates » les referme). Elles déterminent l\'affichage dans le calendrier, le Gantt et le planning. Dans le sélecteur, les flèches changent le mois et la liste à côté du mois choisit l\'année. Survolez un libellé (Début, Échéance…) pour son explication.',
    target: '[data-tour="item-dates"]',
    noZone: true,
    side: 'left',
    changes: [{ id: 'item-panel-compact', kind: 'evolution', text: 'Panneau Pilotage plus compact : les dates tiennent sur une ligne et se déplient au clic, les explications des champs apparaissent au survol de leur nom, et le panneau défile indépendamment de la description.', date: '2026-11-13' }],
  },
  relations: {
    title: 'Relations',
    short: 'Les liens avec d\'autres éléments.',
    text: 'Liez cet élément à d\'autres, sans lien de parenté, de cet espace, de la communauté ou de tous vos espaces : bloque, permet, entraîne (décaler l\'un décale l\'autre) ou lié à. Ajoutez un commentaire sur chaque relation.',
    target: '[data-tour="item-relations"]',
    noZone: true,
    side: 'left',
  },
  tags: {
    title: 'Tags',
    short: 'Les étiquettes de l\'élément.',
    text: 'Classez avec des tags, pour retrouver et filtrer l\'élément (ex. « bug » pour une anomalie, « config » pour une configuration). Toujours visibles, fiche réduite ou complète, et en couleur en mode Lire. Sont proposés en trois colonnes, une par portée : Globaux (communs à tout SPOK), Communauté, et Espace — d\'abord « Cet espace », puis une section par espace parent. Cliquez un tag pour l\'ajouter, ou tapez pour filtrer les trois colonnes (flèches haut et bas, puis Entrée). Une colonne vide affiche « Aucun tag ». Un tag créé en tapant appartient à l\'espace de l\'élément : il est proposé dans cet espace et tous ses sous-espaces, pas ailleurs.',
    changes: [
      { id: 'item-tags-always-visible', kind: 'evolution', text: 'Les tags sont toujours visibles dans la fiche, même réduite, et en couleur en mode Afficher. Un tag créé dans un espace de communauté est partagé par tous ses espaces.', date: '2026-11-11' },
      { id: 'item-tags-space-scope', kind: 'evolution', text: 'Tags d\'espace de retour : un tag créé depuis la fiche appartient à l\'espace et à ses sous-espaces. Le sélecteur range les tags par portée : globaux, communauté, espace.', date: '2026-11-12' },
      { id: 'item-tags-three-columns', kind: 'evolution', text: 'Tags proposés en trois colonnes (Globaux, Communauté, Espace), plus hautes : on voit et choisit plus de tags sans défiler. Les tags d\'un espace parent sont regroupés sous son nom.', date: '2026-11-18' },
    ],
    target: '[data-tour="item-tags"]',
    noZone: true,
    side: 'left',
  },
  references: {
    title: 'Références externes',
    short: 'Les identifiants de l\'élément dans d\'autres outils.',
    text: 'Juste sous le titre, notez où l\'élément existe ailleurs, sur une ligne : « Appli1 : Réf1 | appli2 : réf2 » — le nom de l\'outil, deux-points, la référence, et une barre verticale entre deux références (ex. « Jira : PROJ-12 | Salesforce : 0000575747 »). Enregistrées avec « Enregistrer », affichées avec le nom de l\'outil en gras, reprises dans le mode Lire et « Copier la fiche », et retrouvées par la recherche (une partie suffit).',
    target: '[data-tour="item-external-refs"]',
    noZone: true,
    side: 'left',
    changes: [{
      id: 'item-external-refs-under-title',
      kind: 'evolution',
      text: 'Les références externes s\'affichent maintenant juste sous le titre de la fiche, en mode Modifier comme en lecture.',
      date: '2026-12-02',
    }, {
      id: 'item-external-refs',
      kind: 'new',
      text: 'Nouveau champ « Références externes » (fiche complète) : notez les identifiants de l\'élément dans d\'autres outils, « Jira : PROJ-12 | Salesforce : 0000575747 », et retrouvez-le par la recherche.',
      date: '2026-11-12',
    }],
  },
  enfants: {
    title: 'Éléments enfants',
    short: 'Les sous-éléments de cet élément.',
    text: 'Les sous-éléments de cet élément. Cliquez pour naviguer. Le compteur indique les petits-enfants.',
    target: '[data-tour="item-children"]',
    noZone: true,
    side: 'top',
  },
  lien: {
    title: 'Identifiant et lien',
    short: "L'identifiant de l'élément et son lien à partager.",
    text: "En bas de la fiche, avant « Actions » : l'identifiant de l'élément (cliquez pour le sélectionner) et le bouton « Copier le lien », qui copie une adresse courte vers cet élément. En l'ouvrant, SPOK retrouve l'espace et la communauté de l'élément, même s'il a été déplacé depuis. Le lien ne donne aucun accès : seules les personnes qui peuvent lire l'espace verront l'élément. Affiché une fois l'élément enregistré.",
    side: 'top',
    changes: [{
      id: 'item-share-link',
      kind: 'evolution',
      text: "L'identifiant de l'élément est de nouveau affiché en bas de la fiche, avec un bouton « Copier le lien » : une adresse courte qui ouvre l'élément dans son espace, même s'il a été déplacé.",
      date: '2026-11-18',
    }],
  },
  actions: {
    title: 'Actions',
    short: 'Enregistrer, fermer et autres actions.',
    text: 'Le pied est le même dans tous les modes. À gauche : « Enregistrer » garde la fiche ouverte, « Enregistrer et quitter » la ferme, « Fermer » demande quoi faire s\'il reste des modifications. À droite, le menu « Actions » regroupe le reste, avec un libellé et un rappel pour chaque entrée : imprimer, exporter en PDF, copier la fiche ou sa vignette, épingler, dupliquer, déplacer, réorganiser (absorber, éclater, fusionner, modèles) et supprimer.',
    target: '[data-tour="item-actions"]',
    noZone: true,
    side: 'top',
    changes: [{
      id: 'copy-sheet-all-contents',
      kind: 'evolution',
      text: '« Copier la fiche » reprend désormais tous les contenus de l\'élément (images, fichiers, liens, schémas), et non plus le seul média principal.',
      date: '2026-11-11',
    }, {
      id: 'unsaved-save-and-leave',
      kind: 'evolution',
      text: 'En fermant une fiche modifiée, la confirmation propose aussi « Enregistrer et quitter » : plus besoin de revenir à la fiche pour enregistrer.',
      date: '2026-11-12',
    }, {
      id: 'item-actions-menu',
      kind: 'evolution',
      text: 'Le pied de la fiche est simplifié : les icônes sans nom sont rangées dans un menu « Actions » (en bas à droite), avec un libellé et une explication pour chacune. Le même pied sert en mode Afficher.',
      date: '2026-11-13',
    }, {
      id: 'item-pdf-formatting',
      kind: 'evolution',
      text: '« Exporter en PDF » (fiche) et l\'export PDF de la vue Texte gardent la mise en forme des descriptions et des contributions : titres, gras, italique, listes, cases à cocher et liens cliquables. Une longue description continue sur les pages suivantes.',
      date: '2026-12-03',
    }, {
      id: 'item-pdf-images-colors',
      kind: 'evolution',
      text: 'Les exports PDF (fiche, vue Texte) affichent maintenant les images de la description et des contributions, et les images des contenus en vignette. Type, statut et priorité y sont en couleur, et les noms de colonnes des tableaux en violet.',
      date: '2026-12-04',
    }],
  },
} satisfies HelpElements;

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Fiche élément',
  summary: 'Toutes les informations d\'un élément : description, contributions, relations, tags, dates et priorité.',
  ...derived,
  hints: {
    ...derived.hints,
    openSpace: 'Ouvrir l\'espace de cet élément : ferme la fiche et affiche l\'espace où il est rangé.',
    sectionHelp: 'Chaque section de la fiche a son petit « ? » : cliquez-le pour savoir à quoi elle sert et comment s\'en servir.',
    saveAndClose: 'Enregistrer et quitter : enregistre les modifications puis ferme la fiche (touche Entrée dans un champ : même effet). Les zones en orange sont celles qui seront enregistrées.',
    save: 'Enregistrer : enregistre les modifications et garde la fiche ouverte pour continuer (raccourci Ctrl+S). Les zones en orange sont celles qui seront enregistrées.',
    datesSummary: 'Cliquez pour déplier les dates et les modifier. Rien n\'est modifié tant que vous n\'enregistrez pas.',
    moreFields: 'Plus de champs : affiche aussi le type, le statut, la priorité, les dates, l\'assignation, les relations et l\'historique. Rien n\'est modifié.',
    lessFields: 'Moins de champs : revient à la fiche réduite (titre, tags, contenus, description, contributions). Rien n\'est modifié.',
    actionCopyId: 'Copier l\'identifiant : met l\'identifiant technique de l\'élément dans le presse-papier (utile pour le MCP ou un signalement). Rien n\'est modifié.',
    copyIdDone: 'Identifiant copié',
    copyLink: 'Copier le lien : met dans le presse-papier une adresse courte vers cet élément. À l\'ouverture, SPOK retrouve son espace. Le lien ne donne aucun accès : il faut pouvoir lire l\'espace. Rien n\'est modifié.',
    copyLinkDone: 'Lien copié',
    actionExportPdf: 'Exporter en PDF : télécharge la fiche en PDF (champs, description, contenus, enfants, relations, contributions). La description et les contributions gardent leur mise en forme (titres en bleu, gras, surlignage, listes, tableaux, liens cliquables) et leurs images ; les images des contenus apparaissent en vignette. Type, statut et priorité sont en couleur, les noms de colonnes des tableaux en violet. Une image illisible est seulement mentionnée ; les flèches et coches deviennent « -> » et « [x] », les emoji sont omis. Rien n\'est modifié dans SPOK.',
    actionBookmark: 'Épingler : ajoute l\'élément à vos épingles (ou l\'en retire). Personnel : les autres membres ne le voient pas.',
    actionMarkUnread: 'Marquer comme non lu : l\'élément redevient « non lu » pour vous seul, et la fiche se ferme.',
    actionDuplicate: 'Dupliquer vers un espace : choisissez l\'espace où créer une copie. L\'original ne change pas.',
    actionMove: 'Déplacer vers un espace : choisissez l\'espace où l\'élément est déplacé.',
    actionConvert: 'Convertir en espace : propose de transformer l\'élément en espace ; une confirmation est demandée.',
    actionAbsorb: 'Absorber les enfants : ouvre une fenêtre où vous cochez les sous-éléments à verser dans cet élément ; les cochés sont ensuite supprimés, les autres restent.',
    actionSplit: 'Éclater en sous-éléments : ouvre une fenêtre où vous cochez les sections de la description (une par titre) qui deviennent des sous-éléments, et choisissez pour chaque contenu s\'il reste, devient un sous-élément ou part dans l\'un d\'eux ; le reste demeure dans la description. Proposé dès que la description a des titres ou que l\'élément a des contenus.',
    actionMerge: 'Fusionner avec… : choisissez l\'élément à réunir avec celui-ci ; une confirmation est demandée.',
    actionSaveTemplate: 'Enregistrer comme modèle : garde l\'élément et ses enfants (titres et types) comme modèle réutilisable.',
    actionInsertTemplate: 'Ajouter une structure : crée sous cet élément les enfants d\'un modèle choisi.',
    actionDelete: 'Supprimer : ouvre la confirmation de suppression (avec ou sans ses enfants).',
    contributionVote: 'Le vote choisi par l\'auteur en écrivant cette contribution. Il ne change plus, même si l\'auteur vote autrement ensuite.',
    contributionVotePending: 'Ce vote sera enregistré avec votre contribution et affiché après votre nom. Pour en changer, annulez et choisissez un autre vote.',
    draftExplain: 'Reprendre remet cette saisie dans la fiche ; rien n\'est enregistré tant que vous ne cliquez pas sur Enregistrer. Ignorer l\'efface définitivement.',
    draftChangedSince: 'Attention : l\'élément a été modifié depuis par ailleurs. Après Reprendre, vérifiez les champs avant d\'enregistrer : votre saisie remplacerait ces changements.',
    draftResume: 'Reprendre : remplit la fiche avec la saisie retrouvée (champs et contribution en cours). Rien n\'est enregistré avant Enregistrer.',
    draftDiscard: 'Ignorer : efface la saisie retrouvée de ce navigateur. La fiche garde la version enregistrée.',
    historyToggle: 'Historique : affiche ou masque les changements de l\'élément (auteur, date, avant → après). Consultation seule : rien n\'est modifié.',
    historyEmpty: 'Aucun changement enregistré pour cet élément.',
    unsavedLeave:'Quitter sans enregistrer : ferme la fiche et abandonne les modifications en attente. Ce qui était déjà enregistré ne change pas.',
    unsavedSaveAndLeave: 'Enregistrer et quitter : enregistre les modifications puis ferme la fiche. Si l\'enregistrement échoue (élément modifié entre-temps par quelqu\'un d\'autre), la fiche reste ouverte.',
    // Bouton « Composer » commun Article / Process (lib/composeTargets, 2026-11-25)
    openProcess: 'Composer : le canevas du process devient modifiable, ici dans la fiche : on y pose des éléments de tous vos espaces, on les range en couloirs et on les relie.',
    openProcessUnsaved: 'Le canevas du process s\'ouvrira par « Composer » une fois l\'élément enregistré avec le type « Process ».',
    openSchema: 'Composer : le canevas du schéma devient modifiable, ici dans la fiche : on y pose des éléments de tous vos espaces, on les regroupe dans des conteneurs, on les relie, puis on les concrétise.',
    openSchemaUnsaved: 'Le canevas du schéma s\'ouvrira par « Composer » une fois l\'élément enregistré avec le type « Schéma ».',
    openArticleUnsaved:'Enregistrement de l\'article… « Composer » (choix et mise en page des blocs) s\'active dès qu\'il est enregistré avec le type « Article », sans modification en attente.',
    copySheet: 'Copier la fiche : met dans le presse-papier le titre, les champs renseignés, tous les contenus (images, fichiers, liens, schémas), la description, les enfants, relations et contributions. Collée dans Word, un mail ou Notion, elle garde sa mise en forme et ses images ; un fichier joint devient un lien vers le fichier. Dans un éditeur de texte simple, c\'est la version Markdown (adresses des images). Rien n\'est modifié dans SPOK.',
    copySheetDone: 'Fiche copiée',
    copyThumbnail: 'Copier la vignette : met dans le presse-papier une image PNG de l\'élément (type, statut, titre, image ou début de la description, espace, dates, assigné), à coller dans Teams, Slack, un mail ou PowerPoint. L\'image reflète la version enregistrée. Rien n\'est modifié dans SPOK.',
    copyThumbnailDone: 'Vignette copiée',
    copyThumbnailDownloaded: 'Le navigateur a refusé la copie : image téléchargée.',
    copyThumbnailError: 'Vignette impossible à créer. Réessayez.',
    print: 'Imprimer : ouvre la fiche dans une fenêtre d\'impression (ou d\'enregistrement en PDF). Rien n\'est modifié dans SPOK.',
    readMode: 'Lire : l\'élément mis en page comme un document (images et schémas en grand, puis fichiers et liens). Rien ne peut y être modifié.',
    readModeUnsaved: 'Enregistrez d\'abord vos modifications : la lecture montre la version enregistrée.',
    editMode: 'Modifier : la fiche complète, avec tous les champs modifiables.',
    composeMode: 'Composer : ici dans la fiche, ajoutez, placez, dimensionnez et retirez les blocs de l\'article à la souris (éléments existants mis bout à bout). Les éléments eux-mêmes restent à leur place.',
    composeModeUnsaved: 'Enregistrez d\'abord vos modifications pour utiliser « Composer ».',
  },
  fields: {
    startEnd: 'Début et fin : la période pendant laquelle l\'élément a lieu (barre du Gantt, calendrier).',
    dueDate: 'La date limite à respecter : elle classe l\'élément dans le Planning et le signale en retard une fois dépassée.',
    priority: 'De P1 (urgente) à P4 (basse) : sert au tri et à la vue Priorité.',
    parent: 'L\'élément sous lequel celui-ci se range, dans le même espace : il en devient un sous-élément.',
    externalRefs: 'Format : « Outil : référence », une barre « | » entre deux références. Ex. : Jira : PROJ-12 | Salesforce : 0000575747.',
    assignee: 'La personne chargée de l\'élément. Un membre de l\'espace le voit dans ses tâches (« Mes tâches », « Ma journée ») et peut le modifier. Vous pouvez aussi saisir le nom d\'une personne sans compte SPOK : elle n\'est que nommée, sans droit ni notification.',
  },
  tour: elementTourSteps('item-modal', elements),
};
