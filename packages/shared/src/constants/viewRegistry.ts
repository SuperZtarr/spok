/*
 * Registre central des vues d'espace (id, libellé, icône, catégorie, ordre, niveau d'accès, masquage mobile).
 * Source unique : toute liste de vues se dérive d'ici (MOBILE_HIDDEN_VIEWS, catégories…), jamais de copie dans une page.
 * `access` contrôle la visibilité via useMenuItems (public < user < admin) — ne pas confondre avec
 * les modes d'interface (forum/projet/loisirs/tous, cf. stores/interfaceMode.ts) qui choisissent seulement les vues
 * favorites affichées en boutons directs (SpaceToolbar, MODE_PRIMARY_VIEWS) ; aucune vue n'est masquée par un mode.
 * Un visiteur non connecté a les mêmes vues qu'un connecté (décision Thomas 2026-11-06) : seul 'admin' reste réservé.
 * Surcharges possibles dans /admin/views (AppConfig menu_overrides), qui priment sur ce registre.
 * `mobileHidden` : bouton de vue masqué sous 640 px dans la barre de vues (SpaceViewSelector), grisé dans « Toutes les vues ».
 * bugs retirée le 2026-11-11 (remplacée par le filtre Tags et la vue Tags) : une vue absente du registre ouvre la
 * Liste (apps/web/src/lib/spaceDefaultView.ts, knownViewOr).
 * Catégories (réorganisation 2026-11-13, une seule taxonomie) : Contenus (lire, échanger, médias), Organisation
 * (classer), Suivi (avancement), Planification (temps, enchaînements), Exploration (relations). Libellés et ordre des
 * catégories : SPACE_VIEW_SECTIONS (menuDefaults.ts), seule liste des catégories — ne jamais la recopier dans le web.
 * « Todo » renommée « À faire » et Documents en icône Paperclip (distincte de Texte) le 2026-11-13.
 * ViewId (2026-11-13, centralisation des référentiels) : type des identifiants dérivé du registre — le web
 * (stores/viewMode.ts, ViewMode) l'utilise au lieu d'une union écrite à la main. Ajouter une vue = une entrée ici.
 * Catégorie « Par type » (demande Thomas 2026-11-27) : les vues qui montrent une seule sorte d'élément ou de
 * contenu, ou les rangent par type, auparavant éparpillées. Le même jour, toutes les catégories ont été réalignées
 * sur la carte mentale de Thomas (espace « les menus et vues ») : Liste et Arborescence en Contenus, Carte mentale /
 * PERT / Tags en Organisation, À faire / Kanban / Priorités en Planification. Deuxième passe (même jour) : Suivi supprimée, ses vues admin
 * réparties (Assignations → Organisation, Flux cumulatif et Heatmap → Planification, Burndown → Exploration).
 * Catégorie « Par contenu » (bycontent, demande Thomas 2026-12-20) : Images, Documents et Liens, sortis de « Par type »
 * (nature de l'élément) parce qu'ils montrent ce que les éléments portent ; « Contenus » (id content) renommée « Lecture ».
 * Vue process libellée « Process et schémas » (demande Thomas 2026-12-20) : elle liste les deux types ; id inchangé.
 * Rangement par usage (2026-12-20) : « Colonnes » (boards) réunit les vues où l'on glisse d'une colonne à l'autre,
 * « Suivi » (tracking) revient pour l'avancement, « Planification » ne garde que les dates, « Exploration » les liens ;
 * « Par type » et « Organisation » supprimées. Ce rangement prime sur ceux décrits plus haut (2026-11-13, 2026-11-27).
 * Accès repris du tag « admin » de la carte (2026-11-27) : Graphe et Treemap passent admin, Bulles et Assignations
 * public ; Tableau croisé (absent de la carte) public à la demande de Thomas.
 */
export type ViewCategoryId = 'content' | 'bycontent' | 'boards' | 'planning' | 'tracking' | 'exploration';

export interface ViewDefinition {
  id: string;
  label: string;
  icon: string;
  category: ViewCategoryId;
  order: number; // within-category
  visible: boolean;
  access: 'public' | 'user' | 'admin';
  mobileHidden?: boolean;
  /** Vue structurante : repérée par un fond gris dans « Toutes les vues » (demande Thomas 2026-12-20) */
  structuring?: boolean;
}

