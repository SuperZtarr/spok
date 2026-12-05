/* Réglage du cadrage d'une image de couverture (communauté / espace) : aperçu, zoom, cadre à glisser.
 * Props : coverUrl ; position (Y), positionX, zoom — valeurs enregistrées ; onSave(position, positionX, zoom).
 * Géométrie unique : lib/coverLayout.ts, la même que l'affichage (CoverImage) — l'aperçu EST un CoverImage.
 * Zoom de COVER_ZOOM.min à COVER_ZOOM.max (@spok/shared) : sous 100 le cadre blanc devient plus large (ou plus haut)
 * que l'image et peut sortir de ses bords ; la zone hors image (hachurée) sera remplie par une copie floue.
 * Le canevas couvre l'image et toutes les positions possibles du cadre au zoom courant : il ne bouge pas pendant
 * un glisser. « Enregistrer le cadrage » : orange SAVE_COLOR (constants/actionColors.ts). Textes d'aide : fiche des pages de réglages (zone « cadrage »). */
import { useState, useRef, useCallback, useEffect } from 'react';
import { Move, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { COVER_ZOOM, COVER_ASPECT } from '@spok/shared';
import { computeCoverLayout, editorBounds, frameInImage, positionDelta } from '@/lib/coverLayout';
import { CoverImage } from './CoverImage';
import { SAVE_COLOR } from '@/constants/actionColors';

interface CoverPositionEditorProps {
  coverUrl: string;
  position: number; // Y 0-100
  positionX: number; // X 0-100
  zoom: number; // COVER_ZOOM.min - COVER_ZOOM.max
  onSave: (position: number, positionX: number, zoom: number) => void;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const pct = (v: number) => `${v * 100}%`;

export function CoverPositionEditor({ coverUrl, position, positionX, zoom, onSave }: CoverPositionEditorProps) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [localY, setLocalY] = useState(position);
  const [localX, setLocalX] = useState(positionX);
  const [localZoom, setLocalZoom] = useState(zoom);
  const [dragging, setDragging] = useState(false);
  const [imgRatio, setImgRatio] = useState<number | null>(null);
  const dragStart = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);

  useEffect(() => {
    setLocalY(position);
    setLocalX(positionX);
    setLocalZoom(zoom);
  }, [position, positionX, zoom]);

  useEffect(() => {
    const img = new Image();
    img.onload = () => setImgRatio(img.naturalWidth / img.naturalHeight);
    img.src = coverUrl;
  }, [coverUrl]);

  const hasChanges = localY !== position || localX !== positionX || localZoom !== zoom;

  // Molette = zoom (écouteur non passif pour bloquer le défilement de la page)
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setLocalZoom(prev => clamp(prev + (e.deltaY > 0 ? COVER_ZOOM.step : -COVER_ZOOM.step), COVER_ZOOM.min, COVER_ZOOM.max));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [imgRatio]);

  const layout = imgRatio ? computeCoverLayout(COVER_ASPECT, imgRatio, localZoom, localX, localY) : null;
  const bounds = layout ? editorBounds(layout) : null;
  const frame = layout ? frameInImage(layout) : null;
  const bw = bounds ? bounds.x1 - bounds.x0 : 1;
  const bh = bounds ? bounds.y1 - bounds.y0 : 1;
  // Place un rectangle en unités image dans le canevas (fractions du canevas)
  const place = (x: number, y: number, w: number, h: number) => bounds ? {
    left: pct((x - bounds.x0) / bw), top: pct((y - bounds.y0) / bh), width: pct(w / bw), height: pct(h / bh),
  } : {};

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY, startX: localX, startY: localY };
  }, [localX, localY]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragging || !dragStart.current || !canvasRef.current || !layout) return;
    const rect = canvasRef.current.getBoundingClientRect();
    // Déplacement du pointeur converti en unités image (largeur / hauteur de l'image = 1)
    const dImgX = ((e.clientX - dragStart.current.x) / rect.width) * bw;
    const dImgY = ((e.clientY - dragStart.current.y) / rect.height) * bh;
    setLocalX(clamp(Math.round(dragStart.current.startX + positionDelta(dImgX, layout.width)), 0, 100));
    setLocalY(clamp(Math.round(dragStart.current.startY + positionDelta(dImgY, layout.height)), 0, 100));
  }, [dragging, layout, bw, bh]);

  const handlePointerUp = useCallback(() => {
    setDragging(false);
    dragStart.current = null;
  }, []);

  return (
    <div className="space-y-3 max-w-sm">
      {/* Aperçu = rendu réel des couvertures */}
      <div className="space-y-1">
        <span className="text-xs text-muted-foreground">Aperçu</span>
        <CoverImage
          src={coverUrl}
          position={localY}
          positionX={localX}
          zoom={localZoom}
          className="aspect-[5/1] rounded-md border border-border"
          alt="Aperçu"
        />
      </div>

      {/* Zoom */}
      <div className="flex items-center gap-2">
        <ZoomOut className="w-4 h-4 text-muted-foreground flex-shrink-0" />
        <input
          type="range"
          min={COVER_ZOOM.min}
          max={COVER_ZOOM.max}
          step={COVER_ZOOM.step}
          value={localZoom}
          onChange={(e) => setLocalZoom(Number(e.target.value))}
          className="flex-1 h-1.5 accent-primary"
        />
        <ZoomIn className="w-4 h-4 text-muted-foreground flex-shrink-0" />
        <span className="text-xs text-muted-foreground w-10 text-right">{localZoom}%</span>
        <button
          onClick={() => { setLocalX(50); setLocalY(50); setLocalZoom(COVER_ZOOM.default); }}
          className="p-1.5 rounded-md border border-border hover:bg-accent transition-colors"
          title="Réinitialiser"
        >
          <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
        </button>
      </div>

      {/* Canevas : image + zone hors image (hachurée) + cadre du bandeau */}
      <div
        ref={canvasRef}
        className="relative rounded-lg overflow-hidden border border-border select-none touch-none bg-muted"
        style={{
          aspectRatio: imgRatio ? `${bw * imgRatio} / ${bh}` : '16 / 9',
          cursor: dragging ? 'grabbing' : 'grab',
          backgroundImage: 'repeating-linear-gradient(45deg, transparent 0 6px, hsl(var(--border)) 6px 7px)',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {bounds && (
          <img
            src={coverUrl}
            alt="Couverture"
            className="absolute max-w-none pointer-events-none"
            style={place(0, 0, 1, 1)}
            draggable={false}
          />
        )}
        {frame && (
          <div
            className="absolute rounded-sm border-2 border-white pointer-events-none"
            style={{ ...place(frame.left, frame.top, frame.width, frame.height), boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)' }}
          />
        )}

        {/* Indication du geste */}
        <div className={`absolute inset-0 flex items-center justify-center transition-opacity ${dragging ? 'opacity-0' : 'opacity-0 hover:opacity-100'}`}>
          <div className="bg-black/70 text-white text-xs px-3 py-1.5 rounded-full flex items-center gap-1.5">
            <Move className="w-3.5 h-3.5" />
            Glissez le cadre &middot; Molette pour zoomer
          </div>
        </div>
      </div>

      {/* Enregistrer */}
      {hasChanges && (
        <button
          onClick={() => onSave(localY, localX, localZoom)}
          className={`w-full py-1.5 text-sm font-medium rounded-md transition-colors ${SAVE_COLOR}`}
        >
          Enregistrer le cadrage
        </button>
      )}
    </div>
  );
}
