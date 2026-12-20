/*
 * Éléments d'aide de la barre commune d'un espace (2026-11-07) : un texte par commande, partagé par toutes les vues.
 * Sources dérivées : SPACE_TOOLBAR_STEPS (tutoriel), SPACE_TOOLBAR_HINTS (survol), SHELL_ZONES (mode Aide).
 * Ordre de déclaration = ordre des étapes du tutoriel, celui de l'écran. `target` = repère existant de la commande.
 * Une commande ajoutée à la barre = son élément ici et son repère data-tour (contrôlé par help/coverage.test.ts).
 * Corriger un texte ici le corrige dans toutes les vues.
 * Sélecteur de vues (2026-11-13, SpaceViewSelector) : presentation, vues (favoris du mode), toutesVues (panneau) ;
 * catégories et vues de chaque catégorie de toutesVues générées depuis SPACE_VIEW_SECTIONS / VIEW_REGISTRY (2026-11-27).
 * ia (2026-12-02) : bouton « Résumer avec l'IA » (AiSummaryButton), détail dans la fiche components/help/ai-summary.help.ts ;
 * fournisseur nommé depuis AI_PROVIDER (registre aiActions.ts, Mistral depuis le 2026-12-04), jamais écrit en dur.
 * exporter porte aussi le rappel « barre de vue étroite : icônes seules puis défilement » (index.css, 2026-11-25).
 */
import type { HelpElements } from './elements';
import { modesList, viewCategoriesList } from '../lib/modeTexts';
import { AI_PROVIDER, SPACE_VIEW_SECTIONS, VIEW_REGISTRY, type ViewCategoryId } from '@spok/shared';

/** Vues d'une catégorie, dérivées du registre (jamais énumérées à la main) */
const viewsOf = (category: ViewCategoryId) => VIEW_REGISTRY.filter((v) => v.category === category).map((v) => v.label).join(', ');

