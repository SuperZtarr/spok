/**
 * ClearFieldButton — Petite croix qui vide UN champ de formulaire (demande Thomas 2026-12-25).
 * Raison d'être : un seul style et un seul geste pour effacer une valeur (fiche d'un élément, DateTimeField).
 * Props : show (le champ a une valeur ET la personne peut le modifier ; sinon rien n'est affiché), onClear,
 * title (infobulle : dit ce qui est vidé, et tout effet au-delà du champ), disabled.
 * Règles d'usage : change seulement la valeur en cours de saisie, jamais d'écriture directe — l'enregistrement reste
 * explicite. Exception : une dépendance (écrite hors Enregistrer), où la croix ouvre une confirmation. À poser À CÔTÉ du <label>, jamais dedans : un clic sur le texte du libellé déclencherait la croix.
 */
import { X } from 'lucide-react';

interface ClearFieldButtonProps {
  show: boolean;
  onClear: () => void;
  title: string;
  disabled?: boolean;
}

export function ClearFieldButton({ show, onClear, title, disabled }: ClearFieldButtonProps) {
  if (!show) return null;
  return (
    <button type="button" disabled={disabled} onClick={onClear} title={title} aria-label={title}
      className="p-1 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50">
      <X className="w-3.5 h-3.5" />
    </button>
  );
}
