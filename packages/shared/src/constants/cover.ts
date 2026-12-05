/* Couverture d'une communauté ou d'un espace : bornes du cadrage (source unique, 2026-12-04).
 * Zoom en % entier : 100 = l'image couvre le bandeau ; sous 100 elle est plus étroite que le bandeau
 * (bandes latérales remplies par une copie floue). Position X / Y en % (0-100), sémantique object-position.
 * Lu par l'API (schémas zod des routes spaces / communities) et par le web (CoverPositionEditor, CoverImage).
 * Ne jamais recopier ces bornes ailleurs. */
export const COVER_ZOOM = { min: 50, max: 300, default: 100, step: 5 } as const;

/** Format du bandeau de couverture réglé dans l'éditeur (largeur / hauteur). */
export const COVER_ASPECT = 5;
