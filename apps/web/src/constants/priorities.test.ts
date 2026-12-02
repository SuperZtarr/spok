/* Cohérence du registre des priorités (PRIORITY_REGISTRY, @spok/shared, 2026-12-02) : valeurs uniques et contiguës,
 * ordre décroissant, dérivés (PRIORITY_LEVELS, PRIORITIES du web, priorityLabel) alignés sur le registre. */
import { describe, expect, it } from 'vitest';
import { NO_PRIORITY, PRIORITY_LEVELS, PRIORITY_MAX, PRIORITY_MIN, PRIORITY_REGISTRY, priorityLabel } from '@spok/shared';
import { PRIORITIES, getPriorityConfig } from './ui';

describe('PRIORITY_REGISTRY', () => {
  it('valeurs uniques, contiguës, de la plus haute à la plus basse', () => {
    const values = PRIORITY_REGISTRY.map((p) => p.value);
    expect(new Set(values).size).toBe(values.length);
    expect([...values].sort((a, b) => b - a)).toEqual(values);
    expect(PRIORITY_MAX - PRIORITY_MIN + 1).toBe(values.length);
  });

  it('clés et libellés uniques ; NO_PRIORITY ne collisionne avec aucune valeur', () => {
    expect(new Set(PRIORITY_REGISTRY.map((p) => p.key)).size).toBe(PRIORITY_REGISTRY.length);
    expect(new Set(PRIORITY_REGISTRY.map((p) => p.label)).size).toBe(PRIORITY_REGISTRY.length);
    expect(PRIORITY_REGISTRY.map((p) => String(p.value))).not.toContain(NO_PRIORITY);
  });

  it('PRIORITY_LEVELS et PRIORITIES sont dérivés du registre', () => {
    for (const p of PRIORITY_REGISTRY) {
      expect(PRIORITY_LEVELS[p.key]).toBe(p.value);
      expect(getPriorityConfig(p.value)).toMatchObject({ label: p.label, shortLabel: p.shortLabel, color: p.border });
    }
    expect(PRIORITIES).toHaveLength(PRIORITY_REGISTRY.length);
  });

  it('priorityLabel : libellé, P<n> hors registre, null sans priorité', () => {
    expect(priorityLabel(4)).toBe('Urgente');
    expect(priorityLabel(9)).toBe('P9');
    expect(priorityLabel(null)).toBeNull();
  });
});
