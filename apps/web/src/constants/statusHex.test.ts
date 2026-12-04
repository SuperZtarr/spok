/* Couleur hexadécimale des statuts (getStatusHex, ui.ts) : chaque statut du référentiel doit sortir de la teinte
   de son badge, jamais du gris par défaut. Régression du 2026-11-18 : un caractère de contrôle dans la regex
   rendait toute la répartition par statut grise (tableau de bord, Flux cumulatif).
   getPriorityHex (exports PDF, 2026-12-04) : même principe, depuis la pastille du registre des priorités. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_STATUSES, PRIORITY_REGISTRY } from '@spok/shared';
import { getStatusHex, getPriorityHex, TYPE_HUE_PALETTE } from './ui';

describe('getStatusHex', () => {
  it.each(DEFAULT_STATUSES.map((s) => [s.id, s.color] as const))('%s prend la teinte de son badge', (id, color) => {
    const hue = /bg-([a-z]+)-\d+/.exec(color)![1] as keyof typeof TYPE_HUE_PALETTE;
    expect(getStatusHex(id)).toBe(TYPE_HUE_PALETTE[hue].hex);
  });

  it('statut inconnu : gris', () => {
    expect(getStatusHex('inconnu')).toBe(TYPE_HUE_PALETTE.gray.hex);
  });
});

describe('getPriorityHex', () => {
  it.each(PRIORITY_REGISTRY.map((p) => [p.value, p.dot] as const))('priorité %s prend la teinte de sa pastille', (value, dot) => {
    const hue = /bg-([a-z]+)-\d+/.exec(dot)![1] as keyof typeof TYPE_HUE_PALETTE;
    expect(getPriorityHex(value)).toBe(TYPE_HUE_PALETTE[hue].hex);
  });

  it('sans priorité : gris', () => {
    expect(getPriorityHex(null)).toBe(TYPE_HUE_PALETTE.gray.hex);
  });
});
