/*
 * Critères Types, Statuts et Tags de la barre d'espace (choix multiple, 2026-11-05 ; Tags 2026-11-11) : seule
 * comparaison utilisée par les vues et par SpacePage, à ne pas recopier dans une vue. Un élément correspond s'il a
 * l'un des types cochés ET l'un des statuts cochés ET l'un des tags cochés (règle filter-multi-choice de
 * businessRules.ts). Le statut 'undefined' désigne un élément sans statut ; le tag NO_TAG un élément sans tag.
 * Paramètres : la liste des valeurs cochées (undefined si rien n'est coché) et la valeur de l'élément.
 * Tags : appliqués par SpacePage (filterBySearch en Filtre, searchMatchIds en Aperçu), jamais dans une vue.
 * Assignés et Priorités (2026-12-02) : même principe que les tags (NO_ASSIGNEE « Non assigné », NO_PRIORITY « Sans
 * priorité ») ; libellés des priorités tirés du registre PRIORITY_REGISTRY de @spok/shared.
 * Recherche (matchesSearchText, 2026-12-02) : titre, description, contenus et références externes.
 */

import { NO_PRIORITY } from '@spok/shared';
import { assigneeLabel } from './assignee';
import { stripMarkup } from './bbcode';

/** Valeur du choix « Sans tag » du filtre Tags */
export const NO_TAG = '__none__';
/** Valeur du choix « Non assigné » du filtre Assignés */
export const NO_ASSIGNEE = '__none__';
export { NO_PRIORITY };

type AssigneeFields = { assignedToId?: string | null; assignedTo?: { id?: string; name?: string | null } | null; assignedToName?: string | null };

/** Clé d'assigné d'un élément pour le filtre Assignés : id du compte, « name:<nom> » pour un nom saisi librement,
 *  null si personne n'est assigné. Un même nom libre sur plusieurs éléments donne une seule clé (casse ignorée). */
export function assigneeKey(item: AssigneeFields): string | null {
  if (item.assignedToId) return item.assignedToId;
  const name = item.assignedToName?.trim();
  return name ? `name:${name.toLowerCase()}` : null;
}

/** Assignés proposés au filtre : ceux présents parmi les éléments (comptes et noms libres), triés par nom */
export function assigneeOptions(items: AssigneeFields[]): Array<{ id: string; label: string }> {
  const byKey = new Map<string, string>();
  for (const item of items) {
    const key = assigneeKey(item);
    if (key && !byKey.has(key)) byKey.set(key, assigneeLabel(item) ?? key);
  }
  return [...byKey].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
}

/** L'élément est assigné à l'une des personnes cochées (NO_ASSIGNEE : à personne). Faux si rien n'est coché. */
export function matchesAssignees(keys: string[] | undefined, item: AssigneeFields): boolean {
  if (!keys) return false;
  const key = assigneeKey(item);
  return key ? keys.includes(key) : keys.includes(NO_ASSIGNEE);
}

/** L'élément a l'une des priorités cochées (valeurs '1' à '4' ; NO_PRIORITY : sans priorité). Faux si rien n'est coché. */
export function matchesPriorities(priorities: string[] | undefined, priority: number | null | undefined): boolean {
  if (!priorities) return false;
  return priority == null ? priorities.includes(NO_PRIORITY) : priorities.includes(String(priority));
}

/** Champs lus par la recherche de la barre d'espace */
export type SearchableItem = {
  title: string;
  description?: string | null;
  contents?: Array<{ name?: string | null; url?: string | null; value?: string | null; excerpt?: string | null }> | null;
  externalRefs?: string[] | null;
};

/** Recherche de la barre d'espace (2026-12-02) : titre, description, puis noms, adresses et valeurs des contenus
 *  (fichiers, images, liens, coordonnées, schémas), début du texte des fichiers (excerpt, 2026-12-17) et références
 *  externes — comme la recherche globale (search.ts), sauf le texte des schémas : la liste ne charge pas leur xml.
 *  Les données sécurisées ne figurent jamais dans les contenus listés. query : texte déjà mis en minuscules. */
export function matchesSearchText(query: string, item: SearchableItem): boolean {
  if (!query) return true;
  const has = (s: string | null | undefined) => !!s && s.toLowerCase().includes(query);
  if (has(item.title) || has(stripMarkup(item.description || ''))) return true;
  if (item.contents?.some((c) => has(c.name) || has(c.url) || has(c.value) || has(c.excerpt))) return true;
  return !!item.externalRefs?.some(has);
}

/** L'élément répond à tous les critères posés. Faux si aucun critère n'est posé : rien à mettre en évidence. */
export function matchesCriteria(
  types: string[] | undefined,
  statuses: string[] | undefined,
  type: string | null | undefined,
  status: string | null | undefined,
): boolean {
  if (!types && !statuses) return false;
  return (!types || matchesType(types, type)) && (!statuses || matchesStatus(statuses, status));
}

export function matchesType(types: string[] | undefined, type: string | null | undefined): boolean {
  return !!types && !!type && types.includes(type);
}

export function matchesStatus(statuses: string[] | undefined, status: string | null | undefined): boolean {
  if (!statuses) return false;
  return status ? statuses.includes(status) : statuses.includes('undefined');
}

/** L'élément porte l'un des tags cochés (NO_TAG : il n'en porte aucun). Faux si rien n'est coché. */
export function matchesTags(tagIds: string[] | undefined, itemTags: Array<{ id: string }> | null | undefined): boolean {
  if (!tagIds) return false;
  if (!itemTags || itemTags.length === 0) return tagIds.includes(NO_TAG);
  return itemTags.some((t) => tagIds.includes(t.id));
}
