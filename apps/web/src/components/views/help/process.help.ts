/* Aide utilisateur de la vue « Process et schémas » (process, libellé du 2026-12-20) : liste des éléments Process de l'espace (ProcessesView) et canevas
   d'un process (ProcessView), où l'on pose des éléments de tous les espaces lisibles et on les relie (2026-11-21 ; avant :
   un process unique par espace). Écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris par le « ? »
   (ViewHelpButton), le tour (useViewOnboarding), le mode Aide (zones data-help-zone="process:*"), l'état vide
   (EmptyHelp mode="process") et les infobulles (clés de `hints`, lues par ProcessView, ProcessesView et
   ProcessUnplacedPanel). Les messages (refus, confirmations) sont aussi ici : jamais de texte en dur dans les composants.
   Vocabulaire unique (2026-11-26) : élément `modes` (sélecteur Lire | Modifier | Composer, ItemModeSwitch), rappels
   readMode / composeMode / openProcessSheet ; annonce item-modes-common (sans date, datée à la MEP).
   Schéma (type SCHEMA, 2026-12-03) : même vue et même fiche d'aide — éléments nouveauSchema, conteneur, concretiser,
   rappels makeContainer / newSchema / concretize* ; annonce schema-item. Conteneur = parent (2026-12-04) : élément
   conteneur réécrit, rappels reparent* / descendantsCapped, annonce schema-container-parent (sans date, à dater à la MEP).
   « Texte » demande le titre d'abord (2026-12-10, remplace la saisie rapide « Nouvel élément… » du 2026-12-09) :
   texte de `panneau` et de `canevas`, rappel addText, annonce tray-text-title-first (sans date, à dater à la MEP).
   Places multiples (2026-12-09) : élément `exemplaires` (pastille « ×n »), rappels placeAgain / removePlace / copies /
   alreadyPlaced ; annonce process-multi-place (sans date, datée à la MEP). */
import type { HelpEntry } from '../../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../../help/elements';
import { SPACE_TOOLBAR_STEPS } from '../../../help/commonTourSteps';

