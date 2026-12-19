/* Tests d'agendaGroups.ts : grappes et éléments seuls dans l'ordre de la préparation, grappe coupée, reste à présenter. */
import { describe, expect, it } from 'vitest';
import type { LiveAgendaItem } from '@spok/shared';
import { agendaBlocks, blockIds, toPresent } from './agendaGroups';

const row = (id: string, rootId = id) => ({ id, rootId, title: id.toUpperCase() }) as LiveAgendaItem;
const summary = (rows: LiveAgendaItem[]) => agendaBlocks(rows).map((b) => [b.kind, b.title, b.head?.id ?? null, b.rows.map((r) => r.id)]);

describe('agendaBlocks', () => {
  it('une section par grappe, les éléments seuls à la suite ensemble', () => {
    expect(summary([row('a'), row('b', 'a'), row('c', 'a'), row('x'), row('y'), row('d'), row('e', 'd')])).toEqual([
      ['group', 'A', 'a', ['b', 'c']],
      ['loose', 'Éléments seuls', null, ['x', 'y']],
      ['group', 'D', 'd', ['e']],
    ]);
  });
  it('grappe coupée par un élément projeté sans être prévu : elle reprend après lui, l\'ordre ne bouge pas', () => {
    const agenda = [row('a'), row('b', 'a'), row('x'), row('c', 'a')];
    expect(summary(agenda)).toEqual([
      ['group', 'A', 'a', ['b']],
      ['loose', 'Éléments seuls', null, ['x']],
      ['group', 'A (suite)', null, ['c']],
    ]);
    expect(agendaBlocks(agenda).flatMap(blockIds)).toEqual(['a', 'b', 'x', 'c']);
  });
  it('un élément seul n\'absorbe pas les sous-éléments d\'un autre', () => {
    expect(summary([row('x'), row('b', 'a'), row('a')])).toEqual([
      ['loose', 'Éléments seuls', null, ['x']],
      ['group', 'A (suite)', null, ['b']],
      ['loose', 'Éléments seuls', null, ['a']],
    ]);
  });
});

it('toPresent : pas encore présenté, ou à l\'écran', () => {
  expect(toPresent({ id: 'a', presentedAt: null }, null)).toBe(true);
  expect(toPresent({ id: 'a', presentedAt: 'x' }, null)).toBe(false);
  expect(toPresent({ id: 'a', presentedAt: 'x' }, 'a')).toBe(true);
});
