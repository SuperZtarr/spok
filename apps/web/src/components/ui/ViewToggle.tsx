/*
 * ViewToggle — option d'affichage oui / non d'une barre de vue (#view-header), présentation UNIQUE pour toutes les vues
 * (décision Thomas 2026-12-04 : Chemin critique du Gantt, colonnes vides du Kanban, Relations de la carte mentale…
 * avaient trois présentations différentes — bouton enfoncé, bouton encadré rouge, case à cocher).
 * Rendu : petit interrupteur + icône + libellé (vh-label : réduit à l'interrupteur et l'icône quand la barre manque de
 * place, le nom reste dans aria-label et l'infobulle), gris — ce n'est pas une action (pas de famille de couleur,
 * constants/actionColors) ; activé = interrupteur foncé et texte foncé.
 * Props : checked, onChange(valeur), label (TOUJOURS positif, « activé = affiché » : « Colonnes vides », « Éléments
 * sans date » — jamais « Masquer … » ; l'appelant inverse son état si besoin), icon (lucide, facultatif), hint
 * (rappel fonctionnel de la fiche d'aide, HelpHint), data-tour (repère du tour, facultatif, en littéral), disabled.
 * Usage : uniquement pour un réglage d'affichage d'une vue ; pas pour une liste de choix multiples dans un panneau
 * (types de liens, communautés…), qui reste en cases à cocher. Ne pas recréer d'interrupteur ailleurs.
 */
import type { ComponentType } from 'react';
import { HelpHint } from '../../help/HelpHint';

interface ViewToggleProps {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  hint?: string;
  /** Repère du tour, écrit en LITTÉRAL par l'appelant (`data-tour="x"`) : help/coverage.test.ts ne lit que les littéraux */
  'data-tour'?: string;
  disabled?: boolean;
}

export function ViewToggle({ checked, onChange, label, icon: Icon, hint, 'data-tour': dataTour, disabled }: ViewToggleProps) {
  return (
    <HelpHint text={hint} className="inline-flex flex-shrink-0">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-tour={dataTour}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`inline-flex items-center gap-1.5 h-7 px-2 rounded text-xs font-medium transition-colors hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed ${checked ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
      >
        <span aria-hidden className={`relative inline-block w-6 h-3.5 rounded-full flex-shrink-0 transition-colors ${checked ? 'bg-foreground/80' : 'bg-input'}`}>
          <span className={`absolute top-0.5 left-0.5 w-2.5 h-2.5 rounded-full bg-background shadow-sm transition-transform ${checked ? 'translate-x-2.5' : ''}`} />
        </span>
        {Icon && <Icon className="w-3.5 h-3.5 flex-shrink-0" />}
        <span className="vh-label">{label}</span>
      </button>
    </HelpHint>
  );
}
