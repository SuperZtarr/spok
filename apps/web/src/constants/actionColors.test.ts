/*
 * Cohérence du registre des familles de boutons (constants/actionColors.ts, décision Thomas 2026-12-04) :
 * chaque famille a ses trois formes, et aucun composant ne recopie les couleurs bleu « ajout » / violet
 * « réorganisation » en dur (elles se lisent dans le registre).
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ACTION_BUTTON_CLASS, ACTION_COLOR, ACTION_FAMILIES, ACTION_ICON_COLOR } from './actionColors';
import { ITEM_ACTIONS } from './itemActions';

const SRC = join(__dirname, '..');

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return tsxFiles(p);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [p] : [];
  });
}

describe('actionColors', () => {
  it('chaque famille a couleur, bouton de barre et icône', () => {
    for (const f of Object.keys(ACTION_FAMILIES) as (keyof typeof ACTION_FAMILIES)[]) {
      expect(ACTION_COLOR[f]).toBeTruthy();
      expect(ACTION_BUTTON_CLASS[f]).toContain(ACTION_COLOR[f]);
      expect(ACTION_ICON_COLOR[f]).toBeTruthy();
    }
  });

  it('« Ajouter un enfant » est de la famille ajout', () => {
    expect(ITEM_ACTIONS.addChild.family).toBe('add');
  });

  it('aucun composant ne recopie le fond violet de la réorganisation', () => {
    const offenders = tsxFiles(SRC).filter((f) => !f.endsWith('actionColors.ts') && readFileSync(f, 'utf-8').includes('bg-violet-600 text-white'));
    expect(offenders).toEqual([]);
  });
});
