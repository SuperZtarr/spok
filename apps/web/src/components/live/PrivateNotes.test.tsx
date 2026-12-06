/* Tests de PrivateNotes (2026-12-06, « Tout verrouiller ») : chaque pièce réservée (description, contenus) a son
 * « Diffuser » (publication directe) ; « Tout diffuser » demande une confirmation en place ; pas de « Tout diffuser »
 * pour une seule pièce ; rien à diffuser quand seules des notes sont réservées. Préférence lockAll mémorisée. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PrivateNotes } from './PrivateNotes';
import { lockAllOnAdd } from './lockAll';
import { liveSessionsApi } from '../../lib/api';

const reserved = {
  description: '<p>secret</p>',
  contents: [{ id: 'c1', kind: 'IMAGE', name: 'Photo', url: null, previewUrl: null, value: null }],
  notes: [],
};

vi.mock('../../lib/api', () => ({
  liveSessionsApi: {
    privateNotes: vi.fn(async () => reserved),
    publish: vi.fn(async () => ({})),
  },
}));

const renderNotes = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><PrivateNotes sessionId="ls-1" entryId="e1" /></QueryClientProvider>);
};

describe('PrivateNotes — diffusion pièce par pièce', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('« Diffuser » d\'un contenu : publication directe de ce contenu seul', async () => {
    renderNotes();
    fireEvent.click(await screen.findByRole('button', { name: 'Diffuser Photo' }));
    await waitFor(() => expect(liveSessionsApi.publish).toHaveBeenCalledWith('ls-1', { contentIds: ['c1'] }));
  });

  it('« Diffuser » la description', async () => {
    renderNotes();
    fireEvent.click(await screen.findByRole('button', { name: 'Diffuser la description' }));
    await waitFor(() => expect(liveSessionsApi.publish).toHaveBeenCalledWith('ls-1', { description: true }));
  });

  it('« Tout diffuser » : confirmation en place, puis tout est publié', async () => {
    renderNotes();
    fireEvent.click(await screen.findByRole('button', { name: /Tout diffuser/ }));
    expect(liveSessionsApi.publish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() => expect(liveSessionsApi.publish).toHaveBeenCalledWith('ls-1', { description: true, contentIds: ['c1'] }));
  });

  it('une seule pièce : pas de « Tout diffuser » ; notes seules : rien à diffuser', async () => {
    (liveSessionsApi.privateNotes as any).mockResolvedValueOnce({ ...reserved, description: null });
    const { unmount } = renderNotes();
    expect(await screen.findByRole('button', { name: 'Diffuser Photo' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Tout diffuser/ })).toBeNull();
    unmount();
    (liveSessionsApi.privateNotes as any).mockResolvedValueOnce({ description: null, contents: [], notes: [{ agendaId: 'n', title: 'Intro', description: '<p>x</p>', contents: [] }] });
    renderNotes();
    expect(await screen.findByText('Intro')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Diffuser/ })).toBeNull();
  });
});

describe('lockAll', () => {
  it('mémorisée : cochée → lignes ajoutées verrouillées', () => {
    localStorage.setItem('spok-live-lock-all', '1');
    expect(lockAllOnAdd()).toBe(true);
    localStorage.removeItem('spok-live-lock-all');
    expect(lockAllOnAdd()).toBe(false);
  });
});
