/* Tests des règles communes des vues en colonnes (kanbanBoard.tsx) : colonnes vides masquées (par défaut), et du cadre des vignettes
 * (lib/cardFrame.ts, partagé avec la Loupe)
 * (contour = priorité, fond = statut), cohérence des teintes avec la palette des référentiels. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { BADGE_COLOR_OPTIONS, BORDER_COLOR_OPTIONS, DEFAULT_REFERENTIELS } from '@spok/shared';
import { PRIORITIES } from '../../constants/ui';
import { useHideEmptyColumns, visibleColumns } from './kanbanBoard';
import { STATUS_TINTS, cardFrameClass, statusColorOf, statusTint } from '../../lib/cardFrame';

describe('visibleColumns', () => {
  const cols = ['a', 'b', 'c'];
  const count = (c: string) => ({ a: 2, b: 0, c: 1 }[c] ?? 0);
  it('garde tout quand la case est décochée', () => expect(visibleColumns(cols, count, false)).toEqual(cols));
  it('retire les colonnes vides', () => expect(visibleColumns(cols, count, true)).toEqual(['a', 'c']));
  it('montre tout pendant un glisser-déposer', () => expect(visibleColumns(cols, count, true, true)).toEqual(cols));
  it('garde une colonne imposée', () => expect(visibleColumns(cols, count, true, false, (c) => c === 'b')).toEqual(cols));
});

describe('useHideEmptyColumns', () => {
  afterEach(() => vi.unstubAllGlobals());
  const initial = (stored: string | null) => {
    vi.stubGlobal('localStorage', { getItem: () => stored });
    let hide: boolean | undefined;
    renderToString(createElement(() => { [hide] = useHideEmptyColumns('kanban'); return null; }));
    return hide;
  };
  it('masque par défaut', () => expect(initial(null)).toBe(true));
  it('respecte le choix « afficher »', () => expect(initial('0')).toBe(false));
  it('respecte le choix « masquer »', () => expect(initial('1')).toBe(true));
});

describe('cadre des cartes', () => {
  it('sans priorité ni statut : fond de carte et bordure fine', () => {
    expect(cardFrameClass({ priority: null }, null)).toBe('bg-card border');
  });
  it('contour de la couleur de la priorité (registre PRIORITIES)', () => {
    for (const p of PRIORITIES) expect(cardFrameClass({ priority: p.value })).toContain(`border-2 ${p.color}`);
  });
  it('fond teinté selon la couleur du statut', () => {
    const color = statusColorOf('in_progress', [{ id: 'in_progress', color: 'bg-yellow-100 text-yellow-800' }]);
    expect(cardFrameClass({}, color)).toContain(STATUS_TINTS.yellow);
  });
  it('statut absent, « undefined » ou inconnu : pas de teinte', () => {
    expect(statusColorOf(null)).toBeNull();
    expect(statusColorOf('undefined')).toBeNull();
    expect(statusTint('bg-unknowncolor-100')).toBeNull();
  });
  it('chaque statut par défaut a une teinte', () => {
    for (const s of DEFAULT_REFERENTIELS.statuses.filter((x) => x.id !== 'undefined')) {
      expect(statusTint(s.color), `statut ${s.id} (${s.color})`).not.toBeNull();
    }
  });
  it('une teinte par couleur de la palette des référentiels', () => {
    const ids = new Set([...BORDER_COLOR_OPTIONS, ...BADGE_COLOR_OPTIONS].map((o) => o.id));
    for (const id of ids) expect(STATUS_TINTS[id], `teinte manquante : ${id}`).toBeDefined();
  });
});
