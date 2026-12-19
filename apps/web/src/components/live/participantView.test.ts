/* Tests de participantView.ts : l'état ramené à un participant qui n'a rien ajouté (rôle, préparation filtrée). */
import { describe, expect, it } from 'vitest';
import type { LiveAgendaItem, LiveSessionState } from '@spok/shared';
import { asParticipantView, participantViewUrl } from './participantView';

const row = (id: string, presentedAt: string | null, presenterId = 'host') =>
  ({ id, presentedAt, presenter: { id: presenterId, name: 'X' }, thumbnailUrl: 'u', images: [{ id: 'c1', url: 'u' }], diffusedParts: ['c1'], withheldParts: ['description'] }) as unknown as LiveAgendaItem;

describe('asParticipantView', () => {
  const state = { myRole: 'HOST', agenda: [row('a', '2026-12-13T10:00:00Z'), row('b', null)] } as unknown as LiveSessionState;

  it('rôle participant, seules les lignes présentées, sans vignette ni choix de diffusion — même celles de l\'animateur non présentées', () => {
    const view = asParticipantView(state);
    expect(view.myRole).toBe('PARTICIPANT');
    expect(view.agenda.map((a) => a.id)).toEqual(['a']);
    expect(view.agenda[0].thumbnailUrl).toBeNull();
    expect([view.agenda[0].diffusedParts, view.agenda[0].withheldParts]).toEqual([[], []]);
    expect(view.agenda[0].images).toEqual([]);
  });

  it('ne touche pas l\'état d\'origine', () => {
    asParticipantView(state);
    expect(state.myRole).toBe('HOST');
    expect(state.agenda).toHaveLength(2);
  });

  it('adresse de l\'onglet', () => {
    expect(participantViewUrl('s1')).toBe('/live/s1/participant');
  });
});
