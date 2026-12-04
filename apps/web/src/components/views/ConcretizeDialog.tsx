/*
 * ConcretizeDialog — « Concrétiser… » d'une case du canevas Schéma (2026-12-03) : la case (élément SPOK) change de type
 * sur place vers une activité (Tâche, Projet, Réunion, Période : concretizeTargetTypes, registre des types) et reçoit
 * ses dates ; elle reste sur le schéma, avec ses relations, et apparaît aussitôt dans le planning (Gantt, listes).
 * Champs de date dérivés du registre : profil `task` → échéance ; sinon début / fin ; `timed` (Réunion) → date et heure.
 * Props : item (titre, type courant), onConfirm(type, dates) — l'appelant (ProcessView) enregistre par itemsApi.update
 * dans l'espace de l'élément ; onClose. Textes : process.help.ts (hints concretize*).
 */
import { useState } from 'react';
import { concretizeTargetTypes, getItemTypeDef, type ItemType } from '@spok/shared';
import { Modal } from '../ui/Modal';
import { getTypeIcon } from '../../constants/ui';
import { help as processHelp } from './help/process.help';

const PH = processHelp.hints!;

export type ConcretizeDates = { startDate?: string | null; endDate?: string | null; dueDate?: string | null };

interface ConcretizeDialogProps {
  item: { title: string; type: string };
  onConfirm: (type: ItemType, dates: ConcretizeDates) => Promise<void> | void;
  onClose: () => void;
}

/** Valeur d'un champ date ou date-heure → ISO (null si vide) */
const toIso = (v: string) => (v ? new Date(v).toISOString() : null);

export function ConcretizeDialog({ item, onConfirm, onClose }: ConcretizeDialogProps) {
  const targets = concretizeTargetTypes();
  const [type, setType] = useState<ItemType>(targets.includes(item.type as ItemType) ? item.type as ItemType : 'TASK');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const def = getItemTypeDef(type);
  const isTask = def?.display === 'task';
  const inputType = def?.timed ? 'datetime-local' : 'date';
  const invalid = !isTask && !!start && !!end && new Date(start) > new Date(end);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(type, isTask ? { dueDate: toIso(due) } : { startDate: toIso(start), endDate: toIso(end) });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const field = 'w-full h-8 px-2 rounded border border-border bg-background text-sm';
  return (
    <Modal isOpen onClose={onClose} title={`Concrétiser « ${item.title || 'Sans titre'} »`} size="small" devName="ConcretizeDialog">
      <div className="space-y-3 text-sm">
        <p className="text-muted-foreground">{PH.concretizeIntro}</p>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Type">
          {targets.map((t) => {
            const Icon = getTypeIcon(t);
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={type === t}
                onClick={() => setType(t)}
                className={`flex items-center gap-2 h-9 px-2 rounded border text-left ${type === t ? 'border-primary bg-primary/10 font-medium' : 'border-border hover:bg-accent'}`}
              >
                <Icon className="w-4 h-4 flex-shrink-0" /> {getItemTypeDef(t)?.label}
              </button>
            );
          })}
        </div>
        {isTask ? (
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Échéance</span>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={field} />
          </label>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-xs text-muted-foreground">Début</span>
              <input type={inputType} value={start} onChange={(e) => setStart(e.target.value)} className={field} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-muted-foreground">Fin</span>
              <input type={inputType} value={end} onChange={(e) => setEnd(e.target.value)} className={field} />
            </label>
          </div>
        )}
        {invalid && <p className="text-xs text-destructive">{PH.concretizeDateOrder}</p>}
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="h-8 px-3 rounded text-sm hover:bg-accent">Annuler</button>
          <button
            type="button"
            onClick={submit}
            disabled={busy || invalid}
            className="h-8 px-3 rounded text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            Concrétiser
          </button>
        </div>
      </div>
    </Modal>
  );
}
