/* Tests de agendaProgress.ts : ligne projetée et « Suivant » de la régie. */
import { describe, expect, it } from 'vitest';
import type { LiveSessionState } from '@spok/shared';
import { nextRowId, projectedRowId } from './agendaProgress';

const row = (id: string, presentedAt: string | null = null, presenterNote = false) => ({ id, presentedAt, presenterNote });
const current = (createdAt: string) => ({ entry: { createdAt } }) as unknown as LiveSessionState['current'];

describe('projectedRowId', () => {
  const agenda = [row('a', '2026-12-13T10:00:01Z'), row('b', '2026-12-13T10:05:01Z'), row('c')];
  it('ligne présentée le plus récemment, si elle suit l\'affichage courant', () => {
    expect(projectedRowId(agenda, current('2026-12-13T10:05:00Z'))).toBe('b');
  });
  it('affichage libre plus récent (Rechercher) ou rien d\'affiché : aucune', () => {
    expect(projectedRowId(agenda, current('2026-12-13T10:06:00Z'))).toBeNull();
    expect(projectedRowId(agenda, null)).toBeNull();
  });
});

describe('nextRowId', () => {
  it('première non présentée après la projetée, en sautant les notes', () => {
    const agenda = [row('a', 'x'), row('b', 'x'), row('n', null, true), row('c'), row('d')];
    expect(nextRowId(agenda, 'b')).toBe('c');
  });
  it('rien de projeté : première non présentée depuis le début', () => {
    expect(nextRowId([row('a', 'x'), row('b')], null)).toBe('b');
  });
  it('plus rien après : reprend une ligne sautée plus haut, sinon null', () => {
    expect(nextRowId([row('a'), row('b', 'x')], 'b')).toBe('a');
    expect(nextRowId([row('a', 'x')], 'a')).toBeNull();
  });
});
