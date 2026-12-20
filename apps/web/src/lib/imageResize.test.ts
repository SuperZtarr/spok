/* Tests de la partie pure de la réduction d'image côté navigateur (calcul des dimensions, fichiers non réduits). */
import { computeTargetSize, shouldResize, isAlreadyLight, IMAGE_RESIZE_MAX_DIMENSION, LIGHT_IMAGE_SIZE } from './imageResize';

describe('isAlreadyLight', () => {
  it("garde telle quelle une image dans la limite et légère", () => {
    expect(isAlreadyLight(1024, 1024, LIGHT_IMAGE_SIZE)).toBe(true);
  });
  it('réencode un PNG dans la limite mais lourd (envoi lent du 2026-12-20)', () => {
    expect(isAlreadyLight(1024, 1536, 3 * 1024 * 1024)).toBe(false);
  });
  it('réduit une image trop grande, même légère', () => {
    expect(isAlreadyLight(4000, 3000, 100 * 1024)).toBe(false);
  });
});

describe('computeTargetSize', () => {
  it("ne touche pas une image déjà dans la limite", () => {
    expect(computeTargetSize(1200, 800)).toEqual({ width: 1200, height: 800 });
  });
  it('réduit en gardant les proportions (paysage)', () => {
    expect(computeTargetSize(4000, 3000)).toEqual({ width: IMAGE_RESIZE_MAX_DIMENSION, height: 1440 });
  });
  it('réduit en gardant les proportions (portrait)', () => {
    expect(computeTargetSize(3000, 4000)).toEqual({ width: 1440, height: IMAGE_RESIZE_MAX_DIMENSION });
  });
});

describe('shouldResize', () => {
  it('ne réduit jamais un GIF (animation perdue)', () => {
    expect(shouldResize('image/gif')).toBe(false);
  });
  it('réduit JPEG, PNG et WebP', () => {
    expect(shouldResize('image/jpeg')).toBe(true);
    expect(shouldResize('image/png')).toBe(true);
    expect(shouldResize('image/webp')).toBe(true);
  });
  it('ne réduit pas un fichier non image', () => {
    expect(shouldResize('application/pdf')).toBe(false);
  });
});
