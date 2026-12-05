/* Tests d'AgendaPanel (2026-12-05) : retrait des lignes selon leur niveau (depth) et bouton « Diffuser » (œil) —
 * présent pour l'auteur de la ligne ou l'animateur, absent sinon ; œil barré (libellé « Diffusion partielle ») quand
 * la description est réservée ou qu'un contenu n'est pas diffusé ; clic → fenêtre AgendaShareDialog. Note du
 * présentateur : mention, pas d'« Afficher », « Voir » ouvre PresenterNoteDialog. Versions d'un item : « Diffuse : … ». */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { LiveAgendaItem, LiveSessionState } from '@spok/shared';
import { AgendaPanel } from './AgendaPanel';
import { useAuthStore } from '../../stores/auth';

vi.mock('../../lib/api', () => ({
  liveSessionsApi: { agendaSource: vi.fn(async () => ({ description: '<p>notes</p>', contents: [] })) },
}));

const ME = 'me';
const row = (id: string, extra: Partial<LiveAgendaItem> = {}): LiveAgendaItem => ({
  id, presenter: { id: ME, name: 'Moi' }, sourceItemId: `src-${id}`, sourceSpaceId: 's', sourceSpaceName: 'Espace',
  title: `Ligne ${id}`, position: 0, presentedAt: null, thumbnailUrl: null, depth: 0, shareDescription: true, hiddenContentIds: [], presenterNote: false, noteSharedContentIds: [], sharedContentKinds: [],
  ...extra,
});

const stateWith = (agenda: LiveAgendaItem[], myRole: LiveSessionState['myRole'] = 'PRESENTER') => ({
  session: { id: 'ls-1', status: 'PREPARED', spaceId: 'sp' },
  myRole, agenda, roles: [], entries: [], current: null, presence: [], spaceName: 'Séance',
}) as unknown as LiveSessionState;

const live = { reorderAgenda: vi.fn(), removeFromAgenda: vi.fn(), displayAgenda: vi.fn(), setAgendaShare: vi.fn(async () => {}) } as any;

function renderPanel(state: LiveSessionState) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><AgendaPanel state={state} live={live} /></QueryClientProvider>);
}

describe('AgendaPanel — indentation et diffusion', () => {
  beforeEach(() => { useAuthStore.setState({ user: { id: ME } as any }); });

  it('met chaque ligne en retrait selon son niveau', () => {
    const { container } = renderPanel(stateWith([row('a'), row('b', { depth: 1 }), row('c', { depth: 2 })]));
    const spacers = [...container.querySelectorAll('li')].map((li) => (li.querySelector('span[aria-hidden]') as HTMLElement | null)?.style.width ?? '0');
    expect(spacers).toEqual(['0', '14px', '28px']);
  });

  it('œil sur ses lignes seulement ; barré quand la diffusion est partielle', () => {
    renderPanel(stateWith([
      row('a'),
      row('b', { shareDescription: false }),
      row('c', { presenter: { id: 'autre', name: 'Autre' } }),
    ]));
    expect(screen.getAllByRole('button', { name: /^Diffuser/ })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /^Diffusion partielle/ })).toHaveLength(1);
  });

  it('l\'animateur règle la diffusion de toutes les lignes', () => {
    renderPanel(stateWith([row('a', { presenter: { id: 'autre', name: 'Autre' } })], 'HOST'));
    expect(screen.getByRole('button', { name: /^Diffuser/ })).toBeTruthy();
  });

  it('note du présentateur : cadenas, « Voir », jamais « Afficher »', async () => {
    const live2 = stateWith([row('n', { presenterNote: true }), row('a')]);
    (live2.session as any).status = 'LIVE';
    renderPanel(live2);
    expect(screen.getByText(/Note du présentateur, jamais diffusée/)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Afficher/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Voir/ }));
    expect(await screen.findByText(/vue par vous seul, jamais diffusée/)).toBeTruthy();
  });

  it('versions d\'un item : chaque ligne dit ce qu\'elle diffuse', () => {
    renderPanel(stateWith([
      row('v1', { sourceItemId: 'same', shareDescription: false, hiddenContentIds: ['c2'], sharedContentKinds: ['IMAGE'] }),
      row('v2', { sourceItemId: 'same', hiddenContentIds: ['c1', 'c2'] }),
    ]));
    expect(screen.getByText('Diffuse : sans description · 1 image')).toBeTruthy();
    expect(screen.getByText('Diffuse : description · aucun contenu')).toBeTruthy();
  });

  it('note : fenêtre « Diffuser » — description jamais montrée, contenus montrés avec l\'élément suivant', async () => {
    const { liveSessionsApi } = await import('../../lib/api');
    (liveSessionsApi.agendaSource as any).mockResolvedValueOnce({ description: '<p>texte</p>', contents: [{ id: 'c1', kind: 'IMAGE', name: 'photo', url: null, previewUrl: null, value: null }] });
    renderPanel(stateWith([row('n', { presenterNote: true, sharedContentKinds: ['IMAGE'], noteSharedContentIds: ['c1'] }), row('a')]));
    expect(screen.getByText('Montré avec l\'élément suivant : 1 image')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /^Diffusion partielle/ })[0]);
    const desc = await screen.findByRole('checkbox', { name: 'Diffuser la description' }) as HTMLInputElement;
    expect(desc.disabled).toBe(true);
    const img = screen.getByRole('checkbox', { name: 'Montrer photo' }) as HTMLInputElement;
    expect(img.checked).toBe(true);
    expect(img.disabled).toBe(false);
  });

  it('ouvre la fenêtre « Diffuser » au clic', async () => {
    renderPanel(stateWith([row('a')]));
    fireEvent.click(screen.getByRole('button', { name: /^Diffuser/ }));
    expect(await screen.findByText('Diffuser « Ligne a »')).toBeTruthy();
    expect(await screen.findByRole('checkbox', { name: 'Diffuser la description' })).toBeTruthy();
  });
});
