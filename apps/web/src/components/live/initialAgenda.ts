/*
 * Liste à cocher des éléments d'un espace pour une préparation de séance — logique pure, testée à part.
 * Utilisée par « Préparer la séance » (NewSessionDialog, POST /live-sessions, champ agenda) et l'ajout groupé
 * (AddAgendaItemsDialog, route /agenda/bulk) : même liste, même payload.
 * Toute l'arborescence (demande Thomas 2026-12-04 : on ne pouvait charger que 2 niveaux — premier niveau + « avec ses
 * N sous-éléments » directs) :
 * - buildAgendaChoices : tous les éléments de l'espace, parcours en profondeur (parent puis ses enfants, chacun dans
 *   l'ordre de position), avec depth, parentId et descendantIds. Un élément dont le parent n'est pas dans la liste
 *   est traité comme racine.
 * - defaultSelection : tout coché ; pour l'ajout groupé, les éléments déjà dans la préparation sont décochés (2026-10-28).
 * - toggleChoice : cocher / décocher un élément fait de même pour toute sa descendance.
 * - toAgendaPayload : les cochés, dans l'ordre de l'arbre, un par ligne (plus de includeChildren : chaque niveau est
 *   coché explicitement).
 */
import type { Item } from '@spok/shared';

export interface AgendaChoice {
  id: string;
  title: string;
  parentId: string | null;
  depth: number;
  /** Toute la descendance (tous niveaux), dans l'ordre de l'arbre */
  descendantIds: string[];
}

/** Sélection : id → coché */
export type AgendaSelection = Record<string, boolean>;

export function buildAgendaChoices(items: Pick<Item, 'id' | 'title' | 'parentId' | 'position'>[]): AgendaChoice[] {
  const ids = new Set(items.map((it) => it.id));
  const childrenOf = new Map<string | null, typeof items>();
  for (const it of items) {
    const key = it.parentId && ids.has(it.parentId) ? it.parentId : null;
    const list = childrenOf.get(key) ?? [];
    list.push(it);
    childrenOf.set(key, list);
  }
  for (const list of childrenOf.values()) list.sort((a, b) => a.position - b.position);

  const out: AgendaChoice[] = [];
  const seen = new Set<string>();
  const walk = (parentKey: string | null, depth: number): string[] => {
    const below: string[] = [];
    for (const it of childrenOf.get(parentKey) ?? []) {
      if (seen.has(it.id)) continue; // garde-fou contre un cycle
      seen.add(it.id);
      const choice: AgendaChoice = {
        id: it.id, title: it.title || 'Sans titre', parentId: parentKey, depth, descendantIds: [],
      };
      out.push(choice);
      choice.descendantIds = walk(it.id, depth + 1);
      below.push(it.id, ...choice.descendantIds);
    }
    return below;
  };
  walk(null, 0);
  return out;
}

/** alreadyIds : éléments déjà dans la préparation (ajout groupé) — proposés décochés, les autres cochés. */
export function defaultSelection(choices: AgendaChoice[], alreadyIds?: ReadonlySet<string>): AgendaSelection {
  return Object.fromEntries(choices.map((c) => [c.id, !alreadyIds?.has(c.id)]));
}

/** Coche ou décoche l'élément et toute sa descendance. */
export function toggleChoice(selection: AgendaSelection, choice: AgendaChoice, checked: boolean): AgendaSelection {
  const next = { ...selection, [choice.id]: checked };
  for (const id of choice.descendantIds) next[id] = checked;
  return next;
}

export function toAgendaPayload(choices: AgendaChoice[], selection: AgendaSelection): Array<{ sourceItemId: string }> {
  return choices.filter((c) => selection[c.id]).map((c) => ({ sourceItemId: c.id }));
}
