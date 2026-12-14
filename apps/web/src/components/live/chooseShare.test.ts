/* Tests de chooseShare.ts : lignes créées par un ajout (hors notes du présentateur) et file « Diffuser » posée selon la préférence. */
import { beforeEach, describe, expect, it } from 'vitest';
import type { LiveAgendaItem } from '@spok/shared';
import { useActiveLiveSessionStore } from '../../stores/activeLiveSession';
import { chooseShareOnAdd, newAgendaRowIds, queueShareOfNewRows } from './chooseShare';

const row = (id: string, presenterNote = false) => ({ id, presenterNote }) as LiveAgendaItem;

describe('chooseShare', () => {
  beforeEach(() => {
    localStorage.clear();
    useActiveLiveSessionStore.getState().setShareQueue(null);
  });

  it('garde les lignes créées dans l\'ordre, sans les notes du présentateur', () => {
    expect(newAgendaRowIds([row('a')], [row('a'), row('b'), row('n', true), row('c')])).toEqual(['b', 'c']);
  });

  it('préférence cochée par défaut : la file est posée', () => {
    expect(chooseShareOnAdd()).toBe(true);
    queueShareOfNewRows('s1', [row('a')], [row('a'), row('b')]);
    expect(useActiveLiveSessionStore.getState().shareQueue).toEqual({ sessionId: 's1', rowIds: ['b'] });
  });

  it('préférence décochée ou aucune ligne créée : pas de file', () => {
    queueShareOfNewRows('s1', [row('a')], [row('a')]);
    expect(useActiveLiveSessionStore.getState().shareQueue).toBeNull();
    localStorage.setItem('spok-live-choose-share', '0');
    queueShareOfNewRows('s1', [], [row('b')]);
    expect(useActiveLiveSessionStore.getState().shareQueue).toBeNull();
  });
});
