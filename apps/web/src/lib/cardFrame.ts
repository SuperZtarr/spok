/*
 * Cadre d'une vignette d'élément — règle commune (décision Thomas 2026-12-04, d'abord écrite pour les vues en colonnes le
 * 2026-12-02, cmx5yze4g) : contour coloré selon la priorité (registre PRIORITIES : rouge P1, orange P2, bleu P3, gris P4),
 * bordure fine sans priorité ; fond teinté selon la couleur du statut (référentiels de l'espace), fond de carte sans statut.
 * Utilisée par Kanban, Types, Assignations, Priorités, Tags et les étiquettes de la Loupe. Ne pas recréer ces couleurs
 * dans une vue. Les teintes sont en littéraux ici (Tailwind ne génère que les classes présentes dans apps/web/src) ;
 * une teinte par couleur de BORDER_COLOR_OPTIONS (test components/views/kanbanBoard.test.ts).
 */
import { DEFAULT_REFERENTIELS } from '@spok/shared';
import { getPriorityConfig } from '../constants/ui';

/** Teinte de fond d'une carte, par couleur de la palette des référentiels (BORDER_COLOR_OPTIONS / BADGE_COLOR_OPTIONS). */
export const STATUS_TINTS: Record<string, string> = {
  gray: 'bg-gray-50 dark:bg-gray-900/40',
  slate: 'bg-slate-50 dark:bg-slate-900/40',
  blue: 'bg-blue-50 dark:bg-blue-950/30',
  green: 'bg-green-50 dark:bg-green-950/30',
  red: 'bg-red-50 dark:bg-red-950/30',
  yellow: 'bg-yellow-50 dark:bg-yellow-950/30',
  purple: 'bg-purple-50 dark:bg-purple-950/30',
  orange: 'bg-orange-50 dark:bg-orange-950/30',
  pink: 'bg-pink-50 dark:bg-pink-950/30',
  cyan: 'bg-cyan-50 dark:bg-cyan-950/30',
  amber: 'bg-amber-50 dark:bg-amber-950/30',
  indigo: 'bg-indigo-50 dark:bg-indigo-950/30',
  emerald: 'bg-emerald-50 dark:bg-emerald-950/30',
  sky: 'bg-sky-50 dark:bg-sky-950/30',
};

/** Teinte d'un statut, lue dans sa classe de badge (« bg-yellow-100 text-yellow-800 » → teinte jaune) ; null sinon. */
export function statusTint(statusColor: string | null | undefined): string | null {
  const family = statusColor?.match(/(?:^|\s)bg-([a-z]+)-\d+/)?.[1];
  return (family && STATUS_TINTS[family]) || null;
}

/** Classe de badge du statut d'un élément dans une liste de statuts (référentiels de l'espace, sinon par défaut). */
export function statusColorOf(status: string | null | undefined, statuses: { id: string; color?: string }[] = DEFAULT_REFERENTIELS.statuses): string | null {
  if (!status || status === 'undefined') return null;
  return statuses.find((s) => s.id === status)?.color ?? null;
}

/**
 * Classes du cadre d'une carte : fond teinté selon la couleur du statut (sinon bg-card), contour selon la priorité
 * (sinon bordure fine). `statusColor` : classe de badge du statut de l'élément (statusColorOf).
 */
export function cardFrameClass(item: { priority?: number | null }, statusColor?: string | null): string {
  const tint = statusTint(statusColor) ?? 'bg-card';
  const priority = getPriorityConfig(item.priority);
  return `${tint} ${priority ? `border-2 ${priority.color}` : 'border'}`;
}
