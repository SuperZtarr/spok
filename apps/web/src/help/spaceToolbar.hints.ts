/* Infobulles de la barre d'outils d'un espace (SpaceToolbar : #global-toolbar), lues par HelpHint — y compris les
   commandes rendues par des composants partagés de la barre : Séances (ParentSessionsButton), Résumer avec l'IA
   (AiSummaryButton) et Exporter
   (ExportDropdownButton, en-tête de chaque vue). Textes d'aide utilisateur : à modifier ici (avec Thomas), pas dans
   les composants. Une clé par commande. Les commandes principales reprennent le texte court de leur élément
   (spaceToolbar.elements.ts) ; ici ne s'écrivent que les détails propres au survol (options d'un menu, effacer…). */
import { SPACE_TOOLBAR_ELEMENTS as E } from './spaceToolbar.elements';

export const SPACE_TOOLBAR_HINTS = {
  orderManual: 'Ordre manuel : celui que vous avez fixé en glissant les éléments.',
  orderAlphaFlat: 'Tri alphabétique de tous les éléments, sans tenir compte des parents.',
  orderAlphaTree: 'Tri alphabétique à l\'intérieur de chaque parent : l\'arborescence est conservée.',
  filter: E.filtre.short,
  filterType: 'N\'afficher que les types cochés. Vous pouvez en cocher plusieurs.',
  filterStatus: 'N\'afficher que les statuts cochés. Vous pouvez en cocher plusieurs.',
  filterTag: 'N\'afficher que les éléments qui portent l\'un des tags cochés. « Sans tag » : les éléments qui n\'en ont aucun. Vous pouvez en cocher plusieurs.',
  filterPriority: 'N\'afficher que les éléments des priorités cochées. « Sans priorité » : ceux qui n\'en ont pas. Vous pouvez en cocher plusieurs.',
  filterAssignee: 'N\'afficher que les éléments assignés aux personnes cochées (membres ou noms saisis). « Non assigné » : ceux qui ne le sont à personne. Vous pouvez en cocher plusieurs.',
  highlight: E.apercu.short,
  highlightPriority: 'Mettre en évidence les éléments des priorités cochées (« Sans priorité » : ceux qui n\'en ont pas). Vous pouvez en cocher plusieurs.',
  highlightAssignee: 'Mettre en évidence les éléments assignés aux personnes cochées (« Non assigné » : ceux qui ne le sont à personne). Vous pouvez en cocher plusieurs.',
  highlightType: 'Mettre en évidence les types cochés. Vous pouvez en cocher plusieurs.',
  highlightStatus: 'Mettre en évidence les statuts cochés. Vous pouvez en cocher plusieurs.',
  highlightTag: 'Mettre en évidence les éléments qui portent l\'un des tags cochés (« Sans tag » : ceux qui n\'en ont aucun). Vous pouvez en cocher plusieurs.',
  clearSearch: 'Effacer la recherche',
  clearFilters: 'Effacer le filtre : retire tous les critères cochés et le texte recherché. Tous les éléments réapparaissent.',
  clearHighlight: 'Effacer l\'aperçu : retire tous les critères cochés et le texte recherché. Plus aucun élément n\'est estompé.',
  count: E.compteur.short,
  mobileFilters: 'Afficher le filtre ou l\'aperçu de la vue',
  insertTemplate: E.modele.short,
  history: E.historique.short,
  ai: E.ia.short,
  settings: E.parametres.short,
  expandAll: 'Tout étendre : déplie toutes les branches d\'un coup.',
  collapseAll: 'Tout réduire : replie toutes les branches, seuls les éléments de premier niveau restent visibles.',
  newItem: E.nouveau.short,
  sessions: E.seances.short,
  dismissImport: 'Fermer le bilan de l\'import',
  export: E.exporter.short,
  rawData: 'Données brutes : l\'espace et ses sous-espaces que vous pouvez lire, en un fichier réimportable (éléments, hiérarchie, relations, tags, contenus, contributions ; jamais les données sécurisées). Les filtres de la vue ne s\'appliquent pas. Rien n\'est modifié dans l\'espace.',
  presentation: E.presentation.short,
  modeFavorites: 'Vues favorites de ce mode. Changez de mode avec les boutons de l\'en-tête : seuls les favoris changent, toutes les vues restent dans « Toutes les vues ».',
  allViews: E.toutesVues.short,
  allViewsEmpty: 'Aucune vue ne correspond à cette recherche.',
  outsideFavorites: 'vue hors favoris, affichée tant qu\'elle est ouverte',
  wideScreenOnly: 'Écran plus large nécessaire',
  defaultView: 'vue par défaut de l\'espace',
} satisfies Record<string, string>;
