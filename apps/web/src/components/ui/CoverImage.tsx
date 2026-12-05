/* Image de couverture cadrée (communauté / espace) : seul rendu des couvertures — cartes, pages, liste des
 * communautés, accueil public, aperçu de l'éditeur. Remplace les styles object-position + scale recopiés.
 * Props : src ; position (Y), positionX, zoom — valeurs enregistrées (coverPosition / coverPositionX / coverZoom) ;
 * className = taille du bandeau (ex. "h-24", "aspect-[5/1]") — le composant mesure lui-même son format.
 * Zoom sous 100 : l'image est plus étroite que le bandeau, les bandes sont remplies par une copie floue et
 * assombrie de la même image. Géométrie : lib/coverLayout.ts (ne pas recalculer ici). */
import { useEffect, useRef, useState } from 'react';
import { COVER_ZOOM } from '@spok/shared';
import { computeCoverLayout } from '@/lib/coverLayout';

interface CoverImageProps {
  src: string;
  position?: number | null;
  positionX?: number | null;
  zoom?: number | null;
  className?: string;
  alt?: string;
}

export function CoverImage({ src, position, positionX, zoom, className = '', alt = '' }: CoverImageProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [boxAspect, setBoxAspect] = useState<number | null>(null);
  const [imgAspect, setImgAspect] = useState<number | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width > 0 && height > 0) setBoxAspect(width / height);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Image déjà en cache : onLoad a pu passer avant le montage
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth) setImgAspect(img.naturalWidth / img.naturalHeight);
  }, [src]);

  const ready = boxAspect !== null && imgAspect !== null;
  const layout = ready
    ? computeCoverLayout(boxAspect, imgAspect, zoom ?? COVER_ZOOM.default, positionX ?? 50, position ?? 50)
    : null;

  return (
    <div ref={boxRef} className={`relative overflow-hidden ${className}`}>
      {layout && (layout.width < 1 || layout.height < 1) && (
        <img
          src={src}
          alt=""
          aria-hidden
          className="absolute inset-0 w-full h-full object-cover scale-110 blur-lg brightness-50 pointer-events-none"
          draggable={false}
        />
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        onLoad={(e) => setImgAspect(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
        className="absolute max-w-none pointer-events-none"
        style={layout ? {
          left: `${layout.left * 100}%`,
          top: `${layout.top * 100}%`,
          width: `${layout.width * 100}%`,
          height: `${layout.height * 100}%`,
        } : { inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0 }}
        draggable={false}
      />
    </div>
  );
}
