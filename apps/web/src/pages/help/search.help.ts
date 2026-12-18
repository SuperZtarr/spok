/* Aide utilisateur de la page « Recherche » (/search), écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris par le
   « ? » (PageHelpButton), le tour et le mode Aide. `fields` : ligne d'aide sous le champ (FieldHelp, visible aussi sur téléphone,
   contrairement aux hints). Registre help/pageHelp.ts.
   Contenus multiples (lot 3a, 2026-11-08) : un élément se trouve aussi par le nom de ses fichiers et l'adresse de ses liens
   (texte de `terme`) ; annonce search-item-contents. 2026-12-17 : début du texte des fichiers et texte des schémas
   (annonce search-file-text, sans date, datée à la MEP).
   `suite` : bouton « Voir les … autres » et bandeau « Toutes les catégories » (zone search:suite, présente seulement quand
   une catégorie est tronquée ou après la bascule) ; annonce search-voir-suite (sans date, datée à la MEP).
   `filtres` : le tag se choisit aussi sans espace, et un type, un statut ou un tag lance la recherche sans terme
   (2026-12-10) ; annonce search-filtres-seuls. Filtre Contenu (2026-12-17) : sortes listées depuis ITEM_CONTENT_KIND_DEFS ;
   annonce search-filtre-contenu (sans date, datée à la MEP). `categories` : cases « Chercher dans : » (2026-12-18) et
   catégorie Contenus, annonce search-categorie-contenus (sans date, datée à la MEP).
   Les textes qui énumèrent les catégories (summary, filtres) sont générés par searchCategoriesPhrase (registre
   SEARCH_CATEGORY_REGISTRY, @spok/shared) : ne jamais réécrire la liste à la main. */
import { searchCategoriesPhrase, ITEM_CONTENT_KIND_DEFS } from '@spok/shared';
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';