export const SPACE_TOOLBAR_ELEMENTS = {
  presentation: {
    title: 'Présentation',
    short: 'Présentation : la carte d\'identité de l\'espace (description, chiffres, sous-espaces, membres).',
    text: 'Ouvre la page de présentation de l\'espace : sa description, ses chiffres, ses sous-espaces et ses membres. Elle ne modifie rien.',
    target: '[data-tour="toolbar-presentation"]',
    side: 'bottom',
  },
  vues: {
    title: 'Vues favorites',
    short: 'Les vues mises en avant pour le mode affiché devant (' + modesList() + ').',
    text: 'Les vues favorites du mode d\'interface, en accès direct ; le nom du mode est affiché devant. On change de mode avec les boutons de l\'en-tête : seuls les favoris changent, aucune vue n\'est retirée. Une vue ouverte depuis « Toutes les vues » s\'ajoute en bout de ligne, en pointillé, le temps de son affichage. La vue choisie vous suit d\'un espace à l\'autre dans la même communauté ; en arrivant d\'une autre communauté, l\'espace s\'ouvre sur sa vue d\'ouverture (point bleu). Le contenu reste le même, seule la présentation change.',
    changes: [{ id: 'mode-favorites-2026-11-27', kind: 'evolution', text: 'Favoris des modes revus : Récents et Liste sont proposés dans tous les modes, et chaque mode met en avant les vues de son usage. En Documentation, un espace s\'ouvre sur l\'Arborescence.', date: '2026-11-27' }, { id: 'toolbar-views-favorites-2026-11', kind: 'evolution', text: 'Vues réorganisées : les favoris de votre mode en accès direct, et toutes les vues rangées en 5 catégories (Contenus, Organisation, Suivi, Planification, Exploration) dans « Toutes les vues », avec ce que fait chacune. « Todo » s\'appelle désormais « À faire ».', date: '2026-11-13' }, { id: 'space-view-kept-in-community', kind: 'evolution', text: 'Votre vue vous suit : en passant d\'un espace à l\'autre dans la même communauté, la vue affichée est conservée. La vue d\'ouverture de l\'espace (point bleu) s\'applique en arrivant d\'une autre communauté.', date: '2026-11-13' }],
    target: '[data-tour="toolbar-views"]',
    side: 'bottom',
  },
  toutesVues: {
    title: 'Toutes les vues',
    short: `Toutes les vues de l'espace, rangées en ${SPACE_VIEW_SECTIONS.length} catégories, avec ce que fait chacune.`,
    text: `Ouvre le panneau de toutes les vues, en ${SPACE_VIEW_SECTIONS.length} catégories : ${viewCategoriesList()}. Lecture : lire et parcourir (${viewsOf('content')}). Par contenu : ce que portent les éléments (${viewsOf('bycontent')}). Colonnes : classer en glissant d'une colonne à l'autre (${viewsOf('boards')}). Planification : placer dans le temps (${viewsOf('planning')}). Suivi : savoir où on en est. Exploration : voir les liens entre éléments.` + ' Les vues principales sont sur fond gris. Chaque vue dit à quoi elle sert ; l\'étoile marque les favoris du mode, « ouverture » la vue d\'ouverture de l\'espace. Tapez pour chercher une vue, Entrée ouvre la première trouvée, Échap ferme. Sur un petit écran, les vues qui demandent plus de place sont grisées.',
    changes: [{ id: 'views-by-type-2026-11-27', kind: 'evolution', text: '« Toutes les vues » réorganisé : nouvelle catégorie « Par type » (Articles, Process, Images, Documents, Liens, Types), et vues redistribuées — Liste et Arborescence dans Contenus, Carte mentale, PERT et Tags dans Organisation, À faire, Kanban et Priorités dans Planification ; la catégorie Suivi disparaît.', date: '2026-11-27' }],
    target: '[data-tour="toolbar-all-views"]',
    side: 'bottom',
  },
  nouveau: {
    title: 'Nouveau',
    short: 'Nouveau : crée un élément dans cet espace ; sa fiche s\'ouvre pour le compléter.',
    text: 'Crée un élément dans cet espace ; sa fiche s\'ouvre pour le compléter. Repère de couleur, dans toutes les vues : les boutons bleus ajoutent des éléments, les boutons violets réorganisent leur disposition (Réorganiser, Réordonner…).',    target: '[data-tour="new-item"]',
    side: 'bottom',
  },
  ordre: {
    title: 'Ordre',
    short: 'L\'ordre des éléments : manuel ou alphabétique.',
    text: 'L\'ordre des éléments dans les vues en liste. Position garde l\'ordre que vous avez organisé ; A→Z à plat trie tout par titre ; A→Z par groupe trie à l\'intérieur de chaque parent.',
    target: '[data-tour="toolbar-order"]',
    side: 'bottom',
  },
  filtre: {
    title: 'Filtre',
    short: 'Filtre : masque les éléments qui ne correspondent pas (type, statut, tag, priorité, assigné, texte). Le compteur à droite indique combien restent.',
    text: 'Ne garde que les types, statuts, tags, priorités et assignés cochés (plusieurs choix possibles ; « Sans tag », « Sans priorité », « Non assigné » pour les éléments sans valeur) ou un texte recherché. La recherche lit le titre, la description, les noms et adresses des contenus (fichiers, images, liens, coordonnées) et les références externes. Le bouton passe en ambre tant qu\'un critère est posé, et « Effacer » les retire tous. Vos critères restent actifs quand vous changez de vue.',
    changes: [
      { id: 'toolbar-tag-filter', kind: 'new', text: 'Filtre et Aperçu par tags : cochez un ou plusieurs tags, ou « Sans tag » pour retrouver les éléments pas encore classés.', date: '2026-11-11' },
      { id: 'toolbar-priority-assignee-filter', kind: 'new', text: 'Filtre et Aperçu par priorités et par assignés : cochez une ou plusieurs valeurs, ou « Sans priorité » / « Non assigné ».', date: '2026-12-02' },
      { id: 'toolbar-search-contents', kind: 'evolution', text: 'La recherche de la barre trouve aussi les éléments par le nom d\'un fichier ou d\'une image, l\'adresse d\'un lien, une coordonnée ou une référence externe.', date: '2026-12-02' },
    ],
    target: '[data-tour="toolbar-filter"]',
    side: 'bottom',
  },
  apercu: {
    title: 'Aperçu',
    short: 'Aperçu : met en évidence les éléments qui correspondent et estompe les autres, sans rien masquer. Cette vue garde ainsi tous ses liens visibles.',
    text: 'Remplace le filtre dans les vues qui montrent des liens ou une structure (carte mentale, Gantt, graphes…) : les éléments qui ne correspondent pas aux types, statuts, tags, priorités, assignés ou texte choisis sont estompés, rien n\'est masqué. Le bouton passe en ambre tant qu\'un critère est posé, et « Effacer » les retire tous. Vos critères restent actifs quand vous changez de vue.',
    target: '[data-tour="toolbar-highlight"]',
    side: 'bottom',
  },
  seances: {
    title: 'Séances',
    short: 'Séances : présenter des éléments en direct à d\'autres membres — rejoindre une séance de l\'espace ou en préparer une nouvelle.',
    text: 'Présentez des éléments de l\'espace en direct à d\'autres membres : rejoignez une séance de l\'espace ou, si vous êtes propriétaire de la communauté, préparez-en une nouvelle, même si une autre est déjà en cours.',
    target: '[data-tour="toolbar-sessions"]',
    side: 'bottom',
  },
  modele: {
    title: 'Insérer un modèle',
    short: 'Insérer un modèle : ajoute d\'un coup un ensemble d\'éléments enregistré comme modèle.',
    text: 'Ajoute d\'un coup un ensemble d\'éléments enregistré comme modèle. Pour en créer un : dans la fiche d\'un élément, « Enregistrer comme modèle ».',
    target: '[data-tour="toolbar-template"]',
    side: 'bottom',
  },
  compteur: {
    title: 'Nombre d\'éléments',
    short: 'Nombre d\'éléments affichés / nombre total dans l\'espace.',
    text: 'Le nombre d\'éléments affichés et, quand un filtre ou une recherche est actif, le total de l\'espace.',
    target: '[data-tour="toolbar-count"]',
    side: 'bottom',
  },
  ia: {
    title: 'Résumer avec l\'IA',
    short: `Résumer avec l'IA : une synthèse de l'espace et les anomalies repérées, par l'IA gratuite de ${AI_PROVIDER.label}.`,
    text: `Ouvre la fenêtre d'analyse : l'IA de ${AI_PROVIDER.company} (service gratuit) lit les éléments` + ' de cet espace et rend une synthèse, les points d\'attention et les anomalies de contenu ou de planning. Rien n\'est envoyé avant de cliquer sur « Lancer l\'analyse » ; la fenêtre dit ce qui part et ses limites. La réponse peut être copiée ou gardée comme élément de l\'espace. Réservé aux personnes connectées.',
    changes: [{ id: 'space-ai-summary', kind: 'new', text: 'Résumer avec l\'IA : depuis la barre d\'un espace, demandez à une IA gratuite une synthèse de l\'espace, ses points d\'attention et ses anomalies ; gardez la réponse comme élément si elle vous sert.', date: '2026-12-02' },
      { id: 'space-ai-summary-mistral', kind: 'evolution', text: `Résumer avec l'IA fonctionne désormais avec ${AI_PROVIDER.company}, à la place de Google.`, date: '2026-12-05' }],
    target: '[data-tour="toolbar-ai"]',
    side: 'bottom',
  },
  historique: {
    title: 'Historique',
    short: 'Historique (mode admin) : toutes les modifications de l\'espace, avec restauration possible.',
    text: 'Mode admin : qui a modifié quoi et quand dans cet espace, et restauration d\'une version précédente.',
    target: '[aria-label="Historique des modifications"]',
    side: 'bottom',
  },
  parametres: {
    title: 'Paramètres de l\'espace',
    short: 'Paramètres de l\'espace : nom, visibilité, membres, vue par défaut…',
    text: 'Nom, visibilité, membres, vue par défaut… Réservé aux propriétaires de l\'espace.',
    target: '[data-tour="toolbar-settings"]',
    side: 'bottom',
  },
  exporter: {
    title: 'Exporter',
    short: 'Exporter : télécharger le contenu de la vue (formats selon la vue : CSV, Excel, PDF, image…).',
    text: 'Télécharge le contenu de la vue ; les formats proposés dépendent de la vue (CSV, Excel, PDF, image…). Pour CSV, Excel et PDF données, vous choisissez d\'abord les champs exportés et l\'ordre des colonnes ; le choix est gardé pour vous dans cet espace. « Données brutes » (JSON ou XML) télécharge tout l\'espace et ses sous-espaces que vous pouvez lire — éléments, hiérarchie, relations, tags, contenus, contributions, sans les données sécurisées — dans un fichier qui se réimporte dans SPOK (gestion de la communauté → Importer des données) ou se lit par un autre outil. Quand la fenêtre est étroite, la barre de la vue n\'affiche plus que les icônes (survolez-les pour leur nom), puis défile de gauche à droite : aucun bouton n\'est hors d\'atteinte.',
    changes: [{ id: 'view-header-compact', kind: 'evolution', text: 'Barres des vues adaptées aux fenêtres étroites : les boutons passent en icônes seules (nom au survol), puis la barre défile ; plus aucun bouton ne sort de l\'écran.', date: '2026-11-25' },
      { id: 'raw-data-export', kind: 'new', text: 'Export « Données brutes » en JSON ou XML : tout l\'espace et ses sous-espaces dans un fichier réimportable (gestion de la communauté → Importer des données). Il remplace l\'ancien export JSON.', date: '2026-11-27' }],
    target: '[data-tour="view-export"]',
    side: 'bottom',
  },
} satisfies HelpElements;
