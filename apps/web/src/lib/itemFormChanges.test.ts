/* Tests de changedItemFields : un champ revenu à sa valeur n'est plus modifié, formes vides et fuseaux ne comptent pas. */
import { describe, expect, it } from 'vitest';
import { changedItemFields, type ItemFormValues, type SavedItemFields } from './itemFormChanges';

const saved: SavedItemFields = {
  title: 'Titre', type: 'TASK', description: '<p>Texte</p>', parentId: null, status: 'todo', priority: 2,
  assignedToId: 'u1', assignedToName: null, startDate: '2026-12-01T09:00:30.000Z', endDate: null, dueDate: null,
  externalRefs: ['Jira : A-1'],
};
const toLocal = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const form = (over: Partial<ItemFormValues> = {}): ItemFormValues => ({
  title: 'Titre', type: 'TASK', description: '<p>Texte</p>', parentId: null, status: 'todo', priority: 2,
  assignedToId: 'u1', assignedToName: '', startDate: toLocal('2026-12-01T09:00:00.000Z'), endDate: '', dueDate: '',
  tagIds: ['b', 'a'], externalRefsText: 'Jira : A-1', ...over,
});
const changed = (over: Partial<ItemFormValues> = {}) => [...changedItemFields(saved, ['a', 'b'], form(over))].sort();

describe('changedItemFields', () => {
  it('rien de modifié : heure locale, secondes en base et ordre des tags ne comptent pas', () => {
    expect(changed()).toEqual([]);
  });

  it('chaque champ modifié est nommé', () => {
    expect(changed({ title: 'Autre', priority: null, tagIds: ['a'] })).toEqual(['priority', 'tags', 'title']);
    expect(changed({ dueDate: '2026-12-20T00:00' })).toEqual(['dates']);
    expect(changed({ assignedToId: null, assignedToName: 'Paul' })).toEqual(['assignee']);
    expect(changed({ externalRefsText: 'Jira : A-2' })).toEqual(['externalRefs']);
    expect(changed({ status: 'done', type: 'PROJECT', parentId: 'p1' })).toEqual(['parent', 'status', 'type']);
  });

  it('description vide sous toutes ses formes = aucune', () => {
    const empty = { ...saved, description: null };
    expect([...changedItemFields(empty, ['a', 'b'], form({ description: '<p><br></p>' }))]).toEqual([]);
    expect(changed({ description: '<p>Texte modifié</p>' })).toEqual(['description']);
  });
});
