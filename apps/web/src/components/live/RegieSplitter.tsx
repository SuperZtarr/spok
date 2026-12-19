/*
 * RegieSplitter — séparation réglable entre les cartes et la colonne de droite de la régie (demande Thomas 2026-12-19 :
 * « permet de régler la séparation avec la partie à diffuser »).
 * - useSideWidth : largeur de la colonne de droite, mémorisée par navigateur (SIDE_KEY), bornée pour que les deux côtés
 *   restent utilisables (clampSide).
 * - RegieSplitter : la barre à glisser ; flèches gauche / droite au clavier, double-clic = largeur d'origine.
 * Grand écran seulement : sur un petit écran, la colonne est sous les cartes et la barre est masquée (md:).
 */
import { useState } from 'react';

const SIDE_KEY = 'spok-live-regie-side';
export const SIDE_DEFAULT = 416;
const SIDE_MIN = 280;
/** Place toujours laissée aux cartes */
const CARDS_MIN = 320;
const STEP = 32;

export const clampSide = (width: number, available: number) => Math.round(Math.max(SIDE_MIN, Math.min(width, available - CARDS_MIN)));

export function useSideWidth() {
  // Non bornée à la lecture : une page ouverte dans une petite fenêtre retrouve la largeur choisie une fois agrandie
  // (d'ici là, LiveRegiePage limite la colonne à une part de l'écran)
  const [width, setWidth] = useState(() => Number(localStorage.getItem(SIDE_KEY)) || SIDE_DEFAULT);
  const change = (next: number) => {
    const value = clampSide(next, window.innerWidth);
    setWidth(value);
    localStorage.setItem(SIDE_KEY, String(value));
  };
  return [width, change] as const;
}

export function RegieSplitter({ width, onChange }: { width: number; onChange: (width: number) => void }) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Largeur du panneau de droite"
      aria-valuenow={width}
      aria-valuemin={SIDE_MIN}
      tabIndex={0}
      data-help-zone="live-regie:separation"
      title="Glissez pour régler la largeur ; double-clic pour revenir à la largeur d'origine"
      className="group hidden w-2 shrink-0 cursor-col-resize touch-none items-center justify-center border-l border-border bg-muted/40 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none md:flex"
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) onChange(window.innerWidth - e.clientX); }}
      onDoubleClick={() => onChange(SIDE_DEFAULT)}
      onKeyDown={(e) => {
        const delta = e.key === 'ArrowLeft' ? STEP : e.key === 'ArrowRight' ? -STEP : 0;
        if (delta) { e.preventDefault(); onChange(width + delta); }
      }}
    >
      <span aria-hidden className="h-10 w-0.5 rounded bg-muted-foreground/40 group-hover:bg-foreground/60" />
    </div>
  );
}
