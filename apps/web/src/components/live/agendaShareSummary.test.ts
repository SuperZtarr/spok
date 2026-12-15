/* Tests d'agendaShareSummary (2026-12-05) : résumé de diffusion d'une ligne et cas où il s'affiche (versions d'un item). */
import { describe, it, expect } from 'vitest';
import { agendaShareSummary, contentShare, descriptionShared, noteShareSummary, showShareSummary } from './agendaShareSummary';

const row = (extra = {}) => ({ sourceItemId: 'i1', shareDescription: true, hiddenContentIds: [] as string[], sharedContentKinds: ['IMAGE', 'IMAGE'], presenterNote: false, ...extra });

describe('agendaShareSummary', () => {
  it('tout diffusé', () => expect(agendaShareSummary(row())).toBe('tout diffusé'));
  it('description + contenus diffusés comptés par sorte', () => {
    expect(agendaShareSummary(row({ hiddenContentIds: ['x'], sharedContentKinds: ['IMAGE', 'FILE', 'IMAGE'] }))).toBe('description · 2 images · 1 fichier');
  });
  it('une seule image, sans description', () => {
    expect(agendaShareSummary(row({ shareDescription: false, hiddenContentIds: ['x'], sharedContentKinds: ['IMAGE'] }))).toBe('sans description · 1 image');
  });
  it('description seule', () => {
    expect(agendaShareSummary(row({ hiddenContentIds: ['a', 'b'], sharedContentKinds: [] }))).toBe('description · aucun contenu');
  });
  it('note du présentateur : contenus montrés avec l\'élément suivant', () => {
    expect(noteShareSummary(row({ presenterNote: true, sharedContentKinds: ['IMAGE'] }))).toBe('Montré avec l\'élément suivant : 1 image');
    expect(noteShareSummary(row({ presenterNote: true, sharedContentKinds: [] }))).toBeNull();
  });
  it('affiché si partiel ou si l\'item a plusieurs lignes, jamais pour une note', () => {
    expect(showShareSummary(row(), [row()])).toBe(false);
    expect(showShareSummary(row(), [row(), row()])).toBe(true);
    expect(showShareSummary(row({ shareDescription: false }), [row()])).toBe(true);
    expect(showShareSummary(row({ presenterNote: true, shareDescription: false }), [row()])).toBe(false);
  });
});

describe('contentShare / descriptionShared (onglet Contenus de la régie)', () => {
  const base = { shareDescription: true, hiddenContentIds: [] as string[], presenterNote: false, noteSharedContentIds: [] as string[] };
  it('ligne normale : réservé si masqué, y compris « tout verrouillé »', () => {
    expect(contentShare({ ...base, hiddenContentIds: ['c2'] }, 'c1')).toBe('shared');
    expect(contentShare({ ...base, hiddenContentIds: ['c2'] }, 'c2')).toBe('reserved');
    expect(contentShare({ ...base, hiddenContentIds: ['*'] }, 'c1')).toBe('reserved');
  });
  it('note du présentateur : montré avec l\'élément suivant ou réservé ; description jamais diffusée', () => {
    const note = { ...base, presenterNote: true, noteSharedContentIds: ['c1'] };
    expect(contentShare(note, 'c1')).toBe('withNext');
    expect(contentShare(note, 'c2')).toBe('reserved');
    expect(descriptionShared(note)).toBe(false);
    expect(descriptionShared({ ...base, shareDescription: false })).toBe(false);
    expect(descriptionShared(base)).toBe(true);
  });
});
