/* Tests de la Frise chronologique (chronology-utils.ts) : règle de placement, étages sans chevauchement, graduations. */
import { describe, it, expect } from 'vitest';
import type { Item } from '@spok/shared';
import { chronologySpan, layoutChronology, chronologyTicks, CARD_WIDTH } from './chronology-utils';

const item = (id: string, dates: Partial<Pick<Item, 'startDate' | 'endDate' | 'dueDate'>>): Item =>
  ({ id, title: id, type: 'TASK', startDate: null, endDate: null, dueDate: null, ...dates }) as unknown as Item;

const D = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

describe('chronologySpan', () => {
  it('sans date → null', () => {
    expect(chronologySpan(item('a', {}))).toBeNull();
  });
  it('échéance seule → point', () => {
    expect(chronologySpan(item('a', { dueDate: '2026-12-20' }))).toEqual({ start: D('2026-12-20'), end: D('2026-12-20'), isPoint: true });
  });
  it('début + fin → segment', () => {
    expect(chronologySpan(item('a', { startDate: '2026-12-01', endDate: '2026-12-10' }))).toMatchObject({ start: D('2026-12-01'), end: D('2026-12-10'), isPoint: false });
  });
  it('début + échéance sans fin → segment jusqu\'à l\'échéance', () => {
    expect(chronologySpan(item('a', { startDate: '2026-12-01', dueDate: '2026-12-05' }))).toMatchObject({ end: D('2026-12-05'), isPoint: false });
  });
  it('fin seule → point sur la fin', () => {
    expect(chronologySpan(item('a', { endDate: '2026-12-03T14:00:00.000Z' }))).toMatchObject({ start: D('2026-12-03'), isPoint: true });
  });
  it('fin antérieure au début → point sur le début', () => {
    expect(chronologySpan(item('a', { startDate: '2026-12-10', endDate: '2026-12-01' }))).toMatchObject({ start: D('2026-12-10'), isPoint: true });
  });
});

describe('layoutChronology', () => {
  const today = D('2026-12-01');

  it('sépare les éléments sans date', () => {
    const l = layoutChronology([item('a', { dueDate: '2026-12-02' }), item('b', {})], 'month', today);
    expect(l.entries.map((e) => e.item.id)).toEqual(['a']);
    expect(l.undated.map((i) => i.id)).toEqual(['b']);
  });

  it('alterne au-dessus / au-dessous', () => {
    const l = layoutChronology([item('a', { dueDate: '2026-12-02' }), item('b', { dueDate: '2026-12-03' })], 'month', today);
    expect(l.entries.map((e) => e.side)).toEqual(['above', 'below']);
  });

  it('aucune carte ne chevauche une autre du même côté et du même étage', () => {
    const many = Array.from({ length: 12 }, (_, i) => item(`i${i}`, { dueDate: `2026-12-0${(i % 9) + 1}` }));
    const l = layoutChronology(many, 'month', today);
    for (const a of l.entries) {
      for (const b of l.entries) {
        if (a === b || a.side !== b.side || a.level !== b.level) continue;
        const aEnd = a.x + Math.max(a.width, CARD_WIDTH);
        const bEnd = b.x + Math.max(b.width, CARD_WIDTH);
        expect(aEnd <= b.x || bEnd <= a.x).toBe(true);
      }
    }
    expect(l.levelsAbove + l.levelsBelow).toBeGreaterThan(2);
  });

  it('éléments éloignés restent au premier étage', () => {
    const l = layoutChronology([item('a', { dueDate: '2026-01-01' }), item('b', { dueDate: '2026-06-01' }), item('c', { dueDate: '2026-12-01' })], 'month', today);
    expect(l.entries.every((e) => e.level === 0)).toBe(true);
  });

  it('inclut aujourd\'hui dans la plage', () => {
    const l = layoutChronology([item('a', { dueDate: '2027-03-01' })], 'month', today);
    expect(l.rangeStart).toBe(today);
  });
});

describe('chronologyTicks', () => {
  it('mois : un repère par mois, janvier marqué', () => {
    const t = chronologyTicks(D('2026-11-15'), D('2027-02-10'), 'month');
    expect(t.map((x) => x.label)).toEqual(['nov.', 'déc.', 'janv. 2027', 'févr.']);
    expect(t.find((x) => x.label === 'janv. 2027')?.major).toBe(true);
  });
  it('semaine : alignée sur le lundi', () => {
    const t = chronologyTicks(D('2026-12-18'), D('2026-12-31'), 'week');
    expect(new Date(t[0].t).getUTCDay()).toBe(1);
  });
  it('année', () => {
    expect(chronologyTicks(D('2025-06-01'), D('2027-01-01'), 'year').map((x) => x.label)).toEqual(['2025', '2026', '2027']);
  });
});