const elements: HelpElements = {
  terme: {
    title: 'Le terme',
    short: 'Les résultats arrivent dès la première lettre.',
    text: 'Tapez : les résultats arrivent dès la première lettre. Un élément est trouvé par son titre, son texte, mais aussi par le nom de ses fichiers, le début de leur texte (première page d\'un PDF, début d\'un document Word ou d\'un texte), le texte de ses schémas et l\'adresse de ses liens. Entre guillemets, "plan projet" cherche l\'expression exacte.',
    target: '[data-tour="search-input"]',
    side: 'bottom',
    changes: [
      { id: 'search-item-contents', kind: 'evolution', text: 'La recherche trouve aussi un élément par le nom de ses fichiers et l\'adresse de ses liens.', date: '2026-11-11' },
      { id: 'search-file-text', kind: 'evolution', text: 'La recherche trouve aussi un élément par le début du texte de ses fichiers et le texte de ses schémas.', date: '2026-12-17' },
    ],
  },
  mots: {
    title: 'Présence des mots',
    short: 'Choisissez l\'état de chaque mot.',
    text: 'Plusieurs mots : tous sont obligatoires, dans n\'importe quel ordre. Dès le deuxième mot, chacun reçoit sa pastille : cliquez ou touchez-la pour choisir obligatoire, au moins un ou exclu.',
    target: '[data-tour="search-words"]',
    side: 'bottom',
    changes: [{
      id: 'search-mots-presence',
      kind: 'evolution',
      text: 'Tous les mots saisis doivent être présents. Chaque mot peut passer à « au moins un » ou « exclu », et les guillemets cherchent une expression exacte.',
      date: '2026-11-07',
    }],
  },
  portee: {
    title: 'Portée',
    short: 'Où chercher.',
    text: 'Lancée depuis un espace ou une communauté, la recherche s\'y limite. Élargissez avec « Toute la communauté » ou « Partout ».',
    target: '[data-tour="search-scope"]',
    side: 'bottom',
  },
  categories: {
    title: 'Que chercher',
    short: 'Cochez les catégories où chercher.',
    text: 'Après « Chercher dans : », cochez ou décochez chaque catégorie : une case cochée est cherchée, le nombre de résultats s\'affiche sur chacune. Les éléments sont regroupés par communauté et par espace. Contenus : les images, fichiers, liens, schémas et coordonnées eux-mêmes, avec l\'élément qui les porte ; un clic ouvre cet élément. Utilisateurs : connectez-vous pour en chercher. Vous trouvez par leur nom les personnes avec qui vous partagez un espace ou une communauté, ou les membres de la portée choisie ; les adresses e-mail n\'apparaissent pas. Sur téléphone, les catégories défilent sur une ligne.',
    target: '[data-tour="search-types"]',
    side: 'bottom',
    changes: [{
      id: 'search-categorie-contenus',
      kind: 'new',
      text: 'Nouvelle catégorie « Contenus » : la recherche liste aussi les images, fichiers, liens, schémas et coordonnées trouvés, avec l\'élément qui les porte.',
      date: '2026-12-18',
    }],
  },
  suite: {
    title: 'Voir la suite',
    short: 'Tous les résultats d\'une catégorie.',
    text: 'Avec plusieurs catégories, chacune montre ses 10 premiers résultats ; son titre indique combien il y en a en tout (« 10 sur 21 »). Le bouton « Voir les … autres » sous la catégorie n\'affiche plus qu\'elle, page par page. « Toutes les catégories », en haut des résultats, ramène celles que vous aviez choisies.',
    side: 'top',
    changes: [{ id: 'search-voir-suite', kind: 'evolution', text: 'Les résultats au-delà des 10 premiers d\'une catégorie s\'ouvrent par un bouton bien visible, et « Toutes les catégories » ramène ensuite à la recherche complète.', date: '2026-11-18' }],
  },
  filtres: {
    title: 'Filtres',
    short: 'Communauté, espace, type, statut, tag, contenu.',
    text: `Communauté, espace, type, statut, tag, contenu. Contenu : ne garde que les éléments qui portent au moins un contenu de cette sorte (${ITEM_CONTENT_KIND_DEFS.map((k) => k.lowerPlural).join(', ')}). Le tag se choisit avec ou sans espace : les tags de l'espace choisi, sinon ceux utilisés dans la communauté choisie ou dans tous vos espaces. Un filtre d'élément ne garde que les ${searchCategoriesPhrase((c) => c.keptUnderItemFilter)}. Sans terme saisi, choisir un type, un statut, un tag ou un contenu suffit à lancer la recherche : elle liste alors les ${searchCategoriesPhrase((c) => c.listedWithoutWords)} correspondants. Sur téléphone, touchez « Filtres » pour les déplier ; le chiffre indique les filtres actifs.`,
    target: '[data-tour="search-filters"]',
    side: 'bottom',
    changes: [{
      id: 'search-filtres-seuls',
      kind: 'new',
      text: 'Recherchez sans saisir de terme : choisir un type, un statut ou un tag liste les éléments correspondants. Le tag se choisit aussi sans espace.',
      date: '2026-12-10',
    }, {
      id: 'search-filtre-contenu',
      kind: 'new',
      text: 'Nouveau filtre « Contenu » : retrouvez les éléments qui ont une image, un fichier, un lien, un schéma ou une coordonnée, avec ou sans terme saisi.',
      date: '2026-12-17',
    }],
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Recherche',
  route: '/search',
  summary: `Chercher dans tout ce que vous pouvez ouvrir : ${searchCategoriesPhrase()}.`,
  ...derived,
  hints: {
    ...derived.hints,
    wordRequired: 'Obligatoire : seuls les résultats contenant ce mot sont gardés. Cliquez pour passer à « au moins un ».',
    wordAny: 'Au moins un : les résultats doivent contenir au moins un des mots dans cet état. Cliquez pour l\'exclure.',
    wordExcluded: 'Exclu : les résultats contenant ce mot sont écartés. Cliquez pour le rendre obligatoire.',
  },
  fields: {
    words: 'Avec plusieurs mots, vous pourrez choisir pour chacun : obligatoire, au moins un ou exclu. Entre guillemets : expression exacte.',
    wordsChoice: 'Cliquez ou touchez un mot pour changer son état. Obligatoire : il doit être présent. Au moins un : un seul des mots dans cet état suffit. Exclu : il ne doit pas être présent.',
  },
  tour: [
    {
      popover: {
        title: 'Recherche',
        description: 'Tout ce que vous pouvez ouvrir, en une seule recherche.',
      },
    },
    ...elementTourSteps('search', elements),
  ],
};
