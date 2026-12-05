/*
 * Couleurs des familles de boutons (décision Thomas 2026-12-04) — SOURCE UNIQUE : repérer d'un coup d'œil, dans
 * toutes les vues, les boutons qui ajoutent des éléments (bleu) et ceux qui réorganisent leur disposition ou recadrent
 * l'affichage — Réorganiser, Réordonner, Tout voir (violet).
 * - ACTION_COLOR[famille] : couleurs seules (fond, texte, survol), à combiner avec la forme du bouton de l'appelant
 *   (ex. le composant Button, une barre #view-header) ;
 * - ACTION_BUTTON_CLASS[famille] : bouton de barre complet (forme + couleur), celui de « Nouveau » / « Modèle » ;
 * - ACTION_ICON_COLOR[famille] : icône seule colorée (menus contextuels, boutons icône sur un nœud).
 * Règles : ne jamais recopier ces classes dans un composant (test actionColors.test.ts) ; les boutons d'ORDRE
 * d'affichage (Position / A→Z) ne sont pas une réorganisation et restent gris (décision Thomas 2026-12-04).
 * Nouvelle famille : l'ajouter ici, avec son libellé, puis l'annoncer.
 */

export type ActionFamily = 'add' | 'reorganize';

export const ACTION_FAMILIES: Record<ActionFamily, { label: string; color: string }> = {
  add: { label: 'Ajout d\'éléments', color: 'bleu' },
  reorganize: { label: 'Réorganisation et cadrage de l\'affichage', color: 'violet' },
};

export const ACTION_COLOR: Record<ActionFamily, string> = {
  add: 'bg-blue-600 text-white border-transparent shadow-sm hover:bg-blue-700 hover:text-white',
  reorganize: 'bg-violet-600 text-white border-transparent shadow-sm hover:bg-violet-700 hover:text-white',
};

const BAR_BUTTON_SHAPE = 'inline-flex items-center gap-1 h-7 px-2.5 rounded text-xs font-semibold transition-colors flex-shrink-0 disabled:opacity-50';

export const ACTION_BUTTON_CLASS: Record<ActionFamily, string> = {
  add: `${BAR_BUTTON_SHAPE} ${ACTION_COLOR.add}`,
  reorganize: `${BAR_BUTTON_SHAPE} ${ACTION_COLOR.reorganize}`,
};

/** Élément réservé à l'administration (ex. vue d'accès « admin » dans « Toutes les vues ») : texte rouge, la couleur du
 *  bouton « Administration » de l'en-tête quand le mode admin est actif (décision Thomas 2026-12-04). */
export const ADMIN_ONLY_COLOR = 'text-red-700 dark:text-red-400';

/** Bouton Enregistrer (famille orange « enregistrer / modifié non enregistré », skill spok-dev § 1 ter) : couleurs
 *  seules, à combiner avec la forme du bouton. Mêmes valeurs que le bouton principal du pied d'ItemEditModal
 *  (encore écrit en dur là-bas, à brancher ici). Utilisé par CoverPositionEditor. */
export const SAVE_COLOR = 'bg-orange-500 text-white hover:bg-orange-600';

export const ACTION_ICON_COLOR: Record<ActionFamily, string> = {
  add: 'text-blue-600 dark:text-blue-400',
  reorganize: 'text-violet-600 dark:text-violet-400',
};
