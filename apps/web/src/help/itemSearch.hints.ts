/* Infobulles et libellés d'aide de la recherche d'éléments avec portée (ItemSearchPicker) : ajout à la préparation d'une
   séance, Présenter, relations de la fiche ; et de la modale commune d'ajout AddItemsDialog (ADD_ITEMS_HINTS : séance,
   Process, Article — 2026-12-10). Textes d'aide utilisateur : à modifier ici, pas dans le composant. */
export const ITEM_SEARCH_HINTS = {
  space: 'Cherche dans cet espace et ses sous-espaces.',
  community: 'Cherche dans tous les espaces de la communauté que vous pouvez lire.',
  all: 'Cherche dans tous les espaces que vous pouvez lire.',
  rights: 'Seuls les éléments que vous avez le droit de lire apparaissent.',
};

/** Modale commune d'ajout (AddItemsDialog) : textes par défaut, l'appelant peut préciser browseIntro. */
export const ADD_ITEMS_HINTS = {
  browseIntro: "Ou cochez parmi les éléments d'un espace, à tous les niveaux (la flèche déplie les sous-éléments ; cocher un élément coche tous ses sous-éléments) : choisissez la communauté, puis l'espace.",
  community: 'Communauté des espaces proposés (ou vos espaces personnels).',
  space: 'Espace dont les éléments sont proposés, en arborescence.',
  emptySpace: 'Cet espace ne contient aucun élément.',
  addChecked: "Ajoute les éléments cochés, dans l'ordre de l'arbre.",
};
