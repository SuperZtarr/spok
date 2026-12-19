/* Tests d'AgendaPanel : retrait des lignes selon leur niveau (depth) ; cartes de la régie (2026-12-19) — vert et coche si
 * déjà présentée ou image déjà diffusée, orange à l'écran, jamais d'image estompée ; projeter une carte la choisit ; rangement par grappe,
 * repli et « À présenter ». */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { LiveAgendaItem, LiveSessionState } from '@spok/shared';
import { AgendaPanel } from './AgendaPanel';
import { DIFFUSED_STYLE, ON_SCREEN_STYLE } from './liveStyles';
import { useAuthStore } from '../../stores/auth';

vi.mock('../../lib/api', () => ({ liveSessionsApi: {} }));

const ME = 'me';
const row = (id: string, extra: Partial<LiveAgendaItem> = {}): LiveAgendaItem => ({
  id, presenter: { id: ME, name: 'Moi' }, sourceItemId: `src-${id}`, sourceSpaceId: 's', sourceSpaceName: 'Espace',
  title: `Ligne ${id}`, position: 0, presentedAt: null, thumbnailUrl: null, depth: 0, rootId: id, diffusedParts: [], withheldParts: [], copyItemId: null,
  ...extra,
});

const stateWith = (agenda: LiveAgendaItem[], myRole: LiveSessionState['myRole'] = 'PRESENTER') => ({
  session: { id: 'ls-1', status: 'LIVE', spaceId: 'sp', diffusionMode: 'CONFIDENTIAL' },
  myRole, agenda, roles: [], entries: [], current: null, presence: [], spaceName: 'Séance',
}) as unknown as LiveSessionState;

const live = { reorderAgenda: vi.fn(), removeFromAgenda: vi.fn(), displayAgenda: vi.fn(async () => {}) } as any;

function renderPanel(state: LiveSessionState, props: Partial<Parameters<typeof AgendaPanel>[0]> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><AgendaPanel state={state} live={live} {...props} /></QueryClientProvider>);
}

describe('AgendaPanel — indentation et cartes', () => {
  beforeEach(() => { useAuthStore.setState({ user: { id: ME } as any }); });

  it('met chaque ligne en retrait selon son niveau', () => {
    const { container } = renderPanel(stateWith([row('a'), row('b', { depth: 1 }), row('c', { depth: 2 })]));
    const spacers = [...container.querySelectorAll('li')].map((li) => (li.querySelector('span[aria-hidden]') as HTMLElement | null)?.style.width ?? '0');
    expect(spacers).toEqual(['0', '14px', '28px']);
  });

  it('plus aucun réglage de diffusion sur une ligne', () => {
    renderPanel(stateWith([row('a')], 'HOST'));
    expect(screen.queryByRole('button', { name: /Diffus/ })).toBeNull();
  });

  it('carte : verte avec coche si présentée, orange à l\'écran, neutre sinon', () => {
    const state = stateWith([row('a', { presentedAt: '2026-12-19T10:00:00Z', copyItemId: 'ca' }), row('b', { presentedAt: '2026-12-19T10:01:00Z', copyItemId: 'cb' }), row('c')]);
    (state as any).current = { item: { id: 'cb' } };
    renderPanel(state, { layout: 'cards' });
    const [a, b, c] = screen.getAllByTestId('agenda-card');
    expect(a.className).toContain(DIFFUSED_STYLE.frame);
    expect(a.textContent).toContain('Déjà diffusé');
    expect(b.className).toContain(ON_SCREEN_STYLE.frame);
    expect(c.className).not.toMatch(/border-(green|orange)/);
  });

  it('plusieurs images : compteur des images diffusées, image jamais estompée', () => {
    const images = [{ id: 'i1', url: 'https://x.test/1.png' }, { id: 'i2', url: 'https://x.test/2.png' }];
    const { container } = renderPanel(stateWith([row('a', { images, diffusedParts: ['i1'] })]), { layout: 'cards' });
    expect(screen.getByText('1/2').className).toContain(DIFFUSED_STYLE.badge);
    expect(container.innerHTML).not.toMatch(/grayscale|opacity-40/);
  });

  it('grappe : le parent est le titre de la section, qui se replie et se rouvre sur la carte choisie', () => {
    const agenda = [row('p'), row('e1', { rootId: 'p', depth: 1, presentedAt: '2026-12-19T10:00:00Z' }), row('e2', { rootId: 'p', depth: 1 }), row('x')];
    const { rerender } = renderPanel(stateWith(agenda, 'HOST'), { layout: 'cards' });
    expect(screen.getAllByTestId('agenda-block')).toHaveLength(2);
    expect(screen.getAllByTestId('agenda-card')).toHaveLength(3);
    expect(screen.getByText('1 / 2 présentés')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Replier « Ligne p »' }));
    expect(screen.getAllByTestId('agenda-card')).toHaveLength(1);
    rerender(<QueryClientProvider client={new QueryClient()}><AgendaPanel state={stateWith(agenda, 'HOST')} live={live} layout="cards" selectedId="e2" /></QueryClientProvider>);
    expect(screen.getAllByTestId('agenda-card')).toHaveLength(3);
  });

  it('« À présenter » : masque les cartes présentées, garde celle à l\'écran', () => {
    const state = stateWith([row('a', { presentedAt: 'x', copyItemId: 'ca' }), row('b', { presentedAt: 'x', copyItemId: 'cb' }), row('c')]);
    (state as any).current = { item: { id: 'cb' } };
    renderPanel(state, { layout: 'cards' });
    fireEvent.click(screen.getByRole('radio', { name: 'À présenter (2)' }));
    expect(screen.queryByText('Ligne a')).toBeNull();
    expect(screen.getByText('Ligne b')).toBeTruthy();
    expect(screen.getByText('Ligne c')).toBeTruthy();
  });

  it('clic sur une carte : la choisit sans projeter ; Projeter la choisit aussi', () => {
    const onSelect = vi.fn();
    renderPanel(stateWith([row('a')]), { layout: 'cards', onSelect });
    fireEvent.click(screen.getByText('Ligne a'));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(live.displayAgenda).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Projeter/ }));
    expect(live.displayAgenda).toHaveBeenCalledWith('a');
    expect(onSelect).toHaveBeenCalledTimes(2);
  });
});
