/* Tests de partState.ts : état et bouton de chaque composant selon le mode ; ce que l'état annonce avant de projeter est
 * bien ce que « Projeter » montre (partsToProject, la règle partagée avec l'API). */
import { describe, expect, it } from 'vitest';
import { LIVE_DIFFUSION_MODES, partsToProject } from '@spok/shared';
import { PART_STATES, canDiffuse, partAction, partState } from './partState';

const row = { diffusedParts: ['vu'], withheldParts: ['garde'] };
const parts = ['vu', 'garde', 'autre'];

describe('partState', () => {
  it('Confidentiel : diffusé ou pas', () => {
    expect(parts.map((p) => partState(p, row, 'CONFIDENTIAL', false))).toEqual(['diffused', 'hidden', 'hidden']);
    expect(partState('vu', row, 'CONFIDENTIAL', true)).toBe('onScreen');
  });
  it('Ouvert : sera projeté, sauf ce qui est gardé ; élément déjà à l\'écran : pas diffusé', () => {
    expect(parts.map((p) => partState(p, row, 'OPEN', false))).toEqual(['diffused', 'withheld', 'planned']);
    expect(parts.map((p) => partState(p, row, 'OPEN', true))).toEqual(['onScreen', 'withheld', 'hidden']);
  });
  it('ce qui est annoncé est ce que « Projeter » montre, dans les deux modes', () => {
    for (const mode of LIVE_DIFFUSION_MODES) {
      const announced = parts.filter((p) => !PART_STATES[partState(p, row, mode, false)].diffuse);
      expect(partsToProject(mode, parts, row)).toEqual(announced);
    }
  });
  it('un seul bouton : Diffuser, sinon Retirer (Confidentiel) ou Ne pas diffuser (Ouvert)', () => {
    expect(partAction('hidden', 'CONFIDENTIAL')).toBe('Diffuser');
    expect(partAction('onScreen', 'CONFIDENTIAL')).toBe('Retirer');
    expect(partAction('planned', 'OPEN')).toBe('Ne pas diffuser');
    expect(partAction('withheld', 'OPEN')).toBe('Diffuser');
  });
  it('avant le démarrage : choisir est possible en Ouvert, diffuser ne l\'est pas en Confidentiel', () => {
    expect(canDiffuse('OPEN', false, false)).toBe(true);
    expect(canDiffuse('CONFIDENTIAL', false, false)).toBe(false);
    expect(canDiffuse('CONFIDENTIAL', true, true)).toBe(true);
  });
});
