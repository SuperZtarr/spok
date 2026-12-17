/* Modale de base : overlay, Escape, tailles, focus — socle de toutes les modales.
 * Escape passe par useEscapeLayer : il ne ferme la modale que si rien n'est ouvert par-dessus (image, autre modale…).
 * Pas de portail : rendue là où elle est appelée, donc souvent dans <main>. data-modal-root et role="dialog" marquent
 * sa limite pour DevZoneInspector ; data-dev-name lui donne son nom (devName).
 * Focus (useDialogFocus) : à l'ouverture, champ en autoFocus ou élément `data-autofocus` du contenu,
 * sinon le panneau ; Tab piégé dans la modale ; focus rendu à l'élément d'origine à la fermeture. */
import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useDevMode } from '../DevDbStatus';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  className?: string;
  size?: 'small' | 'default' | 'large' | 'xl' | 'fullscreen';
  /** Nom dev-only affiché en badge quand le mode dev est actif — vocabulaire commun pour désigner les modales (cf. DevZoneInspector). */
  devName?: string;
}

export function Modal({ isOpen, onClose, title, children, className, size = 'default', devName }: ModalProps) {
  const devMode = useDevMode();
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef, isOpen);
  // Escape : seulement si rien n'est ouvert par-dessus (image, autre modale, formulaire en ligne)
  useEscapeLayer(onClose, isOpen);
  useEffect(() => {
    if (isOpen) document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = 'unset'; };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div data-modal-root className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-0 sm:p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 transition-opacity hidden sm:block z-40"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal content */}
      <div
        ref={panelRef}
        className={cn(
          // Mobile: always fullscreen ; outline-none : focus du panneau lui-même sans contour
          'relative z-50 flex flex-col bg-background p-4 sm:p-6 outline-none',
          'w-full h-full sm:h-auto sm:rounded-lg sm:border sm:shadow-lg',
          // Desktop: size-specific constraints
          size === 'fullscreen'
            ? 'sm:w-full sm:h-full sm:max-w-none sm:max-h-none sm:rounded-none sm:border-0'
            : size === 'xl'
            ? 'sm:w-[90vw] sm:max-w-[90vw] sm:h-[90vh] sm:max-h-[90vh]'
            : size === 'large'
            ? 'sm:w-[80vw] sm:max-w-[80vw] sm:h-[80vh] sm:max-h-[80vh]'
            : size === 'small'
            ? 'sm:max-w-md sm:max-h-[90vh]'
            : 'sm:max-w-4xl sm:max-h-[90vh]',
          className
        )}
        role="dialog"
        data-dev-name={devName}
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4 flex-shrink-0 gap-3">
          <div id="modal-title" className="flex-1 min-w-0 flex items-center gap-2">
            {devMode && devName && (
              <span className="shrink-0 text-[10px] font-mono uppercase tracking-wide bg-black/80 text-white px-1.5 py-0.5 rounded">
                {devName}
              </span>
            )}
            {title}
          </div>
          <button
            onClick={onClose}
            className="rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto">
          {children}
        </div>
      </div>
    </div>
  );
}
