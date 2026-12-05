/* Géométrie du cadrage d'une couverture (communauté / espace) — seule formule, partagée par l'affichage
 * (ui/CoverImage) et l'éditeur (ui/CoverPositionEditor). Ne jamais recalculer ailleurs.
 * Entrées : format du bandeau (largeur / hauteur), format de l'image, zoom (%), position X / Y (0-100).
 * Zoom 100 = l'image couvre le bandeau (comme object-fit: cover) ; sous 100 elle devient plus étroite (ou moins
 * haute) que le bandeau ; au-dessus elle est agrandie. Position = sémantique object-position : X % de la marge
 * (bandeau - image), donc X = 50 centre, 0 colle à gauche, 100 à droite, que l'image dépasse ou non. */

export interface CoverLayout {
  /** Position et taille de l'image, en fractions du bandeau (left/top peuvent être négatifs). */
  left: number;
  top: number;
  width: number;
  height: number;
}

export function computeCoverLayout(bannerAspect: number, imageAspect: number, zoom: number, x: number, y: number): CoverLayout {
  // Largeur d'image (en largeurs de bandeau) qui couvre le bandeau : 1 si l'image est plus haute que le bandeau,
  // sinon elle doit couvrir la hauteur et déborde en largeur.
  const coverFactor = Math.max(1, imageAspect / bannerAspect);
  const width = coverFactor * (zoom / 100);
  const height = width * (bannerAspect / imageAspect);
  return {
    width,
    height,
    left: (x / 100) * (1 - width),
    top: (y / 100) * (1 - height),
  };
}

/** Cadre du bandeau exprimé dans l'image (unités = largeur / hauteur de l'image) : ce que montre l'éditeur. */
export function frameInImage(layout: CoverLayout) {
  return {
    left: -layout.left / layout.width,
    top: -layout.top / layout.height,
    width: 1 / layout.width,
    height: 1 / layout.height,
  };
}

/**
 * Zone de l'éditeur (unités image) qui contient l'image et toutes les positions possibles du cadre au zoom donné :
 * stable pendant un glisser, elle ne change qu'avec le zoom.
 */
export function editorBounds(layout: CoverLayout) {
  const fw = 1 / layout.width;
  const fh = 1 / layout.height;
  return {
    x0: Math.min(0, 1 - fw),
    x1: Math.max(1, fw),
    y0: Math.min(0, 1 - fh),
    y1: Math.max(1, fh),
  };
}

/**
 * Variation de position (0-100) pour déplacer le cadre de `delta` (unités image) dans un axe dont l'image mesure
 * `size` fractions du bandeau. 0 quand l'image a exactement la taille du bandeau (rien à déplacer).
 */
export function positionDelta(delta: number, size: number): number {
  if (Math.abs(1 - size) < 1e-6) return 0;
  return (-delta * 100 * size) / (1 - size);
}
