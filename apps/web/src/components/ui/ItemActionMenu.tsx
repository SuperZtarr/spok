/*
 * Menu contextuel générique des items (trigger MoreVertical, portal, sous-menus au survol).
 * Prend des groupes construits par lib/itemMenuGroups — cf. skill spok-menu, ne pas recréer de menu custom.
 * Ouverture au survol ET au clic (tactile, clavier). tourId : repère data-tour du déclencheur (défaut « item-menu »,
 * visé par ITEM_MENU_STEP des tours de vue) — tout autre usage (menu ⋯ des espaces de la barre latérale) passe le
 * sien, sinon le tour d'une vue pointerait la barre latérale (premier élément du DOM).
 * onOpenChange : prévient la vue quand le menu s'ouvre ou se ferme (la Loupe y fige son zoom, le menu étant en portail).
 * Sous-menu : chevauche le menu (aucun trou) et tolère le survol d'autres éléments en chemin (SUBMENU_CLOSE_DELAY_MS).
 * triggerText (2026-11-13) : libellé visible à côté de l'icône du déclencheur (pied de la fiche : « Actions »).
 * hint d'une action (2026-11-13) : rappel fonctionnel affiché en bas du menu au survol / focus de l'entrée — pas en
 * infobulle, que le menu (z 99999) recouvrirait. Sans hint sur aucune entrée, la zone n'existe pas.
 * splitSubmenu d'une action (2026-11-20, « Passer à <statut suivant> ») : ligne à deux zones — le libellé exécute
 * l'action, la flèche (clic, tactile, clavier) ou le survol de la ligne ouvre le sous-menu.
 * family d'une action (2026-12-04) : colore son icône selon constants/actionColors (ajout bleu, réorganisation violet).
 * Entrée grisée avec hint (2026-12-25) : aria-disabled au lieu de disabled, sinon le navigateur ignore le survol et la raison
 * ne s'affiche jamais. Entrée à sous-menu : le clic l'ouvre aussi (tactile, clavier), pas seulement le survol.
 */
import { useState, useRef, useEffect, useCallback } from 'react';
import { MoreVertical, ChevronRight, Check } from 'lucide-react';
import { createPortal } from 'react-dom';
import { ACTION_ICON_COLOR, type ActionFamily } from '../../constants/actionColors';

/** Délai avant fermeture d'un sous-menu quand la souris le quitte (trajet diagonal toléré) */
const SUBMENU_CLOSE_DELAY_MS = 450;

export interface ItemAction {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  variant?: 'default' | 'danger';
  disabled?: boolean;
  checked?: boolean;
  submenu?: ItemAction[];
  /** Ligne à deux zones : le libellé exécute onClick, la flèche ouvre le sous-menu (survol de la ligne aussi) */
  splitSubmenu?: boolean;
  /** Ce que fait l'action (rappel fonctionnel), affiché en bas du menu au survol */
  hint?: string;
  /** Famille de couleur de l'icône (constants/actionColors : ajout = bleu, réorganisation = violet) */
  family?: ActionFamily;
}

/** Couleur de l'icône d'une entrée : celle de sa famille, sinon héritée du texte */
const iconColor = (action: ItemAction, fallback = '') => (action.family ? ACTION_ICON_COLOR[action.family] : fallback);

export interface ItemActionGroup {
  label?: string;
  actions: ItemAction[];
}

interface ItemActionMenuProps {
  groups: ItemActionGroup[];
  triggerClassName?: string;
  side?: 'left' | 'right';
  tourId?: string;
  /** Libellé accessible / infobulle du déclencheur */
  triggerLabel?: string;
  /** Appelé à chaque ouverture ou fermeture du menu */
  onOpenChange?: (open: boolean) => void;
  /** Libellé visible à droite de l'icône du déclencheur */
  triggerText?: string;
}

