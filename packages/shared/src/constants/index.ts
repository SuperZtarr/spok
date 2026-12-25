/* Constantes partagées : types d'espaces, types de relations, alias.
   Types d'élément : ITEM_TYPES et tout le reste viennent du registre typeRegistry.ts (source unique, 2026-11-08).
   Statuts : référentiels (defaultReferentiels.ts) ; leur sens par catégorie (statusCategory.ts) — plus de liste de statuts ici.
   Catégories de la recherche avancée : searchCategories.ts (registre, 2026-11-18).
   Champs exportables (CSV, Excel, PDF données) : exportFields.ts (registre, 2026-11-18).
   Export brut réimportable (JSON, XML) : rawExport.ts (registre du format, 2026-11-27).
   Priorités : priorityRegistry.ts (registre, 2026-12-02) — PRIORITY_LEVELS en est dérivé.
   Actions IA (résumé d'espace par Gemini) : aiActions.ts (registre, 2026-12-02).
   Agendas externes (« Ajouter à mon agenda ») : calendarProviders.ts (registre, 2026-12-25).
   Cadrage des couvertures (bornes du zoom, format du bandeau) : cover.ts (2026-12-04). */
export { ITEM_TYPES } from './typeRegistry.js';
import { PRIORITY_REGISTRY, type PriorityConfig } from './priorityRegistry.js';
export * from './priorityRegistry.js';

export const SPACE_TYPES = ['PERSONAL', 'GROUP'] as const;

export const ROLES = ['OWNER', 'MEMBER'] as const;

export const GLOBAL_ROLES = ['USER', 'ADMIN'] as const;

// La hiérarchie passe par Item.parentId — pas de type de relation « parent » (retiré le 2026-10-16).
export const RELATION_TYPES = ['blocks', 'relates', 'implements', 'drives'] as const;

// Priorités : registre priorityRegistry.ts (source unique, 2026-12-02) ; PRIORITY_LEVELS en est dérivé
export const PRIORITY_LEVELS = Object.fromEntries(PRIORITY_REGISTRY.map((p) => [p.key, p.value])) as {
  readonly [P in PriorityConfig as P['key']]: P['value'];
};

export const DEFAULT_PAGE_SIZE = 20;

export const MAX_PAGE_SIZE = 100;

export * from './defaultReferentiels.js';
export * from './statusCategory.js';
export * from './spaceTemplates.js';
export * from './retiredTypes.js';
export * from './viewRegistry.js';
export * from './modeRegistry.js';
export * from './externalRefs.js';
export * from './searchCategories.js';
export * from './exportFields.js';
export * from './volumetry.js';
export * from './adminStats.js';
export * from './notificationTypes.js';
export * from './storageTrash.js';
export * from './calendarProviders.js';
export {
  ITEM_TYPE_REGISTRY, DEFAULT_ITEM_TYPE, getItemTypeDef, isItemType, itemTypesWhere, isComposedType, typeHasStatus, isCanvasType, canvasGrouping, concretizeTargetTypes,
} from './typeRegistry.js';
export type { ItemTypeDefinition, TypeHue } from './typeRegistry.js';
export * from './menuDefaults.js';
export type { MenuOverride } from '../types/menuItem.js';
export * from './itemContentKinds.js';
export * from './rawExport.js';
export * from './aiActions.js';
export * from './cover.js';
