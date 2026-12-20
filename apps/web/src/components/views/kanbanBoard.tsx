/* Règles communes aux vues en colonnes « façon kanban » (Kanban, Types, Assignations, Priorités, Tags) — 2026-12-02,
 * signalements cmx5zbgfx (barre horizontale), cmx5zc99e (colonnes vides), cmx5zkzzq (largeur), cmx5yze4g (vignettes).
 * - KANBAN_COLUMN_CLASS : largeur d'une colonne (au moins 16rem, s'élargit pour remplir la place, au plus 26rem).
 *   Le tableau qui les contient est borné en hauteur (flex-1 min-h-0) et porte overflow-x-auto : la barre horizontale
 *   reste en bas de la vue, chaque colonne défile verticalement. Ne pas remettre de flex-1 min-w-[180px] par vue.
 * - useHideEmptyColumns(view) + HideEmptyColumnsToggle : interrupteur « Colonnes vides » (ViewToggle, activé =
 *   affichées ; l'état mémorisé reste « masquer »), retenu par vue dans ce navigateur. Masquées par défaut (demande
 *   Thomas 2026-12-20) : seul un choix explicite « afficher » ('0') les montre. visibleColumns() : une colonne est masquée si elle est vide dans toutes les sections (espaces portails) ;
 *   pendant un glisser-déposer toutes réapparaissent (on doit pouvoir déposer dans une colonne vide).
 *   La case est posée par chaque vue dans un conteneur data-help-zone littéral (help/coverage.test.ts).
 * - kanbanCollision : colonne visée = celle SOUS LE POINTEUR (pointerWithin) ; pointeur entre deux colonnes → celle que
 *   touche la carte (rectIntersection). Bug cmx9b19tx (2026-12-04) : closestCenter visait le centre de la carte
 *   fantôme, ~90 px à droite du pointeur (poignée à gauche) → la colonne voisine s'allumait. Ne pas revenir à closestCenter.
 * - Carte fantôme (DragOverlay) : sans largeur fixe, elle prend celle de la carte saisie et reste sous le pointeur.
 * - Cadre des cartes (contour = priorité, fond = statut) : règle commune des vignettes, dans lib/cardFrame.ts depuis le
 *   2026-12-04 (partagée avec la Loupe).
 */
import { useCallback, useState } from 'react';
import { Columns3 } from 'lucide-react';
import { pointerWithin, rectIntersection, type CollisionDetection } from '@dnd-kit/core';
import { ViewToggle } from '../ui/ViewToggle';

/** Largeur d'une colonne : 16rem minimum, partage la place libre, 26rem maximum. min-w-0 : un long titre ne
 * l'élargit pas ; le rang qui les porte ne doit pas avoir min-w-min (même effet). */
export const KANBAN_COLUMN_CLASS = 'flex-[1_0_16rem] min-w-0 max-w-[26rem]';

/** Colonne visée pendant un glisser-déposer : celle sous le pointeur ; entre deux colonnes, celle que touche la carte. */
export const kanbanCollision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

/** Vues qui portent la case « Masquer les colonnes vides » (clé de mémorisation). */
export type KanbanLikeView = 'kanban' | 'types' | 'members' | 'priority' | 'tags';

const storageKey = (view: KanbanLikeView) => `spok:hide-empty-columns:${view}`;

/** Case « Masquer les colonnes vides » retenue par vue (localStorage) ; masquées tant que rien n'a été choisi. */
export function useHideEmptyColumns(view: KanbanLikeView): [boolean, (value: boolean) => void] {
  const [hide, setHide] = useState(() => {
    try { return localStorage.getItem(storageKey(view)) !== '0'; } catch { return true; }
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

/** Interrupteur « Colonnes vides » de la barre de la vue (ViewToggle, présentation commune des options oui / non,
 *  2026-12-04). `checked` / `onChange` portent l'état MASQUER (mémorisé tel quel) ; l'interrupteur affiche l'inverse,
 *  activé = colonnes vides affichées (libellé toujours positif). `hint` : rappel fonctionnel de la fiche d'aide. */
export function HideEmptyColumnsToggle({ checked, onChange, hint, label = 'Colonnes vides' }: {
  checked: boolean; onChange: (value: boolean) => void; hint?: string; label?: string;
}) {
  return <ViewToggle checked={!checked} onChange={(show) => onChange(!show)} label={label} icon={Columns3} hint={hint} />;
}

