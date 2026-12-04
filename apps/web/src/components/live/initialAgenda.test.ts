/* Tests de la liste à cocher d'une préparation : toute l'arborescence (ordre de l'arbre, profondeur, descendance),
 * défauts, cocher un parent coche sa descendance, envoi. */
import { buildAgendaChoices, defaultSelection, toAgendaPayload, toggleChoice } from './initialAgenda';

const items = [
  { id: 'b', title: 'Bilan', parentId: null, position: 2 },
  { id: 'a', title: 'Accueil', parentId: null, position: 1 },
  { id: 'a2', title: 'Accueil 2', parentId: 'a', position: 2 },
  { id: 'a1', title: 'Accueil 1', parentId: 'a', position: 1 },
  { id: 'a11', title: 'Accueil 1.1', parentId: 'a1', position: 1 },
  { id: 'a111', title: 'Accueil 1.1.1', parentId: 'a11', position: 1 },
  { id: 'c', title: '', parentId: null, position: 3 },
  { id: 'x', title: 'Orphelin', parentId: 'ailleurs', position: 4 },
] as any[];

describe('buildAgendaChoices', () => {
  const choices = buildAgendaChoices(items);

  it('tous les niveaux, dans l\'ordre de l\'arbre, avec la profondeur', () => {
    expect(choices.map((c) => [c.id, c.depth])).toEqual([
      ['a', 0], ['a1', 1], ['a11', 2], ['a111', 3], ['a2', 1], ['b', 0], ['c', 0], ['x', 0],
    ]);
    expect(choices.find((c) => c.id === 'c')!.title).toBe('Sans titre');
  });

  it('descendance complète, parent absent de la liste = racine', () => {
    expect(choices.find((c) => c.id === 'a')!.descendantIds).toEqual(['a1', 'a11', 'a111', 'a2']);
    expect(choices.find((c) => c.id === 'a11')!.descendantIds).toEqual(['a111']);
    expect(choices.find((c) => c.id === 'x')!.parentId).toBeNull();
  });
});

describe('sélection et envoi', () => {
  const choices = buildAgendaChoices(items);
  const byId = (id: string) => choices.find((c) => c.id === id)!;

  it('par défaut : tout coché, envoyé dans l\'ordre de l\'arbre', () => {
    expect(toAgendaPayload(choices, defaultSelection(choices)).map((p) => p.sourceItemId))
      .toEqual(['a', 'a1', 'a11', 'a111', 'a2', 'b', 'c', 'x']);
  });

  it('décocher un parent décoche toute sa descendance ; on peut recocher un niveau profond seul', () => {
    let sel = toggleChoice(defaultSelection(choices), byId('a1'), false);
    expect(toAgendaPayload(choices, sel).map((p) => p.sourceItemId)).toEqual(['a', 'a2', 'b', 'c', 'x']);
    sel = toggleChoice(sel, byId('a111'), true);
    expect(toAgendaPayload(choices, sel).map((p) => p.sourceItemId)).toEqual(['a', 'a111', 'a2', 'b', 'c', 'x']);
  });

  it('ajout groupé : éléments déjà dans la préparation décochés, nouveaux cochés', () => {
    const sel = defaultSelection(choices, new Set(['a', 'a1', 'a11', 'a111', 'a2', 'c', 'x']));
    expect(toAgendaPayload(choices, sel)).toEqual([{ sourceItemId: 'b' }]);
  });
});
