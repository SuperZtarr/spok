/* Tests de la géométrie du cadrage des couvertures (lib/coverLayout.ts) : zoom 100 = cover, sous 100 = image plus
 * étroite que le bandeau et centrable, cadre de l'éditeur cohérent avec l'affichage, glisser qui suit le pointeur. */
import { describe, it, expect } from 'vitest';
import { COVER_ZOOM } from '@spok/shared';
import { computeCoverLayout, frameInImage, editorBounds, positionDelta } from './coverLayout';

const IMG = 16 / 9;

describe('computeCoverLayout', () => {
  it('zoom 100 : l\'image couvre exactement la largeur du bandeau 5:1', () => {
    const l = computeCoverLayout(5, IMG, 100, 50, 50);
    expect(l.width).toBeCloseTo(1);
    expect(l.left).toBeCloseTo(0);
    expect(l.height).toBeGreaterThan(1);
  });

  it('zoom sous 100 : image plus étroite, centrée à X = 50, collée à gauche à X = 0', () => {
    const c = computeCoverLayout(5, IMG, 50, 50, 50);
    expect(c.width).toBeCloseTo(0.5);
    expect(c.left).toBeCloseTo(0.25);
    expect(computeCoverLayout(5, IMG, 50, 0, 50).left).toBeCloseTo(0);
    expect(computeCoverLayout(5, IMG, 50, 100, 50).left).toBeCloseTo(0.5);
  });

  it('image plus large que le bandeau : couvre la hauteur à zoom 100', () => {
    const l = computeCoverLayout(5, 8, 100, 50, 50);
    expect(l.height).toBeCloseTo(1);
    expect(l.width).toBeCloseTo(8 / 5);
  });

  it('le zoom minimal du registre reste affichable', () => {
    const l = computeCoverLayout(5, IMG, COVER_ZOOM.min, 50, 50);
    expect(l.width).toBeGreaterThan(0);
  });
});

describe('cadre de l\'éditeur', () => {
  it('à zoom 100 position 30 %, le cadre est à 30 % de la marge verticale de l\'image (comme l\'affichage)', () => {
    const l = computeCoverLayout(5, IMG, 100, 50, 30);
    const f = frameInImage(l);
    expect(f.top).toBeCloseTo(0.3 * (1 - f.height));
  });

  it('sous 100, le cadre est plus large que l\'image et la zone de l\'éditeur le contient à toute position', () => {
    for (const x of [0, 50, 100]) {
      const l = computeCoverLayout(5, IMG, 60, x, 50);
      const f = frameInImage(l);
      const b = editorBounds(l);
      expect(f.width).toBeGreaterThan(1);
      expect(f.left).toBeGreaterThanOrEqual(b.x0 - 1e-9);
      expect(f.left + f.width).toBeLessThanOrEqual(b.x1 + 1e-9);
    }
  });

  it('positionDelta : déplacer le cadre de d le déplace bien de d', () => {
    for (const zoom of [60, 150]) {
      const l0 = computeCoverLayout(5, IMG, zoom, 40, 50);
      const dX = positionDelta(0.05, l0.width);
      const l1 = computeCoverLayout(5, IMG, zoom, 40 + dX, 50);
      expect(frameInImage(l1).left - frameInImage(l0).left).toBeCloseTo(0.05);
    }
    expect(positionDelta(0.1, 1)).toBe(0);
  });
});