const VIEW_DEFINITIONS = [
  // Rangement par usage (2026-12-20, proposé à Thomas et validé) : remplace celui de la carte « les menus et vues »
  // ── Lecture : lire, échanger, parcourir ──
  { id: 'thread',     label: 'Discussions',    icon: 'MessageSquare', category: 'content',       order: 0, visible: true, access: 'public' },
  { id: 'text',       label: 'Texte',          icon: 'FileText',      category: 'content',       order: 1, visible: true, access: 'public' },
  { id: 'articles',   label: 'Articles',       icon: 'Newspaper',     category: 'content',       order: 2, visible: true, access: 'public' },
  { id: 'recent',     label: 'Récents',        icon: 'Clock',         category: 'content',       order: 3, visible: true, access: 'public' },
  { id: 'list',       label: 'Liste',          icon: 'List',          category: 'content',       order: 4, visible: true, access: 'public', structuring: true },
  { id: 'tree',       label: 'Arborescence',   icon: 'GitBranch',     category: 'content',       order: 5, visible: true, access: 'public' },

  // ── Par contenu : ce que portent les éléments, quel que soit leur type ──
  // Contenus (2026-12-20, demande Thomas) : toutes les sortes réunies (ContentsView)
  { id: 'contents',   label: 'Contenus',       icon: 'Files',         category: 'bycontent',     order: 0, visible: true, access: 'public' },
  { id: 'images',     label: 'Images',         icon: 'Image',         category: 'bycontent',     order: 1, visible: true, access: 'public' },
  { id: 'documents',  label: 'Documents',      icon: 'Paperclip',     category: 'bycontent',     order: 2, visible: true, access: 'public' },
  { id: 'links',      label: 'Liens',          icon: 'ExternalLink',  category: 'bycontent',     order: 3, visible: true, access: 'public' },

  // ── Colonnes : classer en glissant d'une colonne à l'autre ──
  { id: 'kanban',     label: 'Kanban',         icon: 'Columns3',      category: 'boards',        order: 0, visible: true, access: 'public', mobileHidden: true, structuring: true },
  { id: 'priority',   label: 'Priorités',      icon: 'Flame',         category: 'boards',        order: 1, visible: true, access: 'public', structuring: true },
  { id: 'members',    label: 'Assignations',   icon: 'Users',         category: 'boards',        order: 2, visible: true, access: 'public', mobileHidden: true, structuring: true },
  { id: 'tags',       label: 'Tags',           icon: 'Tags',          category: 'boards',        order: 3, visible: true, access: 'public', mobileHidden: true, structuring: true },
  { id: 'types',      label: 'Types',          icon: 'LayoutGrid',    category: 'boards',        order: 4, visible: true, access: 'public', mobileHidden: true, structuring: true },

  // ── Planification : placer dans le temps ──
  { id: 'timeline',   label: 'Gantt',          icon: 'GanttChart',    category: 'planning',      order: 0, visible: true, access: 'public', mobileHidden: true, structuring: true },
  { id: 'pert',       label: 'PERT',           icon: 'GitMerge',      category: 'planning',      order: 1, visible: true, access: 'public' },
  { id: 'calendar',   label: 'Calendrier',     icon: 'Calendar',      category: 'planning',      order: 2, visible: true, access: 'public' },
  { id: 'planning',   label: 'Planning',       icon: 'CalendarCheck', category: 'planning',      order: 3, visible: true, access: 'public', mobileHidden: true },
  // Frise chronologique (2026-12-18, évolution cmxls0txg01297jqtbzywll4m) : vue distincte du Gantt, lecture seule
  { id: 'chronology', label: 'Frise',          icon: 'Milestone',     category: 'planning',      order: 4, visible: true, access: 'public' },

  // ── Suivi : savoir où on en est ──
  // Vue d'ensemble d'un espace (2026-12-18, demande Thomas) : synthèse lecture seule (tâches, pilotage, contenu).
  // Libellé « Vue d'ensemble » et non « Tableau de bord » : nom de la page personnelle (test menuRegistry, choix Thomas).
  // Id 'spaceDashboard' et non 'dashboard' : la clé de menu d'une vue est son id, et 'dashboard' est la page personnelle.
  { id: 'spaceDashboard', label: "Vue d'ensemble", icon: 'LayoutDashboard', category: 'tracking',      order: 0, visible: true, access: 'public', structuring: true },
  { id: 'todo',       label: 'À faire',        icon: 'CheckSquare',   category: 'tracking',      order: 1, visible: true, access: 'public' },
  { id: 'crossTable', label: 'Tableau croisé', icon: 'Table2',        category: 'tracking',      order: 2, visible: true, access: 'public', mobileHidden: true }, // public depuis le 2026-11-27
  { id: 'cfd',        label: 'Flux cumulatif', icon: 'Layers',        category: 'tracking',      order: 3, visible: true, access: 'admin', mobileHidden: true },
  { id: 'heatmap',    label: 'Heatmap',        icon: 'Grid3x3',       category: 'tracking',      order: 4, visible: true, access: 'admin', mobileHidden: true },
  { id: 'burndown',   label: 'Burndown',      icon: 'TrendingDown', category: 'tracking',      order: 5, visible: true, access: 'admin', mobileHidden: true },

  // ── Exploration : voir les liens (vues publiques d'abord) ──
  { id: 'mindmap',    label: 'Carte mentale',  icon: 'Share2',        category: 'exploration',   order: 0, visible: true, access: 'public', structuring: true },
  { id: 'process',    label: 'Process et schémas', icon: 'Workflow',      category: 'exploration',   order: 1, visible: true, access: 'public', mobileHidden: true },
  { id: 'loupe',      label: 'Loupe',         icon: 'ZoomIn',     category: 'exploration',   order: 2, visible: true, access: 'public', mobileHidden: true },
  { id: 'bubble',     label: 'Bulles',        icon: 'Circle',     category: 'exploration',   order: 3, visible: true, access: 'public', mobileHidden: true },
  { id: 'graph',      label: 'Graphe',        icon: 'Network',    category: 'exploration',   order: 4, visible: true, access: 'admin', mobileHidden: true },
  { id: 'sunburst',   label: 'Sunburst',      icon: 'CircleDot',  category: 'exploration',   order: 5, visible: true, access: 'admin', mobileHidden: true },
  { id: 'relations',  label: 'Relations',     icon: 'Waypoints',  category: 'exploration',   order: 6, visible: true, access: 'admin', mobileHidden: true },
  { id: 'radialTree', label: 'Arbre radial',  icon: 'Orbit',      category: 'exploration',   order: 7, visible: true, access: 'admin', mobileHidden: true },
  { id: 'treemap',    label: 'Treemap',       icon: 'SquareStack',category: 'exploration',   order: 8, visible: true, access: 'admin', mobileHidden: true },
  { id: 'chord',      label: 'Chord',         icon: 'Disc',       category: 'exploration',   order: 9, visible: true, access: 'admin', mobileHidden: true },
  { id: 'ego',        label: 'Réseau ego',    icon: 'Focus',      category: 'exploration',   order: 10, visible: true, access: 'admin', mobileHidden: true },
] as const satisfies readonly ViewDefinition[];

/** Identifiant d'une vue d'espace, dérivé du registre (le ViewMode du web en est un alias — jamais d'union à la main). */
export type ViewId = (typeof VIEW_DEFINITIONS)[number]['id'];

export const VIEW_REGISTRY: readonly ViewDefinition[] = VIEW_DEFINITIONS;

/** Vues structurantes (fond gris dans « Toutes les vues »), dérivées du registre. */
export const STRUCTURING_VIEWS: ReadonlySet<string> = new Set(VIEW_REGISTRY.filter((v) => v.structuring).map((v) => v.id));

/** Vues dont le bouton est masqué sur mobile, dérivées du registre. */
export const MOBILE_HIDDEN_VIEWS: ReadonlySet<string> = new Set(VIEW_REGISTRY.filter((v) => v.mobileHidden).map((v) => v.id));