const elements: HelpElements = {
  liste: {
    title: 'Process et schémas',
    short: 'Chaque process ou schéma est un élément ; cliquez pour ouvrir son canevas.',
    text: 'Chaque process ou schéma est un élément, de type « Process » ou « Schéma » : son titre et sa description (le chapeau) se règlent dans sa fiche, accessible par le menu ⋮. Cliquez sur une carte pour ouvrir son canevas. Un espace peut en avoir plusieurs.',
    target: '[data-tour="process-card"]',
    side: 'bottom',
    changes: [{
      id: 'process-item',
      kind: 'evolution',
      text: 'Un process est désormais un élément de type « Process », comme un article : un espace peut en avoir plusieurs, et chacun peut réunir des éléments de tous vos espaces. Les dispositions des anciens process d\'espace ne sont pas reprises.',
      date: '2026-11-21',
    }],
  },
  nouveau: {
    title: 'Nouveau process',
    short: 'Crée un élément Process et ouvre sa fiche.',
    text: 'Crée un élément de type « Process » dans cet espace et ouvre sa fiche pour lui donner un titre ; enregistrez, puis ouvrez son canevas depuis la liste, ou par « Lire » ou « Composer » en haut de la fiche. Une fiche refermée vide n\'est pas gardée.',
    target: '[data-tour="process-new"]',
    noZone: true,
    side: 'bottom',
    changes: [{ id: 'compose-common', kind: 'evolution', text: 'Process : son canevas s\'ouvre par « Composer » en haut de sa fiche, comme les blocs d\'un article ; le titre du canevas rouvre la fiche.', date: '2026-11-25' }],
  },
  nouveauSchema: {
    title: 'Nouveau schéma',
    short: 'Un canevas de conception : regrouper, enchaîner, puis concrétiser.',
    text: 'Crée un élément de type « Schéma » et ouvre sa fiche. Un schéma est le même canevas qu\'un process, pour réfléchir aux éléments d\'un projet : posez-les, regroupez-les dans des conteneurs, enchaînez-les par de vraies relations, puis concrétisez chaque case en tâche, projet, réunion ou période, qui apparaît aussitôt dans le planning.',
    target: '[data-tour="schema-new"]',
    noZone: true,
    side: 'bottom',
    changes: [{
      id: 'schema-item',
      kind: 'new',
      text: 'Nouveau type « Schéma » : un canevas pour organiser les éléments d\'un projet — les regrouper dans des conteneurs, les enchaîner par des relations, puis les concrétiser en tâches ou en projet datés, sans les recopier.',
      date: '2026-12-04',
    }],
  },
  modes: {
    title: 'Lire, Modifier, Composer',
    short: 'Passez du canevas en consultation à la fiche ou à la composition.',
    text: 'Le même bandeau que la page d\'un article : « Retour » vous ramène là d\'où vous avez ouvert le process, puis le titre et le sélecteur. Lire : le canevas en consultation, rien ne bouge (c\'est ainsi qu\'il s\'ouvre). Modifier : la fiche du process (titre, description, statut), le canevas restant derrière. Composer : le canevas modifiable, avec le panneau des éléments à poser. Modifier et Composer n\'apparaissent que si vous pouvez modifier le process.',
    target: '[data-tour="process-modes"]',
    noZone: true,
    side: 'bottom',
    changes: [{ id: 'item-modes-common', kind: 'evolution', text: 'Un seul vocabulaire partout : Lire, Modifier, Composer, dans la fiche, sur la page d\'un article et sur le canevas d\'un process, comme dans les menus. Un process s\'ouvre en consultation ; « Composer » le rend modifiable, et « Retour » ramène là d\'où vous venez.', date: '2026-11-27' }],
  },
  panneau: {
    title: 'À ajouter',
    short: 'Les éléments de l\'espace pas encore sur le canevas.',
    text: 'En composition, les éléments de l\'espace du process pas encore sur le canevas, rangés par parent comme dans l\'arborescence (chevrons pour replier) ; la recherche donne une liste à plat. Glissez-en un pour le poser où vous voulez, ou « + » pour le poser au centre. « Ajouter d\'un autre espace » cherche dans vos autres espaces ; « Texte » demande d\'abord un titre, puis crée l\'élément et le pose au centre (Entrée ; le champ reste ouvert pour en noter plusieurs à la suite, chacun un peu décalé ; Échap le referme). Le même panneau que pour composer un article.',
    changes: [
      { id: 'tray-common', kind: 'evolution', text: 'Les panneaux « À ajouter » d\'un article et d\'un process sont maintenant identiques : même place, mêmes boutons (« + », Texte, Ajouter d\'un autre espace).', date: '2026-11-27' },
      { id: 'tray-text-title-first', kind: 'evolution', text: '« Texte » demande d\'abord le titre du nouvel élément : plus d\'élément sans nom. Tapez un titre, Entrée, et enchaînez. Le champ « Nouvel élément… » disparaît, « Texte » le remplace.', date: '2026-12-10' },
    ],
    target: '[data-tour="process-unplaced"]',
    side: 'right',
  },
  ailleurs: {
    title: 'Ajouter d\'un autre espace',
    short: 'Poser un élément venu d\'un autre de vos espaces.',
    text: "Cherchez un élément dans cet espace, cette communauté ou tous vos espaces, puis « Poser » : il arrive au centre de la vue, d'où vous le déplacez. Ou, dessous, choisissez une communauté et un espace, cochez plusieurs éléments à tout niveau, puis « Ajouter les cochés » : ils sont posés autour du centre, en cascade ; ceux déjà posés sont grisés. L'élément reste dans son espace ; le process n'en garde que la place. S'il est moins visible que le process (espace privé, autre communauté), une confirmation vous le signale (une seule pour tous les cochés) : les lecteurs du process verront son titre et son statut, sans accès à l'élément lui-même. Même fenêtre que l'ajout à une séance et à un article.",
    target: '[data-tour="process-elsewhere"]',
    changes: [{ id: 'process-elsewhere-browse', kind: 'new', text: "« Ajouter d'un autre espace » permet maintenant de cocher plusieurs éléments d'un espace et de les poser d'un coup, comme dans une séance.", date: '2026-12-10' }],
    noZone: true,
    side: 'right',
  },
  canevas: {
    title: 'Le canevas',
    short: 'Les éléments posés à la main et leurs relations.',
    text: 'Les éléments posés à la main et leurs relations : rien n\'est rangé automatiquement, la place choisie reste, partagée avec tous les membres de l\'espace du process. Double-cliquez sur le vide pour noter une idée à cet endroit (l\'élément est créé dans l\'espace du process ; depuis la fiche du process, un champ demande d\'abord son titre). Cliquez sur une flèche pour modifier ou supprimer la relation ; une bulle sur une flèche signale un commentaire, survolez-la pour le lire.',
    target: '[data-tour="process-canvas"]',
    side: 'left',
  },
  noeud: {
    title: 'Un élément',
    short: 'Déplacez-le, reliez-le, cliquez pour sa fiche.',
    text: 'Déplacez-le à la souris ; cliquez dessus pour ouvrir sa fiche (dans un nouvel onglet s\'il vient d\'un autre espace, rien si cet espace ne vous est pas ouvert). Tirez depuis son bord vers un autre élément pour créer une relation et choisir son type : il faut pouvoir ouvrir l\'élément de départ. « Retirer du process » l\'enlève du canevas sans le supprimer. Statut, déplacement et autres actions se font depuis sa fiche.',
    target: '[data-tour="process-node"]',
    side: 'right',
    changes: [{
      id: 'process-node-click-open',
      kind: 'evolution',
      text: 'Un simple clic sur un item du process ouvre désormais sa fiche, comme dans la carte mentale.',
      date: '2026-11-11',
    }],
  },
  question: {
    title: 'Une question',
    short: 'Un losange : un choix dans le process.',
    text: 'Une question posée sur le canevas s\'affiche en losange, ses réponses possibles en pastilles dessous. Une réponse qui renvoie à un élément posé devient une flèche en pointillés vers lui, étiquetée par la réponse ; une fois la question tranchée, la réponse retenue passe en vert. Ces flèches se règlent dans la fiche de la question (réponses), pas sur le canevas.',
    target: '[data-tour="process-question"]',
    side: 'right',
    changes: [{
      id: 'process-question-diamond',
      kind: 'new',
      text: 'Une question posée dans un process s\'affiche en losange, avec ses réponses en branches vers les éléments auxquels elles renvoient.',
      date: '2026-11-21',
    }],
  },
  exemplaires: {
    title: 'Élément posé plusieurs fois',
    short: 'Un élément peut être posé plusieurs fois sur un process.',
    text: "Sur un process, un même élément peut figurer à plusieurs endroits, par exemple une étape de contrôle qui revient à chaque phase : « Poser une autre fois » dans son menu ⋯ en pose un nouvel exemplaire juste à côté, à déplacer où vous voulez. Chaque exemplaire porte la pastille « ×n » (n = nombre d'exemplaires). C'est toujours le même élément : sa fiche, son statut et ses relations sont communs ; une relation est dessinée une seule fois, entre les deux exemplaires les plus proches. « Retirer cet exemplaire » n'enlève que celui-là. Un schéma garde un seul exemplaire par élément (un parent y entoure ses enfants).",
    target: '[data-help-zone="process:exemplaires"]',
    side: 'right',
    changes: [{
      id: 'process-multi-place',
      kind: 'new',
      text: 'Process : un même élément peut maintenant être posé plusieurs fois (« Poser une autre fois » dans son menu ⋯), par exemple une étape qui revient à chaque phase.',
      date: '2026-12-18',
    }],
  },
  indisponible: {
    title: 'Élément indisponible',
    short: 'Un élément que la personne qui l\'a posé ne peut plus lire.',
    text: 'La personne qui a posé cet élément n\'y a plus accès (espace devenu privé, membre retiré) : ni son titre ni ses liens ne sont montrés. « Retirer du process » l\'enlève du canevas ; l\'élément lui-même n\'est pas touché.',
    target: '[data-help-zone="process:indisponible"]',
    side: 'right',
  },
  couloir: {
    title: 'Un couloir',
    short: 'Une bande où ranger visuellement des éléments.',
    text: 'Une bande nommée par un élément (« Définir comme couloir » dans son menu ⋯ ou le panneau), purement visuelle. Glissez-y des éléments ou sortez-les ; le titre ouvre la fiche de l\'élément, et l\'attraper écarte le couloir avec ses éléments. Le chevron le replie en petite boîte : ses éléments sont masqués, leurs liens arrivent sur le couloir (réglage propre à votre navigateur). Le menu du titre le monte, le descend ou le retire, ses éléments restant en place. Tirez une relation vers son entrée (poignée gauche) ou depuis sa sortie (poignée droite) : elle est créée avec l\'élément du couloir ; un lien vers l\'élément d\'un couloir est conservé et arrive sur le couloir, comme vers un sous-processus.',
    target: '[data-tour="process-lane"]',
    side: 'bottom',
  },
  conteneur: {
    title: 'Un conteneur (schéma)',
    short: 'Un parent, qui entoure ses enfants.',
    text: 'Sur un schéma, un élément dont des enfants sont posés s\'affiche en rectangle qui les entoure, à plusieurs niveaux (un projet, ses tâches, leurs sous-tâches). C\'est le vrai lien parent → enfant : glissez une case dans un conteneur, elle devient l\'enfant de son élément ; sortez-la sur le vide, elle n\'a plus de parent ; un changement fait depuis la fiche se retrouve ici. Il faut pouvoir modifier la case, et les deux éléments doivent être dans le même espace, sinon elle revient à sa place. Poser un élément pose aussi ses enfants dedans. Ce qui est posé au centre (« + », « Texte », « Ajouter d\'un autre espace ») ne change jamais de parent : si un conteneur occupe le centre, la case est posée à côté ; pour la ranger dedans, glissez-la. « Définir comme conteneur » prépare un parent qui n\'a encore aucun enfant posé. Attrapez le titre pour le déplacer avec tout son contenu, tirez ses coins ou ses bords pour l\'agrandir ou le réduire (jamais plus petit que son contenu) ; le chevron le replie. « Retirer du schéma » l\'enlève du canevas sans rien changer aux éléments : son contenu reste en place.',
    target: '[data-tour="schema-container"]',
    side: 'bottom',
    changes: [{
      id: 'schema-container-parent',
      kind: 'evolution',
      text: 'Schéma : un conteneur est maintenant le parent des éléments qu\'il contient. Glisser une case dans un conteneur la range sous cet élément, l\'en sortir la détache, et poser un élément pose aussi ses enfants.',
      date: '2026-12-04',
    }],
  },
  concretiser: {
    title: 'Concrétiser',
    short: 'La case devient une tâche, un projet, une réunion ou une période datée.',
    text: 'Sur un schéma, « Concrétiser… » dans le menu ⋯ d\'une case : choisissez Tâche, Projet, Réunion ou Période et ses dates (échéance pour une tâche, début et fin sinon). C\'est le même élément qui change de type : il reste sur le schéma avec ses relations et apparaît aussitôt dans le Gantt et les listes ; « Bloque » et « Pilote » y enchaînent le planning. Proposé si vous pouvez modifier l\'élément et qu\'il n\'est pas déjà une activité.',
    target: '[data-tour="process-node"]',
    noZone: true,
    side: 'right',
  },
  reorganize: {
    title: 'Réorganiser en processus',
    short: 'Ranger les éléments placés en colonnes, de gauche à droite, selon leurs liens ; chaque élément reste dans son couloir (remplace la disposition actuelle pour tous les membres)',
    text: 'Range les éléments placés en colonnes, de gauche à droite, selon leurs liens, chacun dans son couloir ; un couloir écarté est remis dans la pile. « Bloque » et « Permet » fixent d\'abord l\'ordre ; « Pilote » et « Lié à » le complètent, sauf un lien qui revient en arrière (par exemple de la fin d\'une chaîne vers son début), qui est ignoré pour le rangement. La nouvelle disposition est partagée avec tous les membres.',
    changes: [{
      id: 'process-reorganize-all-links',
      kind: 'evolution',
      text: '« Réorganiser en processus » tient maintenant compte aussi des liens « Pilote » et « Lié à » : une chaîne d\'éléments reliés se range sur une même ligne, de gauche à droite.',
      date: '2026-12-02',
    }],
    target: '[data-tour="process-reorganize"]',
    noZone: true,
    side: 'bottom',
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Process et schémas',
  summary: 'Des canevas pour poser des éléments de tous vos espaces et les relier en enchaînement.',
  short: 'Poser et relier librement',
  empty: 'Le process est vide. Glissez un élément depuis le panneau de gauche, ajoutez-en un d\'un autre espace, ou double-cliquez sur le canevas pour noter une idée.',
  ...derived,
  hints: {
    ...derived.hints,
    makeLane: 'Définir comme couloir : cet élément devient une bande où ranger d\'autres éléments',
    makeContainer: 'Définir comme conteneur : cet élément s\'affiche en rectangle, prêt à recevoir des enfants — une case glissée dedans devient son enfant',
    // Canevas d'un schéma : remplacent les textes du process (canvasHint, ProcessView)
    schemaEmpty: 'Le schéma est vide. Glissez un élément depuis le panneau de gauche, ajoutez-en un d\'un autre espace, ou double-cliquez sur le canevas pour noter une idée ; regroupez ensuite les éléments dans des conteneurs.',
    schemaTrayAdd: 'Pose cet élément au centre de la vue, avec ses enfants, sans changer son parent : si un conteneur occupe la place, il est posé à côté. Pour le ranger dans un conteneur, glissez la ligne dedans.',
    schemaAddText: 'Texte : demande le titre, puis crée un élément dans l\'espace du schéma et le pose au centre de la vue, hors des conteneurs (sans ouvrir de fiche). Le champ reste ouvert pour enchaîner ; Échap le referme.',
    schemaBack: 'Retour : revient là d\'où vous avez ouvert le schéma (vue de l\'espace, liste des process, fiche…), sinon à la vue d\'ouverture de l\'espace. Le canevas reste tel quel.',
    schemaOpenSheet: 'Modifier : ouvre la fiche de ce schéma (titre, description, statut…). Le canevas reste affiché derrière.',
    schemaComposeMode: 'Composer : le canevas devient modifiable — poser, déplacer, relier, ranger dans des conteneurs (ce qui change le parent des éléments), concrétiser. Les changements sont partagés avec tous les membres.',
    schemaLessVisible: 'Cet élément est moins visible que le schéma (espace privé ou autre communauté) : les lecteurs du schéma verront son titre et son statut, sans accès à l\'élément lui-même.',
    trayLoading: 'Chargement des éléments de l\'espace…',
    newSchema: 'Nouveau schéma : crée un élément de type « Schéma » — un canevas pour regrouper, enchaîner puis concrétiser les éléments d\'un projet',
    concretizeIntro: 'La case change de type sur place : elle reste sur le schéma avec ses relations et apparaît dans le planning. Les dates sont facultatives.',
    concretizeDateOrder: 'La fin doit suivre le début.',
    reparentNoRight: 'Cette case ne peut pas changer de parent : vous ne pouvez pas modifier cet élément. Elle reste à sa place.',
    reparentOtherSpace: 'Un parent et ses enfants sont dans le même espace : cette case vient d\'un autre espace, elle ne peut pas entrer dans ce conteneur.',
    reparentRefused: 'Le parent n\'a pas pu changer, la case revient à sa place.',
    descendantsCapped: 'Seuls les 100 premiers descendants ont été posés ; ajoutez les autres depuis le panneau.',
    // Panneau « À ajouter » (uniformisé avec celui d'un article, 2026-11-26)
    trayEmpty: 'Tous les éléments de l\'espace sont posés sur le canevas.',
    trayDrag: 'glissez-le sur le canevas pour le poser, ou « + » pour le poser au centre',
    trayAdd: 'Pose cet élément au centre de la vue (dans le couloir qui s\'y trouve, le cas échéant). Pour le poser ailleurs, glissez la ligne sur le canevas.',
    addText: 'Texte : demande le titre, puis crée un élément dans l\'espace du process et le pose au centre de la vue (sans ouvrir de fiche). Le champ reste ouvert pour enchaîner ; Échap le referme.',
    back: 'Retour : revient là d\'où vous avez ouvert le process (vue de l\'espace, liste des process, fiche…), sinon à la vue d\'ouverture de l\'espace. Le canevas reste tel quel.',
    openProcessSheet: 'Modifier : ouvre la fiche de ce process (titre, description, statut…). Le canevas reste affiché derrière.',
    readMode: 'Lire : le canevas en consultation, sans panneau ni déplacement. Rien n\'y est modifié.',
    composeMode: 'Composer : le canevas devient modifiable — poser, déplacer, relier, ranger en couloirs. Les changements sont partagés avec tous les membres.',
    newProcess: 'Nouveau process : crée un élément de type « Process » dans cet espace et ouvre sa fiche',
    listEmpty: 'Un process est un canevas où poser des éléments de tous vos espaces, les ranger en couloirs et les relier ; un schéma, le même canevas pour regrouper les éléments d\'un projet dans des conteneurs puis les concrétiser en tâches. Créez-en un avec « Nouveau process » ou « Nouveau schéma », ou donnez ce type à un élément depuis sa fiche.',
    searchElsewhere: 'Ajouter d\'un autre espace : cherche un élément dans vos autres espaces et le pose au centre de la vue. L\'élément reste dans son espace.',
    searchElsewhereIntro: 'Choisissez un élément : il est posé au centre de la vue, d\'où vous le déplacez. Il reste dans son espace ; seuls les éléments que vous pouvez lire sont proposés.',
    elsewhereBrowseIntro: "Ou cochez plusieurs éléments d'un espace, à tous les niveaux (la flèche déplie les sous-éléments ; cocher un élément coche tous ses sous-éléments) : choisissez la communauté, puis l'espace. Ils sont posés autour du centre de la vue ; ceux déjà posés sont grisés.",
    lessVisible: 'Cet élément est moins visible que le process (espace privé ou autre communauté) : les lecteurs du process verront son titre et son statut, sans accès à l\'élément lui-même.',
    isLane: 'Cet élément est déjà un couloir de ce process.',
    placeAgain: "Poser une autre fois : un nouvel exemplaire de cet élément, posé juste à côté. C'est le même élément (fiche, statut, relations communs).",
    removePlace: "Retirer cet exemplaire : enlève seulement celui-ci du canevas ; les autres exemplaires et l'élément restent.",
    copies: "Élément posé à plusieurs endroits de ce process (nombre d'exemplaires). Ses relations sont dessinées entre les exemplaires les plus proches.",
    alreadyPlaced: "Cet élément est déjà sur ce schéma : un schéma garde un seul exemplaire par élément.",
    relationBlocked: 'Impossible de relier cet élément : son espace ne vous est pas ouvert. La relation se crée depuis un élément que vous pouvez ouvrir.',
    notFound: 'Canevas introuvable ou inaccessible.',
  },
  tour: [
    {
      popover: {
        title: 'Process et schémas',
        description: 'Chaque process ou schéma est un élément : ouvrez-en un pour poser des éléments de tous vos espaces, puis reliez-les au fil de la réflexion pour construire un enchaînement.',
      },
    },
    ...elementTourSteps('process', elements),
    ...SPACE_TOOLBAR_STEPS,
  ],
};
