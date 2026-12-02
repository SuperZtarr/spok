/*
 * Registre des priorités d'un élément (source unique, 2026-12-02) : une entrée par niveau stocké dans Item.priority
 * (1 à 4), avec TOUTES ses propriétés — clé, libellé, libellé court, classes de couleur Tailwind.
 * Tout le reste en est dérivé : PRIORITY_LEVELS (constants/index.ts), PRIORITIES du web (constants/ui.ts), filtre
 * Priorités de la barre d'espace et de la page Tâches, historique d'un élément (API), exports PDF.
 * Ne jamais recopier un libellé de priorité ailleurs : utiliser priorityLabel() ou PRIORITY_REGISTRY.
 * Ordre du registre : de la plus haute à la plus basse (ordre d'affichage des menus).
 */

export const PRIORITY_REGISTRY = [
  { value: 4, key: 'URGENT', label: 'Urgente', shortLabel: 'P1', icon: '🔴', dot: 'bg-red-500',
    border: 'border-red-500', bg: 'bg-red-50', text: 'text-red-600', badge: 'bg-red-100 text-red-800', badgeBorder: 'border-red-300' },
  { value: 3, key: 'HIGH', label: 'Haute', shortLabel: 'P2', icon: '🟠', dot: 'bg-orange-400',
    border: 'border-orange-400', bg: 'bg-orange-50', text: 'text-orange-600', badge: 'bg-orange-100 text-orange-800', badgeBorder: 'border-orange-300' },
  { value: 2, key: 'MEDIUM', label: 'Normale', shortLabel: 'P3', icon: '🔵', dot: 'bg-blue-400',
    border: 'border-blue-400', bg: 'bg-blue-50', text: 'text-blue-600', badge: 'bg-blue-100 text-blue-800', badgeBorder: 'border-blue-300' },
  { value: 1, key: 'LOW', label: 'Basse', shortLabel: 'P4', icon: '⚪', dot: 'bg-gray-300',
    border: 'border-gray-300', bg: 'bg-gray-50', text: 'text-gray-500', badge: 'bg-gray-100 text-gray-600', badgeBorder: 'border-gray-300' },
] as const;

export type PriorityConfig = (typeof PRIORITY_REGISTRY)[number];
export type PriorityValue = PriorityConfig['value'];
export type PriorityKey = PriorityConfig['key'];

/** Bornes des valeurs stockées (validation zod de l'API : routes/items.ts) */
export const PRIORITY_MIN = Math.min(...PRIORITY_REGISTRY.map((p) => p.value));
export const PRIORITY_MAX = Math.max(...PRIORITY_REGISTRY.map((p) => p.value));

/** Valeur du choix « Sans priorité » des filtres Priorités */
export const NO_PRIORITY = 'none';

/** Entrée du registre pour une priorité stockée (null si absente ou hors registre) */
export function getPriority(priority: number | null | undefined): PriorityConfig | null {
  return PRIORITY_REGISTRY.find((p) => p.value === priority) ?? null;
}

/** Libellé d'une priorité stockée ; P<n> pour une valeur hors registre ; null si pas de priorité */
export function priorityLabel(priority: number | null | undefined): string | null {
  if (priority == null) return null;
  return getPriority(priority)?.label ?? `P${priority}`;
}
