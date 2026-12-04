/*
 * Géométrie de la fenêtre « en direct » (position, taille, mode, panneau de préparation affiché ou non) : bornage dans
 * l'écran et persistance par navigateur (localStorage, tolérant aux erreurs — confort, pas une donnée).
 * sidePanelPlacement (2026-12-04) : où coller le panneau de préparation à côté de la fenêtre (à droite si la place le
 * permet, sinon à gauche, sinon null → la fenêtre revient à l'onglet Préparation).
 */
export type Geometry = {
  x: number; y: number; width: number; height: number;
  mode: 'normal' | 'minimized' | 'maximized';
  /** Panneau de préparation affiché à côté de la fenêtre (par défaut oui). */
  agendaOpen: boolean;
};

const KEY = 'spok.liveWindow';
const MIN_W = 280;
const MIN_H = 180;
/** Largeur du panneau de préparation collé à la fenêtre, et écart entre les deux. */
export const SIDE_PANEL_WIDTH = 420; // élargi le 2026-12-04 : les titres doivent se lire
export const SIDE_PANEL_GAP = 8;
export const DEFAULT_GEOMETRY: Geometry = { x: 24, y: 96, width: 480, height: 360, mode: 'normal', agendaOpen: true };

export function clampGeometry(g: Geometry, viewport: { width: number; height: number }): Geometry {
  const width = Math.min(Math.max(g.width, MIN_W), viewport.width);
  const height = Math.min(Math.max(g.height, MIN_H), viewport.height);
  const x = Math.min(Math.max(g.x, 0), viewport.width - width);
  const y = Math.min(Math.max(g.y, 0), viewport.height - height);
  return { ...g, x, y, width, height };
}

/** Position (left) du panneau de préparation : à droite de la fenêtre, sinon à gauche, sinon null (pas la place). */
export function sidePanelPlacement(g: Geometry, viewport: { width: number }): number | null {
  const right = g.x + g.width + SIDE_PANEL_GAP;
  if (right + SIDE_PANEL_WIDTH <= viewport.width) return right;
  const left = g.x - SIDE_PANEL_GAP - SIDE_PANEL_WIDTH;
  if (left >= 0) return left;
  return null;
}

export function loadGeometry(): Geometry {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_GEOMETRY;
    const g = JSON.parse(raw);
    return typeof g?.x === 'number' && typeof g?.width === 'number' ? { ...DEFAULT_GEOMETRY, ...g } : DEFAULT_GEOMETRY;
  } catch { return DEFAULT_GEOMETRY; }
}

export function saveGeometry(g: Geometry): void {
  try { localStorage.setItem(KEY, JSON.stringify(g)); } catch { /* stockage indisponible */ }
}