export function ItemActionMenu({ groups, triggerClassName, side = 'left', tourId, triggerLabel = 'Actions', onOpenChange, triggerText }: ItemActionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [hoveredHint, setHoveredHint] = useState<string | null>(null);
  const hasHints = groups.some((g) => g.actions.some((a) => a.hint));

  useEffect(() => {
    onOpenChange?.(isOpen);
    if (!isOpen) setHoveredHint(null);
  }, [isOpen, onOpenChange]);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const [openSubmenuId, setOpenSubmenuId] = useState<string | null>(null);
  const [submenuPosition, setSubmenuPosition] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const submenuCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const dropdownWidth = 200;
    const margin = 8;

    // Position initiale : sous le trigger
    let top = rect.bottom + 4;

    let left = side === 'right' ? rect.left : rect.right - dropdownWidth;
    if (left + dropdownWidth > window.innerWidth - margin) {
      left = window.innerWidth - dropdownWidth - margin;
    }
    if (left < margin) left = margin;

    setPosition({ top, left });
  }, [side]);

  // Après le rendu, mesurer la hauteur réelle et remonter si ça déborde
  useEffect(() => {
    if (!isOpen || !dropdownRef.current || !triggerRef.current) return;
    const dropRect = dropdownRef.current.getBoundingClientRect();
    const triggerRect = triggerRef.current.getBoundingClientRect();
    const margin = 8;
    if (dropRect.bottom > window.innerHeight - margin) {
      const newTop = triggerRect.top - dropRect.height - 4;
      setPosition(prev => ({ ...prev, top: Math.max(margin, newTop) }));
    }
  }, [isOpen]);

  const openMenu = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    updatePosition();
    setIsOpen(true);
  }, [updatePosition]);

  const scheduleClose = useCallback(() => {
    closeTimerRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 200);
  }, []);

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const openSubmenu = useCallback((id: string, rect: DOMRect) => {
    if (submenuCloseTimerRef.current) {
      clearTimeout(submenuCloseTimerRef.current);
      submenuCloseTimerRef.current = null;
    }
    const menuWidth = 200;
    const margin = 8;
    // Chevauche le bord du menu (pas de trou à traverser entre les deux panneaux)
    let left = rect.right - 4;
    if (left + menuWidth > window.innerWidth - margin) {
      left = rect.left - menuWidth + 4;
    }
    setOpenSubmenuId(id);
    setSubmenuPosition({ top: rect.top, left });
  }, []);

  // Délai généreux : en glissant en diagonale vers un statut bas, la souris survole les éléments suivants
  // (« Déplacer vers un espace »…) ; le sous-menu ne doit pas se fermer pendant ce trajet.
  const scheduleCloseSubmenu = useCallback(() => {
    if (submenuCloseTimerRef.current) clearTimeout(submenuCloseTimerRef.current);
    submenuCloseTimerRef.current = setTimeout(() => {
      setOpenSubmenuId(null);
    }, SUBMENU_CLOSE_DELAY_MS);
  }, []);

  const cancelCloseSubmenu = useCallback(() => {
    if (submenuCloseTimerRef.current) {
      clearTimeout(submenuCloseTimerRef.current);
      submenuCloseTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (submenuCloseTimerRef.current) clearTimeout(submenuCloseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) setOpenSubmenuId(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false);
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    function handleScroll() { setIsOpen(false); }
    window.addEventListener('scroll', handleScroll, true);
    return () => window.removeEventListener('scroll', handleScroll, true);
  }, [isOpen]);

  const filteredGroups = groups.filter(g => g.actions.length > 0);
  if (filteredGroups.length === 0) return null;

  const activeSubmenu = openSubmenuId
    ? filteredGroups.flatMap(g => g.actions).find(a => a.id === openSubmenuId)?.submenu
    : null;

  return (
    <>
      <button
        ref={triggerRef}
        onMouseEnter={openMenu}
        onMouseLeave={scheduleClose}
        onClick={(e) => { e.stopPropagation(); e.preventDefault(); openMenu(); }}
        className={triggerClassName || 'p-1 rounded hover:bg-accent transition-colors'}
        title={triggerLabel}
        aria-label={triggerLabel}
        {...(tourId ? { 'data-tour': tourId } : { 'data-tour': 'item-menu' })}
      >
        <MoreVertical className="w-4 h-4" />
        {triggerText && <span>{triggerText}</span>}
      </button>

      {isOpen && createPortal(
        <div
          ref={dropdownRef}
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
          style={{ position: 'fixed', top: position.top, left: position.left, zIndex: 99999 }}
          className="bg-white dark:bg-gray-900 border rounded-md shadow-lg py-1 min-w-[200px]"
        >
          {filteredGroups.map((group, groupIndex) => (
            <div key={groupIndex}>
              {groupIndex > 0 && <div className="border-t my-1" />}
              {group.label && (
                <div className="px-3 py-1 text-xs text-muted-foreground font-medium uppercase tracking-wider">
                  {group.label}
                </div>
              )}
              {group.actions.map((action) => {
                const Icon = action.icon;
                const hasSubmenu = !!action.submenu?.length;
                if (hasSubmenu && action.splitSubmenu) {
                  return (
                    <div
                      key={action.id}
                      className="flex items-stretch"
                      onMouseEnter={(e) => {
                        setHoveredHint(action.hint ?? null);
                        openSubmenu(action.id, e.currentTarget.getBoundingClientRect());
                      }}
                      onMouseLeave={scheduleCloseSubmenu}
                    >
                      <button
                        onFocus={() => setHoveredHint(action.hint ?? null)}
                        onClick={(e) => { e.stopPropagation(); action.onClick(); setIsOpen(false); }}
                        disabled={action.disabled}
                        className="flex-1 min-w-0 pl-3 pr-2 py-1.5 text-sm flex items-center gap-2 text-foreground hover:bg-accent transition-colors"
                      >
                        <Icon className={`w-4 h-4 flex-shrink-0 ${iconColor(action)}`} />
                        <span className="flex-1 text-left truncate">{action.label}</span>
                      </button>
                      <button
                        aria-label="Choisir un autre statut"
                        aria-haspopup="menu"
                        onFocus={() => setHoveredHint(action.hint ?? null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          const row = (e.currentTarget.parentElement ?? e.currentTarget).getBoundingClientRect();
                          openSubmenu(action.id, row);
                        }}
                        className="px-2 border-l border-border flex items-center text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                      >
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  );
                }
                return (
                  <button
                    key={action.id}
                    onFocus={() => setHoveredHint(action.hint ?? null)}
                    onMouseEnter={(e) => {
                      setHoveredHint(action.hint ?? null);
                      if (hasSubmenu) {
                        openSubmenu(action.id, (e.currentTarget as HTMLElement).getBoundingClientRect());
                      } else {
                        scheduleCloseSubmenu();
                      }
                    }}
                    onMouseLeave={() => {
                      if (hasSubmenu) scheduleCloseSubmenu();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (action.disabled) return;
                      if (hasSubmenu) {
                        openSubmenu(action.id, e.currentTarget.getBoundingClientRect());
                      } else {
                        action.onClick();
                        setIsOpen(false);
                      }
                    }}
                    disabled={action.disabled && !action.hint}
                    aria-disabled={action.disabled || undefined}
                    className={`w-full px-3 py-1.5 text-sm flex items-center gap-2 transition-colors ${
                      action.variant === 'danger'
                        ? 'text-red-600 hover:bg-red-50 dark:hover:bg-red-950'
                        : 'text-foreground hover:bg-accent'
                    } ${action.disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <Icon className={`w-4 h-4 flex-shrink-0 ${iconColor(action)}`} />
                    <span className="flex-1 text-left">{action.label}</span>
                    {hasSubmenu && <ChevronRight className="w-3 h-3 text-muted-foreground" />}
                  </button>
                );
              })}
            </div>
          ))}
          {hasHints && hoveredHint && (
            <p role="note" className="border-t mt-1 px-3 pt-2 pb-1 text-xs leading-snug text-muted-foreground max-w-[280px]">{hoveredHint}</p>
          )}
        </div>,
        document.body
      )}

      {isOpen && openSubmenuId && activeSubmenu && createPortal(
        <div
          onMouseEnter={() => { cancelClose(); cancelCloseSubmenu(); }}
          onMouseLeave={scheduleCloseSubmenu}
          style={{ position: 'fixed', top: submenuPosition.top, left: submenuPosition.left, zIndex: 100000 }}
          className="bg-white dark:bg-gray-900 border rounded-md shadow-lg py-1 min-w-[200px]"
        >
          {activeSubmenu.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                onClick={(e) => {
                  e.stopPropagation();
                  action.onClick();
                  setIsOpen(false);
                }}
                disabled={action.disabled}
                className={`w-full px-3 py-1.5 text-sm flex items-center gap-2 transition-colors ${
                  action.variant === 'danger'
                    ? 'text-red-600 hover:bg-red-50 dark:hover:bg-red-950'
                    : 'text-foreground hover:bg-accent'
                } ${action.disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                <Icon className={`w-4 h-4 flex-shrink-0 ${iconColor(action, 'text-muted-foreground')}`} />
                <span className="flex-1 text-left">{action.label}</span>
                {action.checked && <Check className="w-3 h-3 text-primary" />}
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </>
  );
}
