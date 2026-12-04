/*
 * FitViewButton — bouton « Tout voir » des vues spatiales ou temporelles : recadre l'affichage pour montrer tout le
 * contenu, SANS rien modifier (décision Thomas 2026-12-04 : « Ajuster » de la Loupe, « Tout voir » de la carte mentale,
 * « Tout le projet » du Gantt, « Recentrer » du Graphe et de la carte des relations faisaient la même chose sous cinq
 * noms, à cinq endroits).
 * Place : barre de la vue (#view-header), à droite, juste avant Légende / « ? » / Export. Violet, famille
 * « réorganisation » de constants/actionColors (décision Thomas 2026-12-04), comme « Réorganiser » — mais lui ne
 * déplace rien : il recadre seulement.
 * Props : onClick (recadrage propre à la vue), hint (rappel fonctionnel de la fiche d'aide, obligatoire), data-tour
 * (repère du tour, en LITTÉRAL chez l'appelant : help/coverage.test.ts ne lit que les littéraux), disabled.
 * Libellé en vh-label : icône seule quand la barre manque de place, nom gardé par aria-label et l'infobulle.
 */
import { Maximize2 } from 'lucide-react';
import { HelpHint } from '../../help/HelpHint';
import { ACTION_BUTTON_CLASS } from '../../constants/actionColors';

interface FitViewButtonProps {
  onClick: () => void;
  hint: string | undefined;
  'data-tour'?: string;
  disabled?: boolean;
}

export const FIT_VIEW_LABEL = 'Tout voir';

export function FitViewButton({ onClick, hint, 'data-tour': dataTour, disabled }: FitViewButtonProps) {
  return (
    <HelpHint text={hint} className="inline-flex flex-shrink-0">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={FIT_VIEW_LABEL}
        data-tour={dataTour}
        className={`${ACTION_BUTTON_CLASS.reorganize} disabled:cursor-not-allowed`}
      >
        <Maximize2 className="w-3.5 h-3.5 flex-shrink-0" />
        <span className="vh-label">{FIT_VIEW_LABEL}</span>
      </button>
    </HelpHint>
  );
}
