/* Tests de useEscapeLayer : Échap ne ferme que la couche du sommet (image ouverte depuis une fiche, modale empilée). */
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { useEscapeLayer } from './useEscapeLayer';

function Layer({ onEscape, active = true }: { onEscape: () => void; active?: boolean }) {
  useEscapeLayer(onEscape, active);
  return null;
}

describe('useEscapeLayer', () => {
  it('ferme seulement la couche ouverte en dernier', () => {
    const below = vi.fn();
    const above = vi.fn();
    const { rerender } = render(<Layer onEscape={below} />);
    rerender(<><Layer onEscape={below} /><Layer onEscape={above} /></>);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(above).toHaveBeenCalledTimes(1);
    expect(below).not.toHaveBeenCalled();
  });

  it('rend la main à la couche dessous quand celle du dessus se ferme', () => {
    const below = vi.fn();
    const above = vi.fn();
    const { rerender } = render(<Layer onEscape={below} />);
    rerender(<><Layer onEscape={below} /><Layer onEscape={above} /></>);
    rerender(<><Layer onEscape={below} /><Layer onEscape={above} active={false} /></>);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(below).toHaveBeenCalledTimes(1);
    expect(above).not.toHaveBeenCalled();
  });

  it('ignore les autres touches', () => {
    const fn = vi.fn();
    render(<Layer onEscape={fn} />);
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(fn).not.toHaveBeenCalled();
  });
});
