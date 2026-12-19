/* Tests d'AgendaRowContents (2026-12-19) : un état et un bouton par composant selon le mode, « Tout diffuser » = ce qui ne
 * l'est pas, rien à diffuser avant le démarrage en Confidentiel, séance terminée en consultation. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { LiveAgendaItem } from '@spok/shared';
import { AgendaRowContents } from './AgendaRowContents';

vi.mock('../../lib/api', () => ({
  liveSessionsApi: { agendaSource: vi.fn(async () => ({
    description: '<p>Le texte</p>',
    contents: [{ id: 'img', kind: 'IMAGE', name: 'carte.png', url: 'https://x.test/c.png', previewUrl: null, value: null }],
  })) },
}));

const row = (extra: Partial<LiveAgendaItem> = {}) => ({ id: 'r', title: 'Le donjon', presenter: { id: 'u', name: 'U' }, sourceSpaceName: 'Espace', presentedAt: null, diffusedParts: [], withheldParts: [], ...extra }) as unknown as LiveAgendaItem;
const onParts = vi.fn(async () => {});
const onDisplay = vi.fn(async () => {});
const onRemove = vi.fn(async () => {});

async function show(props: Partial<Parameters<typeof AgendaRowContents>[0]> = {}) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AgendaRowContents sessionId="s" row={row()} mode="CONFIDENTIAL" onScreen={false} isLive readOnly={false} onDisplay={onDisplay} onRemove={onRemove} onParts={onParts} {...props} />
    </QueryClientProvider>,
  );
  return screen.findAllByTestId('live-part');
}

describe('AgendaRowContents', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('Confidentiel : chaque composant se diffuse d\'un clic, puis se retire', async () => {
    const [description, image] = await show({ row: row({ diffusedParts: ['description'] }), onScreen: true });
    expect(description.textContent).toContain('À l\'écran');
    expect(within(description).getByRole('button', { name: 'Retirer' })).toBeTruthy();
    expect(image.textContent).toContain('Pas diffusé');
    fireEvent.click(within(image).getByRole('button', { name: 'Diffuser' }));
    expect(onParts).toHaveBeenCalledWith(['img'], true);
    expect(onDisplay).not.toHaveBeenCalled();
  });

  it('Ouvert : tout sera projeté, sauf ce qu\'on garde', async () => {
    const [description, image] = await show({ mode: 'OPEN', row: row({ withheldParts: ['img'] }) });
    expect(description.textContent).toContain('Sera projeté');
    expect(image.textContent).toContain('Gardé pour vous');
    fireEvent.click(within(description).getByRole('button', { name: 'Ne pas diffuser' }));
    expect(onParts).toHaveBeenCalledWith(['description'], false);
  });

  it('Tout diffuser : ce qui ne l\'est pas encore', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'Tout diffuser' }));
    await waitFor(() => expect(onParts).toHaveBeenCalledWith(['description', 'img'], true));
  });

  it('avant le démarrage en Confidentiel : regarder seulement ; terminée : aucun bouton', async () => {
    const [description] = await show({ isLive: false });
    expect((within(description).getByRole('button', { name: 'Diffuser' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /Projeter/ })).toBeNull();
  });

  it('séance terminée : consultation', async () => {
    await show({ isLive: false, readOnly: true });
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
