/*
 * partState — état d'un composant (description ou contenu) d'un élément de la préparation, dans la régie (refonte
 * 2026-12-19, demande Thomas : comprendre d'un coup d'œil pourquoi quelque chose s'affiche ou pas). UN état et UN bouton
 * par composant :
 * - partState : où en est le composant, selon le mode de la séance, la ligne et l'élément à l'écran ;
 * - PART_STATES : libellé, couleur (liveStyles.ts) et bouton de chaque état — seule source de ces textes, l'aide les lit.
 * Le bouton appelle PUT …/agenda/:agendaId/parts (diffuse). La règle de ce que « Projeter » montre est dans
 * @spok/shared (partsToProject) ; partState.test.ts vérifie que les deux disent la même chose.
 */
import type { LiveAgendaItem, LiveDiffusionMode } from '@spok/shared';
import { DIFFUSED_STYLE, ON_SCREEN_STYLE } from './liveStyles';

export type PartState = 'onScreen' | 'diffused' | 'planned' | 'withheld' | 'hidden';

export const PART_STATES: Record<PartState, { label: string; frame: string; text: string; diffuse: boolean }> = {
  /** diffuse : ce que demande le bouton (true = « Diffuser », false = « Ne pas diffuser » / « Retirer ») */
  onScreen: { label: ON_SCREEN_STYLE.label, frame: ON_SCREEN_STYLE.frame, text: ON_SCREEN_STYLE.text, diffuse: false },
  diffused: { label: DIFFUSED_STYLE.label, frame: DIFFUSED_STYLE.frame, text: DIFFUSED_STYLE.text, diffuse: false },
  planned: { label: 'Sera projeté', frame: 'border-border', text: 'text-foreground', diffuse: false },
  withheld: { label: 'Gardé pour vous', frame: 'border-border', text: 'text-muted-foreground', diffuse: true },
  hidden: { label: 'Pas diffusé', frame: 'border-border', text: 'text-muted-foreground', diffuse: true },
};

type Row = Pick<LiveAgendaItem, 'diffusedParts' | 'withheldParts'>;

export function partState(part: string, row: Row, mode: LiveDiffusionMode, onScreen: boolean): PartState {
  if (row.diffusedParts.includes(part)) return onScreen ? 'onScreen' : 'diffused';
  if (mode === 'CONFIDENTIAL') return 'hidden';
  if (row.withheldParts.includes(part)) return 'withheld';
  return onScreen ? 'hidden' : 'planned';
}

/** Libellé du bouton : en Ouvert on choisit ce qu'on garde, en Confidentiel on retire ce qu'on a montré. */
export const partAction = (state: PartState, mode: LiveDiffusionMode) =>
  PART_STATES[state].diffuse ? 'Diffuser' : mode === 'OPEN' ? 'Ne pas diffuser' : 'Retirer';

/** « Diffuser » met à l'écran (séance en direct), sauf en Ouvert pour un élément pas projeté : simple choix. */
export const canDiffuse = (mode: LiveDiffusionMode, onScreen: boolean, isLive: boolean) => isLive || (mode === 'OPEN' && !onScreen);
