/*
 * Slideshow — diaporama plein écran d'une liste d'images (page « Diaporama », GlobalSlideshowPage ; élément SPOK
 * cmxcacdnx00cgoiib8n1vhzj2). Défilement automatique toutes les `intervalSec` secondes, en boucle (après la dernière
 * image, retour à la première) ; pause / reprise, précédent / suivant.
 * Clavier : ← → (image précédente / suivante), Espace (pause), Échap (fermer — via useEscapeLayer, ne ferme que le diaporama).
 * Plein écran du navigateur demandé à l'ouverture (Fullscreen API) ; refusé ou indisponible → simple calque fixe.
 * Quitter le plein écran du navigateur (Échap géré par le navigateur) ferme aussi le diaporama.
 * Props : images (url + légende + élément et espace porteurs), startIndex, intervalSec, onClose.
 * Règles : aucune donnée chargée ici (la page fournit la liste) ; l'image suivante est préchargée. Textes d'aide dans
 * pages/help/global-slideshow.help.ts (élément « lancer »). La visionneuse de la vue Images (ImagesView, Lightbox)
 * reste distincte — candidate à une reprise de ce composant dans un autre lot.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { DevModalBadge } from './DevModalBadge';

/** Une image du diaporama = un contenu Image d'un élément. */
export interface SlideshowImage {
  /** Clé unique (id du contenu). */
  key: string;
  url: string;
  /** Nom du contenu, sinon titre de l'élément. */
  title: string;
  itemId: string;
  itemTitle: string;
  spaceId: string;
  spaceName: string;
}

interface SlideshowProps {
  images: SlideshowImage[];
  startIndex: number;
  intervalSec: number;
  onClose: () => void;
}

const CONTROL = 'p-2 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors';

export function Slideshow({ images, startIndex, intervalSec, onClose }: SlideshowProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(() => Math.min(Math.max(0, startIndex), images.length - 1));
  const [playing, setPlaying] = useState(true);
  useDialogFocus(panelRef, true);

  const count = images.length;
  const next = useCallback(() => setIndex((i) => (i + 1) % count), [count]);
  const prev = useCallback(() => setIndex((i) => (i - 1 + count) % count), [count]);

  // Défilement automatique : le minuteur repart à chaque changement d'image (un clic « suivant » redonne la durée pleine)
  useEffect(() => {
    if (!playing || count < 2) return;
    const t = window.setTimeout(next, intervalSec * 1000);
    return () => window.clearTimeout(t);
  }, [playing, index, intervalSec, count, next]);

  // Plein écran du navigateur ; en sortir (Échap du navigateur) ferme le diaporama
  useEffect(() => {
    const el = panelRef.current;
    if (el?.requestFullscreen) el.requestFullscreen().catch(() => { /* refusé : le calque fixe suffit */ });
    const onChange = () => { if (!document.fullscreenElement) onClose(); };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
      else if (e.key === ' ') { e.preventDefault(); setPlaying((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev]);
  // Échap : couche du sommet (useEscapeLayer), ne ferme rien d'autre que le diaporama
  useEscapeLayer(onClose);

  // Préchargement de l'image suivante (pas de blanc au changement)
  useEffect(() => {
    if (count < 2) return;
    const img = new Image();
    img.src = images[(index + 1) % count].url;
  }, [index, images, count]);

  const img = images[index];
  if (!img) return null;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label="Diaporama"
      tabIndex={-1}
      className="fixed inset-0 z-[60] bg-black flex flex-col outline-none"
      data-testid="slideshow"
    >
      <div className="absolute top-3 left-3 z-10"><DevModalBadge name="Slideshow" /></div>
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1">
        <button type="button" onClick={() => setPlaying((p) => !p)} className={CONTROL} aria-label={playing ? 'Pause' : 'Reprendre'}>
          {playing ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6" />}
        </button>
        <button type="button" onClick={onClose} className={CONTROL} aria-label="Fermer le diaporama">
          <X className="w-7 h-7" />
        </button>
      </div>

      <div className="flex-1 min-h-0 flex items-center justify-center px-16 pt-14">
        <img key={img.key} src={img.url} alt={img.title} className="max-w-full max-h-full object-contain" />
      </div>

      {count > 1 && (
        <>
          <button type="button" onClick={prev} className={`${CONTROL} absolute left-3 top-1/2 -translate-y-1/2`} aria-label="Image précédente">
            <ChevronLeft className="w-10 h-10" />
          </button>
          <button type="button" onClick={next} className={`${CONTROL} absolute right-3 top-1/2 -translate-y-1/2`} aria-label="Image suivante">
            <ChevronRight className="w-10 h-10" />
          </button>
        </>
      )}

      <div className="flex-shrink-0 py-3 px-4 text-center">
        <p className="text-white font-medium truncate">{img.title}</p>
        <p className="text-white/60 text-sm truncate">
          {img.itemTitle !== img.title && <>{img.itemTitle} · </>}
          <Link to={`/spaces/${img.spaceId}?item=${img.itemId}`} onClick={onClose} className="underline hover:text-white">
            {img.spaceName}
          </Link>
          {' · '}{index + 1}/{count}{!playing && ' · en pause'}
        </p>
      </div>
    </div>
  );
}
