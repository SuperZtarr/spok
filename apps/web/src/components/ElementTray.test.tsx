/* TNR du panneau partagé ElementTray (Process « Non placés », Composer d'un article « À ajouter ») : arbre trié par
 * position, enfant orphelin à la racine, branche repliée, recherche à plat sans accents, glisser (type MIME de
 * l'appelant), action de ligne, rien de glissable ni d'action sans droit d'édition, repli du panneau, « Texte » qui
 * demande le titre avant de créer (TrayTextButton, NewTitleInput — 2026-12-10). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ElementTray, NewTitleInput, TrayElsewhereButton, TrayTextButton, trayRows } from './ElementTray';

const it_ = (id: string, parentId: string | null, position: number, title = `Titre ${id}`) => ({ id, type: 'UNDEFINED', title, parentId, position });
const items = [it_('b', null, 2), it_('a', null, 1), it_('a1', 'a', 1), it_('x', 'absent', 0, 'Élément orphelin')];

describe('trayRows', () => {
  it('arbre trié par position, orphelin à la racine', () => {
    expect(trayRows(items, '', new Set()).map((r) => [r.item.id, r.depth])).toEqual([['x', 0], ['a', 0], ['a1', 1], ['b', 0]]);
  });
  it('branche repliée : enfants masqués', () => {
    expect(trayRows(items, '', new Set(['a'])).map((r) => r.item.id)).toEqual(['x', 'a', 'b']);
  });
  it('recherche à plat, sans accents ni casse', () => {
    expect(trayRows(items, 'element', new Set()).map((r) => [r.item.id, r.depth, r.hasChildren])).toEqual([['x', 0, false]]);
  });
});

describe('ElementTray', () => {
  const labels = { title: 'À ajouter', empty: 'Vide' };

  it('glisser : type MIME de l\'appelant ; action de ligne ; autre espace', () => {
    const onPick = vi.fn();
    const onElsewhere = vi.fn();
    render(<ElementTray items={items} canEdit dragType="application/x-test" labels={labels}
      headerExtra={<TrayElsewhereButton onClick={onElsewhere} hint="h" />}
      rowAction={(i) => <button type="button" onClick={() => onPick(i.id)}>{`+${i.id}`}</button>} />);
    const setData = vi.fn();
    fireEvent.dragStart(screen.getByText('Titre a').closest('li')!, { dataTransfer: { setData, effectAllowed: '' } });
    expect(setData).toHaveBeenCalledWith('application/x-test', 'a');
    fireEvent.click(screen.getByText('+b'));
    expect(onPick).toHaveBeenCalledWith('b');
    fireEvent.click(screen.getByText('Ajouter d\'un autre espace'));
    expect(onElsewhere).toHaveBeenCalled();
    expect(screen.getByText('À ajouter (4)')).toBeTruthy();
  });

  it('sans droit d\'édition : ni glisser, ni action, ni autre espace', () => {
    render(<ElementTray items={items} canEdit={false} dragType="t" labels={labels}
      headerExtra={<TrayElsewhereButton onClick={vi.fn()} hint="h" />} rowAction={(i) => <button type="button">{`+${i.id}`}</button>} />);
    expect(screen.getByText('Titre a').closest('li')!.getAttribute('draggable')).toBe('false');
    expect(screen.queryByText('+a')).toBeNull();
    expect(screen.queryByText('Ajouter d\'un autre espace')).toBeNull();
  });

  it('« Texte » : rien créé au clic, titre demandé ; Entrée crée et garde le champ ouvert ; vide ignoré ; Échap referme', async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(<TrayTextButton onCreate={onCreate} hint="h" />);
    fireEvent.click(screen.getByText('Texte'));
    expect(onCreate).not.toHaveBeenCalled();
    const input = screen.getByLabelText('Titre du nouvel élément') as HTMLInputElement;
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCreate).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '  Acheter du pain  ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(input.value).toBe(''));
    expect(onCreate).toHaveBeenCalledWith('Acheter du pain');
    fireEvent.change(input, { target: { value: 'Brouillon' } });
    fireEvent.click(screen.getByText('Créer'));
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith('Brouillon'));
    fireEvent.keyDown(screen.getByLabelText('Titre du nouvel élément'), { key: 'Escape' });
    expect(screen.queryByLabelText('Titre du nouvel élément')).toBeNull();
    expect(screen.getByText('Texte')).toBeTruthy();
    expect(onCreate).toHaveBeenCalledTimes(2);
  });

  it('champ seul (double-clic du canevas) : keepOpen=false referme après création', async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<NewTitleInput onCreate={onCreate} onClose={onClose} keepOpen={false} />);
    fireEvent.change(screen.getByLabelText('Titre du nouvel élément'), { target: { value: 'Idée' } });
    fireEvent.keyDown(screen.getByLabelText('Titre du nouvel élément'), { key: 'Enter' });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onCreate).toHaveBeenCalledWith('Idée');
  });

  it('liste vide et repli du panneau', () => {
    render(<ElementTray items={[]} canEdit dragType="t" labels={labels} />);
    expect(screen.getByText('Vide')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Replier le panneau'));
    expect(screen.getByLabelText('Afficher : À ajouter')).toBeTruthy();
  });
});
