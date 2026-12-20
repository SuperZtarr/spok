/* Tests du « ? » de section (ElementHelp) : explication complète toujours affichée, nouveauté non traitée ajoutée avec
   son badge puis traitée à l'ouverture, rien sans élément. Fiche réelle item-modal (élément modes), annonce de test. */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ElementHelp } from './ElementHelp';
import { PAGE_HELP } from './pageHelp';
import { useHelpAnnouncementsStore } from '../stores/helpAnnouncements';
import { userApi } from '../lib/api';

const modes = PAGE_HELP['item-modal'].elements!.modes;
// Annonce propre au test : il ne dépend d'aucune annonce réelle (elles sont retirées au fil du temps)
modes.changes = [{ id: 'annonce-test', kind: 'evolution', text: 'Texte de test.', date: '2026-01-01' }];

beforeEach(() => {
  vi.spyOn(userApi, 'updateHelpState').mockResolvedValue({ onboardingDone: true, handled: [] });
  useHelpAnnouncementsStore.setState({ loaded: true, onboardingDone: true, handled: [] });
});

describe('ElementHelp', () => {
  it("affiche l'explication complète de la section au clic", () => {
    render(<ElementHelp page="item-modal" element="modes" />);
    fireEvent.click(screen.getByRole('button', { name: `Aide : ${modes.title}` }));
    expect(screen.getByRole('dialog')).toHaveTextContent(modes.text);
  });

  it("ajoute la nouveauté non traitée et la traite à l'ouverture", () => {
    render(<ElementHelp page="item-modal" element="modes" />);
    fireEvent.click(screen.getByRole('button', { name: `Aide : ${modes.title}` }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Évolution');
    expect(useHelpAnnouncementsStore.getState().handled).toContain('annonce-test');
  });

  it('garde seulement l\'explication une fois la nouveauté traitée', () => {
    useHelpAnnouncementsStore.setState({ handled: (modes.changes ?? []).map((c) => c.id) });
    render(<ElementHelp page="item-modal" element="modes" />);
    fireEvent.click(screen.getByRole('button', { name: `Aide : ${modes.title}` }));
    expect(screen.getByRole('dialog')).not.toHaveTextContent('Évolution');
    expect(screen.getByRole('dialog')).toHaveTextContent(modes.text);
  });

  it("ne rend rien pour un élément absent de la fiche", () => {
    const { container } = render(<ElementHelp page="item-modal" element="inexistant" />);
    expect(container).toBeEmptyDOMElement();
  });
});
