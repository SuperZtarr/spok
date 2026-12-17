/* Tests de la comparaison Types / Statuts / Tags / Assignés / Priorités à choix multiple et de la recherche de la
 * barre d'espace (lib/itemHighlight). */
import { describe, expect, it } from 'vitest';
import {
  assigneeKey, assigneeOptions, matchesAssignees, matchesCriteria, matchesPriorities, matchesSearchText, matchesStatus,
  matchesTags, matchesType, NO_ASSIGNEE, NO_PRIORITY, NO_TAG,
} from './itemHighlight';

describe('assignés', () => {
  const alice = { assignedToId: 'u1', assignedTo: { id: 'u1', name: 'Alice' } };
  const libre = { assignedToName: 'Bob Martin' };
  const libre2 = { assignedToName: 'bob martin ' };
  const personne = {};

  it('clé : compte, nom libre (casse ignorée), null sans assigné', () => {
    expect(assigneeKey(alice)).toBe('u1');
    expect(assigneeKey(libre)).toBe(assigneeKey(libre2));
    expect(assigneeKey(personne)).toBeNull();
  });

  it('options : présents dans l espace, sans doublon, triés par nom', () => {
    expect(assigneeOptions([libre, alice, libre2, personne])).toEqual([
      { id: 'u1', label: 'Alice' },
      { id: 'name:bob martin', label: 'Bob Martin' },
    ]);
  });

  it('correspondance : personne cochée ou « Non assigné »', () => {
    expect(matchesAssignees(['u1'], alice)).toBe(true);
    expect(matchesAssignees(['u1'], libre)).toBe(false);
    expect(matchesAssignees(['name:bob martin'], libre)).toBe(true);
    expect(matchesAssignees([NO_ASSIGNEE], personne)).toBe(true);
    expect(matchesAssignees([NO_ASSIGNEE], alice)).toBe(false);
    expect(matchesAssignees(undefined, alice)).toBe(false);
  });
});

describe('matchesPriorities', () => {
  it('priorité cochée ou « Sans priorité »', () => {
    expect(matchesPriorities(['4', '3'], 3)).toBe(true);
    expect(matchesPriorities(['4'], 1)).toBe(false);
    expect(matchesPriorities([NO_PRIORITY], null)).toBe(true);
    expect(matchesPriorities([NO_PRIORITY], 2)).toBe(false);
    expect(matchesPriorities(undefined, 2)).toBe(false);
  });
});

describe('matchesSearchText', () => {
  const item = {
    title: 'Réunion',
    description: '<p>Ordre du jour</p>',
    contents: [{ name: 'budget-2027.xlsx', url: 'https://files/x' }, { name: 'cr.pdf', excerpt: 'Compte rendu du comité' },{ url: 'https://exemple.org/page' }, { value: '06 12 34 56 78' }],
    externalRefs: ['Jira : PROJ-12'],
  };
  it('titre, description, nom / adresse / valeur d un contenu, référence externe', () => {
    expect(matchesSearchText('réunion', item)).toBe(true);
    expect(matchesSearchText('ordre du', item)).toBe(true);
    expect(matchesSearchText('budget', item)).toBe(true);
    expect(matchesSearchText('exemple.org', item)).toBe(true);
    expect(matchesSearchText('06 12', item)).toBe(true);
    expect(matchesSearchText('proj-12', item)).toBe(true);
    expect(matchesSearchText('comité', item)).toBe(true); // début du texte d'un fichier (excerpt)
    expect(matchesSearchText('absent', item)).toBe(false);
  });
  it('texte vide : tout correspond', () => {
    expect(matchesSearchText('', { title: 'x' })).toBe(true);
  });
});

describe('matchesCriteria', () => {
  it('exige un type coché ET un statut coché', () => {
    expect(matchesCriteria(['TASK', 'BUG'], ['todo'], 'BUG', 'todo')).toBe(true);
    expect(matchesCriteria(['TASK', 'BUG'], ['todo'], 'BUG', 'done')).toBe(false);
    expect(matchesCriteria(['TASK', 'BUG'], ['todo'], 'NOTE', 'todo')).toBe(false);
  });

  it('ignore le critère qui n est pas posé', () => {
    expect(matchesCriteria(['TASK'], undefined, 'TASK', 'done')).toBe(true);
    expect(matchesCriteria(undefined, ['done'], 'TASK', 'done')).toBe(true);
  });

  it('ne met rien en évidence sans critère', () => {
    expect(matchesCriteria(undefined, undefined, 'TASK', 'done')).toBe(false);
  });
});

describe('matchesType', () => {
  it('reconnaît chacun des types cochés', () => {
    expect(matchesType(['TASK', 'BUG'], 'TASK')).toBe(true);
    expect(matchesType(['TASK', 'BUG'], 'BUG')).toBe(true);
    expect(matchesType(['TASK', 'BUG'], 'NOTE')).toBe(false);
  });

  it('ne correspond à rien sans critère ou sans type', () => {
    expect(matchesType(undefined, 'TASK')).toBe(false);
    expect(matchesType(['TASK'], null)).toBe(false);
  });
});

describe('matchesStatus', () => {
  it('reconnaît chacun des statuts cochés', () => {
    expect(matchesStatus(['todo', 'done'], 'done')).toBe(true);
    expect(matchesStatus(['todo', 'done'], 'in_progress')).toBe(false);
  });

  it("traite 'undefined' comme l'absence de statut, combinable avec un statut", () => {
    expect(matchesStatus(['undefined'], null)).toBe(true);
    expect(matchesStatus(['undefined'], '')).toBe(true);
    expect(matchesStatus(['undefined'], 'todo')).toBe(false);
    expect(matchesStatus(['undefined', 'todo'], 'todo')).toBe(true);
    expect(matchesStatus(['todo'], null)).toBe(false);
  });

  it('ne correspond à rien sans critère', () => {
    expect(matchesStatus(undefined, 'todo')).toBe(false);
    expect(matchesStatus(undefined, null)).toBe(false);
  });
});

describe('matchesTags', () => {
  it('reconnaît l\'un des tags cochés', () => {
    expect(matchesTags(['a', 'b'], [{ id: 'b' }, { id: 'c' }])).toBe(true);
    expect(matchesTags(['a'], [{ id: 'c' }])).toBe(false);
  });

  it('« Sans tag » (NO_TAG) : élément sans aucun tag, combinable avec un tag', () => {
    expect(matchesTags([NO_TAG], [])).toBe(true);
    expect(matchesTags([NO_TAG], undefined)).toBe(true);
    expect(matchesTags([NO_TAG], [{ id: 'a' }])).toBe(false);
    expect(matchesTags([NO_TAG, 'a'], [{ id: 'a' }])).toBe(true);
    expect(matchesTags(['a'], [])).toBe(false);
  });

  it('ne correspond à rien sans critère', () => {
    expect(matchesTags(undefined, [{ id: 'a' }])).toBe(false);
  });
});
