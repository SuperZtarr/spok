/* Confirmation d'un élément glissé vers un autre espace (élément SPOK cmxd789b4006t23kgt7jmz3v5, 2026-12-09) :
 * « Déplacer » (action par défaut, focus → Entrée) ou « Dupliquer » (une copie dans l'espace d'arrivée, l'original reste).
 * Utilisée par SpacePage (glisser en Kanban, Types, carte mentale) et Layout (glisser sur un espace de la barre latérale).
 * Props : drop = élément et espace d'arrivée (null = fermée) ; childCount > 0 affiche « Inclure les N descendants »
 * (coché à chaque ouverture) ; childCount absent (barre latérale, enfants inconnus) = les enfants partent toujours,
 * sans case. onChoose(mode, includeChildren) lance l'action ; onClose annule.
 * Aide : clés confirm / dropMode / dropChildren de components/help/move-to-space.help.ts (rappels pageHint).
 * Ne pas y mettre la logique d'appel API : chaque appelant garde la sienne (invalidations, statut de colonne). */
import { useEffect, useState } from 'react';
import { FolderInput } from 'lucide-react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { HelpHint } from '../help/HelpHint';
import { pageHint } from '../help/pageHint';

export type CrossSpaceDropMode = 'move' | 'duplicate';

export interface CrossSpaceDrop {
  itemTitle: string;
  targetSpaceName: string;
  /** Nombre de descendants ; absent = inconnu (les enfants suivent toujours) */
  childCount?: number;
}

interface CrossSpaceDropDialogProps {
  drop: CrossSpaceDrop | null;
  onChoose: (mode: CrossSpaceDropMode, includeChildren: boolean) => void;
  onClose: () => void;
}

export function CrossSpaceDropDialog({ drop, onChoose, onClose }: CrossSpaceDropDialogProps) {
  const [includeChildren, setIncludeChildren] = useState(true);
  // Chaque dépôt repart avec les descendants inclus (même règle que la modale Déplacer)
  useEffect(() => { if (drop) setIncludeChildren(true); }, [drop]);

  const childCount = drop?.childCount ?? 0;
  const choose = (mode: CrossSpaceDropMode) => onChoose(mode, childCount > 0 ? includeChildren : true);

  return (
    <Modal isOpen={!!drop} onClose={onClose} title="Déplacer vers un autre espace" size="small" devName="CrossSpaceDropDialog">
      {drop && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 p-3 bg-muted rounded-md">
            <FolderInput className="w-4 h-4 text-muted-foreground flex-shrink-0" />
            <span className="font-semibold truncate">{drop.itemTitle}</span>
          </div>
          <p className="text-sm">
            Vers <strong>{drop.targetSpaceName}</strong> : le déplacer, ou y poser une copie en le laissant ici ?
          </p>

          {childCount > 0 && (
            <HelpHint text={pageHint('move-to-space', 'dropChildren')} className="inline-flex">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={includeChildren}
                  onChange={(e) => setIncludeChildren(e.target.checked)}
                  className="w-4 h-4 rounded"
                />
                <span>Inclure les {childCount} descendant{childCount > 1 ? 's' : ''}</span>
              </label>
            </HelpHint>
          )}

          <div className="flex flex-col gap-2 pt-2">
            <HelpHint text={pageHint('move-to-space', 'confirm')} className="flex">
              <Button className="w-full" data-autofocus onClick={() => choose('move')}>
                Déplacer
              </Button>
            </HelpHint>
            <HelpHint text={pageHint('move-to-space', 'dropMode')} className="flex">
              <Button variant="bordered" className="w-full" onClick={() => choose('duplicate')}>
                Dupliquer
              </Button>
            </HelpHint>
            <Button variant="ghost" className="w-full" onClick={onClose}>
              Annuler
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
