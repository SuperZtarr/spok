/* Tests de la vue Contenus (ContentsView) : une section par sorte présente, interrupteurs, clic vers la fiche, action
   directe sur le contenu, et rappel d'action présent pour chaque sorte du registre. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ITEM_CONTENT_KIND_DEFS, type Item, type ItemContent } from '@spok/shared';
import { ContentsView } from './ContentsView';
import { help } from './help/contents.help';

vi.mock('../ui/ItemActionMenu', () => ({ ItemActionMenu: () => null }));
vi.mock('../../hooks/useUrlMeta', () => ({ useUrlMeta: () => ({ data: undefined }) }));
vi.mock('../ViewHelpButton', () => ({ ViewHelpButton: () => null }));

const content = (id: string, kind: ItemContent['kind'], over: Partial<ItemContent>): ItemContent =>
  ({ id, itemId: 'i1', kind, position: 0, createdAt: '2026-12-20', updatedAt: '2026-12-20', ...over });
const items = [{
  id: 'i1', title: 'Dossier', type: 'TASK', contents: [
    content('c1', 'LINK', { url: 'https://exemple.fr', name: 'Site' }),
    content('c2', 'PHONE', { value: '01 02 03 04 05' }),
    content('c3', 'DIAGRAM', { name: 'Plan' }),
  ],
}] as unknown as Item[];

describe('ContentsView', () => {
  it('une section par sorte présente, schéma sans aperçu compris', () => {
    render(<MemoryRouter><ContentsView items={items} /></MemoryRouter>);
    expect(screen.getAllByRole('region').map((s) => s.getAttribute('aria-label'))).toEqual(['Liens', 'Téléphones', 'Schémas']);
    expect(screen.getByText('Plan')).toBeTruthy();
  });

  it('un interrupteur masque sa sorte', () => {
    render(<MemoryRouter><ContentsView items={items} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('switch', { name: 'Liens' }));
    expect(screen.queryByRole('region', { name: 'Liens' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Téléphones' })).toBeTruthy();
  });

  it('clic : fiche de l\'élément ; bouton : le contenu', () => {
    const onEdit = vi.fn();
    render(<MemoryRouter><ContentsView items={items} onEdit={onEdit} /></MemoryRouter>);
    fireEvent.click(screen.getByText('Site'));
    expect(onEdit).toHaveBeenCalledWith('i1');
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['https://exemple.fr', 'tel:0102030405']);
  });

  it('adresse relative ou mal formée : la vue s\'affiche quand même (revue sécu 2026-12-20)', () => {
    const broken = [{ id: 'i2', title: 'Piège', type: 'TASK', contents: [
      content('b1', 'LINK', { url: '/interne', name: 'Relatif' }),
      content('b2', 'LINK', { url: 'https://', name: 'Vide' }),
      content('b3', 'LINK', { url: 'http://[', name: 'Cassé' }),
    ] }] as unknown as Item[];
    render(<MemoryRouter><ContentsView items={[...items, ...broken]} /></MemoryRouter>);
    expect(screen.getByText('Plan')).toBeTruthy();
    expect(screen.getByText('Relatif')).toBeTruthy();
  });

  it('chaque sorte du registre a son rappel d\'action', () => {
    for (const d of ITEM_CONTENT_KIND_DEFS) expect(help.hints?.[`open-${d.id}`], d.id).toBeTruthy();
  });
});
