/* Tests d'AgendaPanel : retrait des lignes selon leur niveau (depth) ; cartes de la régie (2026-12-19) — vert et coche si
 * déjà présentée ou image déjà diffusée, orange à l'écran, jamais d'image estompée ; projeter une carte la choisit. */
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
  title: `Ligne ${id}`, position: 0, presentedAt: null, thumbnailUrl: null, depth: 0, diffusedParts: [], withheldParts: [], copyItemId: null,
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

  it('images : toutes en vraies couleurs, les diffusées en vert', () => {
    const images = [{ id: 'i1', url: 'https://x.test/1.png' }, { id: 'i2', url: 'https://x.test/2.png' }];
    const { container } = renderPanel(stateWith([row('a', { images, diffusedParts: ['i1'] } as Partial<LiveAgendaItem>)]), { layout: 'cards' });
    expect(screen.getByTitle('Déjà diffusé').className).toContain(DIFFUSED_STYLE.frame);
    expect(screen.getByTitle('Pas diffusé').className).not.toContain(DIFFUSED_STYLE.frame);
    expect(container.innerHTML).not.toMatch(/grayscale|opacity-40/);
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
