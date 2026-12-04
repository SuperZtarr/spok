/*
 * Champs modifiés de la fiche d'un élément (demande Thomas 2026-12-04) : compare la saisie en cours à la version
 * enregistrée, champ par champ. Seule source de la comparaison : ItemEditModal en tire `hasChanges` (boutons
 * Enregistrer, confirmation de fermeture, Ctrl+S) ET la couleur orange des zones modifiées.
 * Params : saved = l'élément tel qu'enregistré ; form = valeurs de la fiche (dates en heure locale « AAAA-MM-JJTHH:mm »,
 * description HTML, références externes en texte « Appli : Réf | … »).
 * Règles : une description vide sous toutes ses formes (<p></p>…) vaut « aucune » ; les dates sont comparées à la
 * minute, en instant absolu (le formulaire est en heure locale, la base en UTC avec secondes) ; tags comparés sans
 * ordre ; références externes découpées et normalisées. Ajouter un champ éditable = l'ajouter ici, pas dans la modale.
 */
import { formatExternalRefs, splitExternalRefs } from '@spok/shared';

export type ItemFormField =
  | 'title' | 'type' | 'description' | 'parent' | 'status' | 'priority' | 'assignee' | 'dates' | 'tags' | 'externalRefs';

export interface SavedItemFields {
  title: string;
  type: string;
  description?: string | null;
  parentId?: string | null;
  status?: string | null;
  priority?: number | null;
  assignedToId?: string | null;
  assignedToName?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  dueDate?: string | null;
  externalRefs?: string[] | null;
}

export interface ItemFormValues {
  title: string;
  type: string;
  description: string;
  parentId: string | null;
  status: string;
  priority: number | null;
  assignedToId: string | null;
  assignedToName: string;
  startDate: string;
  endDate: string;
  dueDate: string;
  tagIds: string[];
  externalRefsText: string;
}

const EMPTY_HTML = new Set(['<p></p>', '<p><br></p>', '<p><br/></p>', '<p> </p>']);

/** Description normalisée : null si vide sous toutes ses formes */
export function normalizeDescription(html: string | null | undefined): string | null {
  if (!html) return null;
  const trimmed = html.trim();
  return !trimmed || EMPTY_HTML.has(trimmed) ? null : trimmed;
}

/** Instant tronqué à la minute, en ISO UTC (null si vide ou invalide) */
function toMinuteISO(value: string | null | undefined): string | null {
  if (!value) return null;
  const t = new Date(value);
  return isNaN(t.getTime()) ? null : t.toISOString().slice(0, 16);
}

const sameSet = (a: string[], b: string[]) => {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, i) => v === sb[i]);
};

/** Champs de la fiche qui diffèrent de la version enregistrée */
export function changedItemFields(saved: SavedItemFields, savedTagIds: string[], form: ItemFormValues): Set<ItemFormField> {
  const changed = new Set<ItemFormField>();
  if (form.title !== saved.title) changed.add('title');
  if (form.type !== saved.type) changed.add('type');
  if (normalizeDescription(form.description) !== normalizeDescription(saved.description)) changed.add('description');
  if ((form.parentId || null) !== (saved.parentId ?? null)) changed.add('parent');
  if (form.status !== (saved.status || '')) changed.add('status');
  if (form.priority !== (saved.priority ?? null)) changed.add('priority');
  if ((form.assignedToId || null) !== (saved.assignedToId || null)
    || (form.assignedToName.trim() || null) !== (saved.assignedToName || null)) changed.add('assignee');
  if (toMinuteISO(form.startDate) !== toMinuteISO(saved.startDate)
    || toMinuteISO(form.endDate) !== toMinuteISO(saved.endDate)
    || toMinuteISO(form.dueDate) !== toMinuteISO(saved.dueDate)) changed.add('dates');
  if (!sameSet(form.tagIds, savedTagIds)) changed.add('tags');
  if (formatExternalRefs(splitExternalRefs(form.externalRefsText)) !== formatExternalRefs(saved.externalRefs ?? [])) changed.add('externalRefs');
  return changed;
}
