/* Tests de agendaProgress.ts : ligne projetée (par sa copie) et « Suivant » de la régie. */
import { describe, expect, it } from 'vitest';
import type { LiveSessionState } from '@spok/shared';
import { nextRowId, projectedRowId } from './agendaProgress';

const row = (id: string, presentedAt: string | null = null) => ({ id, presentedAt });
const current = (itemId: string) => ({ item: { id: itemId } }) as unknown as LiveSessionState['current'];

describe('projectedRowId', () => {
  const agenda = [{ id: 'a', copyItemId: 'copy-a' }, { id: 'b', copyItemId: 'copy-b' }, { id: 'c', copyItemId: null }];
  it('ligne dont la copie est à l\'écran', () => { expect(projectedRowId(agenda, current('copy-b'))).toBe('b'); });
  it('autre élément de l\'espace de séance, ou rien d\'affiché : aucune', () => {
    expect(projectedRowId(agenda, current('x'))).toBeNull();
    expect(projectedRowId(agenda, null)).toBeNull();
  });
});

describe('nextRowId', () => {
  it('première non présentée après le départ', () => {
    expect(nextRowId([row('a', 'x'), row('b', 'x'), row('c', 'x'), row('d')], 'b')).toBe('d');
  });
  it('rien de choisi ni projeté : première non présentée depuis le début', () => {
    expect(nextRowId([row('a', 'x'), row('b')], null)).toBe('b');
  });
  it('départ non présenté (Confidentiel) : avance à la carte suivante, jamais sur place', () => {
    expect(nextRowId([row('a'), row('b')], 'a')).toBe('b');
    expect(nextRowId([row('a')], 'a')).toBeNull();
  });
  it('plus rien après : reprend une ligne sautée plus haut, sinon null', () => {
    expect(nextRowId([row('a'), row('b', 'x')], 'b')).toBe('a');
    expect(nextRowId([row('a', 'x')], 'a')).toBeNull();
  });
});
