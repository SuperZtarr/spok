/*
 * LockAllToggle — case « Tout verrouiller » (demande Thomas 2026-12-06), mémorisée par navigateur (lockAll.ts).
 * Même case dans « Préparer la séance » (NewSessionDialog) et « Ajouter à la préparation » (AddAgendaItemsDialog) ;
 * elle vaut aussi pour « Ajouter à la préparation » du menu d'un élément.
 * Encadré en rouge clair (CONFIDENTIAL_STYLE) : ce qu'elle réserve est confidentiel. Texte : hints.lockAll de
 * live-window.help.ts. Aucune prop.
 */
import { Lock } from 'lucide-react';
import { PAGE_HELP } from '../../help/pageHelp';
import { CONFIDENTIAL_STYLE } from './liveStyles';
import { useLockAll } from './lockAll';

export function LockAllToggle() {
  const [locked, setLocked] = useLockAll();
  return (
    <label data-tour="live-lock-all" className={`mb-3 flex items-start gap-2 p-2 text-sm ${CONFIDENTIAL_STYLE.box}`}>
      <input type="checkbox" className="mt-0.5" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
      <span>
        <span className="inline-flex items-center gap-1 font-medium"><Lock className="h-3.5 w-3.5" /> Tout verrouiller</span>
        <span className="block text-xs text-muted-foreground">{PAGE_HELP['live-window'].hints?.lockAll}</span>
      </span>
    </label>
  );
}
