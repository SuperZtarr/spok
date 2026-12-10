/*
 * AgendaChoiceList — liste à cocher, en arborescence, des éléments d'un espace pour une préparation de séance, avec
 * « Tout cocher / Tout décocher ». Partagée par « Préparer la séance » (NewSessionDialog) et l'ajout groupé à une
 * séance existante (AddAgendaItemsDialog) : ne pas la recopier.
 * Arborescence complète (demande Thomas 2026-12-04, remplace « avec ses N sous-éléments » limité aux enfants directs) :
 * chaque élément est indenté selon sa profondeur ; un parent a une flèche pour déplier / replier ses enfants (replié
 * par défaut : on voit le premier niveau) et affiche « cochés/total sous-éléments ». Cocher ou décocher un parent fait
 * de même pour toute sa descendance (toggleChoice), puis on ajuste ligne par ligne à n'importe quel niveau.
 * Props : choices (buildAgendaChoices), selection / onChange (état tenu par l'appelant, defaultSelection) ;
 * alreadyIds (facultatif) : éléments déjà présents chez l'appelant, marqués alreadyLabel (défaut « déjà dans la
 * préparation ») ; cochables, sauf alreadyDisabled (article, process : un élément n'y figure qu'une fois — 2026-12-10).
 * Aussi utilisée par la modale commune d'ajout AddItemsDialog (séance, Process, Article — 2026-12-10).
 * Liste vide : rien n'est rendu ici, l'appelant affiche son propre message.
 */
import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { toggleChoice, type AgendaChoice, type AgendaSelection } from './initialAgenda';

interface Props {
  choices: AgendaChoice[];
  selection: AgendaSelection;
  onChange: (next: AgendaSelection) => void;
  alreadyIds?: ReadonlySet<string>;
  /** Mention d'un élément de alreadyIds (défaut : « déjà dans la préparation ») */
  alreadyLabel?: string;
  /** Éléments de alreadyIds non cochables (jamais cochés par « Tout cocher » ni par leur parent) */
  alreadyDisabled?: boolean;
}

export function AgendaChoiceList({ choices, selection, onChange, alreadyIds, alreadyLabel = 'déjà dans la préparation', alreadyDisabled }: Props) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const locked = (id: string) => !!alreadyDisabled && !!alreadyIds?.has(id);
  // Un élément bloqué reste décoché, quoi qu'on coche autour de lui
  const withoutLocked = (next: AgendaSelection) => (alreadyDisabled && alreadyIds
    ? Object.fromEntries(Object.entries(next).map(([id, v]) => [id, v && !alreadyIds.has(id)]))
    : next);
  const setAll = (checked: boolean) => onChange(withoutLocked(Object.fromEntries(choices.map((c) => [c.id, checked]))));
  const checkedCount = choices.filter((c) => selection[c.id]).length;
  const toggleExpand = (id: string) => setExpanded((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // Lignes visibles : ordre de l'arbre, un enfant n'apparaît que si son parent est visible et déplié
  const visible = new Set<string>();
  const rows = choices.filter((c) => {
    const show = !c.parentId || (visible.has(c.parentId) && expanded.has(c.parentId));
    if (show) visible.add(c.id);
    return show;
  });

  return (
    <>
      <div className="flex items-center gap-3 mb-2 text-xs">
        <button type="button" className="hover:underline" onClick={() => setAll(true)}>Tout cocher</button>
        <button type="button" className="hover:underline" onClick={() => setAll(false)}>Tout décocher</button>
        <span className="ml-auto text-muted-foreground">{checkedCount}/{choices.length} sélectionné{checkedCount > 1 ? 's' : ''}</span>
      </div>
      <ul className="max-h-[50vh] overflow-auto divide-y divide-border border border-border rounded-md">
        {rows.map((c) => {
          const total = c.descendantIds.length;
          const checkedBelow = total ? c.descendantIds.filter((id) => selection[id]).length : 0;
          const isOpen = expanded.has(c.id);
          return (
            <li key={c.id} className="flex items-center gap-1.5 pr-3 py-1.5 text-sm" style={{ paddingLeft: `${8 + c.depth * 18}px` }}>
              {total > 0 ? (
                <button type="button" aria-label={isOpen ? 'Replier' : 'Déplier'} aria-expanded={isOpen}
                  className="p-0.5 rounded hover:bg-accent text-muted-foreground flex-shrink-0" onClick={() => toggleExpand(c.id)}>
                  {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </button>
              ) : (
                <span className="w-[18px] flex-shrink-0" />
              )}
              <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                <input type="checkbox" checked={!!selection[c.id]} disabled={locked(c.id)}
                  onChange={(e) => onChange(withoutLocked(toggleChoice(selection, c, e.target.checked)))} />
                <span className="truncate">{c.title}</span>
                {alreadyIds?.has(c.id) && (
                  <span className="flex-shrink-0 text-xs text-muted-foreground">· {alreadyLabel}</span>
                )}
              </label>
              {total > 0 && (
                <span className="flex-shrink-0 text-xs text-muted-foreground tabular-nums">
                  {checkedBelow}/{total} sous-élément{total > 1 ? 's' : ''}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
