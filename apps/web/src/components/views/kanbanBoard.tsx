/* Règles communes aux vues en colonnes « façon kanban » (Kanban, Types, Assignations, Priorités, Tags) — 2026-12-02,
 * signalements cmx5zbgfx (barre horizontale), cmx5zc99e (colonnes vides), cmx5zkzzq (largeur), cmx5yze4g (vignettes).
 * - KANBAN_COLUMN_CLASS : largeur d'une colonne (au moins 16rem, s'élargit pour remplir la place, au plus 26rem).
 *   Le tableau qui les contient est borné en hauteur (flex-1 min-h-0) et porte overflow-x-auto : la barre horizontale
 *   reste en bas de la vue, chaque colonne défile verticalement. Ne pas remettre de flex-1 min-w-[180px] par vue.
 * - useHideEmptyColumns(view) + HideEmptyColumnsToggle : case « Masquer les colonnes vides », retenue par vue dans ce
 *   navigateur. visibleColumns() : une colonne est masquée si elle est vide dans toutes les sections (espaces portails) ;
 *   pendant un glisser-déposer toutes réapparaissent (on doit pouvoir déposer dans une colonne vide).
 *   La case est posée par chaque vue dans un conteneur data-help-zone littéral (help/coverage.test.ts).
 * - cardFrameClass(item, statusColor) : cadre d'une carte — contour coloré selon la priorité (PRIORITIES), fond teinté
 *   selon la couleur du statut (référentiels). Les teintes sont écrites en littéraux ici (Tailwind ne génère que les
 *   classes présentes dans apps/web/src) ; une teinte par couleur de BORDER_COLOR_OPTIONS (test de cohérence).
 */
import { useCallback, useState } from 'react';
import { DEFAULT_REFERENTIELS } from '@spok/shared';
import { getPriorityConfig } from '../../constants/ui';
import { HelpHint } from '../../help/HelpHint';

/** Largeur d'une colonne : 16rem minimum, partage la place libre, 26rem maximum. min-w-0 : un long titre ne
 * l'élargit pas ; le rang qui les porte ne doit pas avoir min-w-min (même effet). */
export const KANBAN_COLUMN_CLASS = 'flex-[1_0_16rem] min-w-0 max-w-[26rem]';

/** Vues qui portent la case « Masquer les colonnes vides » (clé de mémorisation). */
export type KanbanLikeView = 'kanban' | 'types' | 'members' | 'priority' | 'tags';

const storageKey = (view: KanbanLikeView) => `spok:hide-empty-columns:${view}`;

/** Case « Masquer les colonnes vides » retenue par vue (localStorage). */
export function useHideEmptyColumns(view: KanbanLikeView): [boolean, (value: boolean) => void] {
  const [hide, setHide] = useState(() => {
    try { return localStorage.getItem(storageKey(view)) === '1'; } catch { return false; }
  });
  const update = useCallback((value: boolean) => {
    setHide(value);
    try { localStorage.setItem(storageKey(view), value ? '1' : '0'); } catch { /* stockage indisponible : non retenu */ }
  }, [view]);
  return [hide, update];
}

/**
 * Colonnes à afficher : toutes, ou seulement celles qui ont au moins un élément quand `hide` est vrai.
 * `count(column)` = nombre d'éléments de la colonne, toutes sections confondues. `dragging` : tout afficher.
 * `keep(column)` : colonne toujours affichée (ex. « Sans tag »).
 */
export function visibleColumns<T>(columns: T[], count: (column: T) => number, hide: boolean, dragging = false, keep?: (column: T) => boolean): T[] {
  if (!hide || dragging) return columns;
  return columns.filter((column) => keep?.(column) || count(column) > 0);
}

/** Case à cocher de la barre de la vue. `hint` : rappel fonctionnel de la fiche d'aide. */
export function HideEmptyColumnsToggle({ checked, onChange, hint, label = 'Masquer les colonnes vides' }: {
  checked: boolean; onChange: (value: boolean) => void; hint?: string; label?: string;
}) {
  return (
    <HelpHint text={hint}>
      <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-3.5 h-3.5" />
        {label}
      </label>
    </HelpHint>
  );
}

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
