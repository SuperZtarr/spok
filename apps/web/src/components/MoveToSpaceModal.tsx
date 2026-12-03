/* Déplacement d'un item vers un autre espace : sélecteur groupé par communauté (route bulk-move, item-move.ts).
 * Props : currentSpaceId (espace de départ), itemIds (éléments à déplacer).
 * Aide : fiche components/help/move-to-space.help.ts (« ? », tour move-targets / move-children / move-confirm,
 * rappels pageHint sur « Inclure les éléments enfants » et « Déplacer »).
 * Chaque ouverture repart à zéro (aucun espace coché, recherche vide, enfants inclus) : le composant reste monté
 * entre deux déplacements, l'ancien choix ne doit pas rester coché.
 * Après déplacement : TOUTES les listes ['items'] sont périmées (origine, cible, parents qui les incluent). */
import { useState, useMemo, useRef, useEffect } from 'react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { X, FolderInput, Loader2, Search } from 'lucide-react';
import { spacesApi, itemsApi } from '../lib/api';
import { groupSpacesByCommunity } from '../lib/spaceGrouping';
import { Button } from './ui/Button';
import { DevModalBadge } from './ui/DevModalBadge';
import { PageHelpButton } from '../help/PageHelpButton';
import { HelpHint } from '../help/HelpHint';
import { pageHint } from '../help/pageHint';

interface MoveToSpaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentSpaceId: string;
  itemIds?: string[];  // Si fourni, utilise ces IDs au lieu du selection store
}

export function MoveToSpaceModal({ isOpen, onClose, currentSpaceId, itemIds }: MoveToSpaceModalProps) {
  const queryClient = useQueryClient();
  const [selectedSpaceId, setSelectedSpaceId] = useState<string>('');
  const [includeChildren, setIncludeChildren] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setSelectedSpaceId('');
    setIncludeChildren(true);
    setSearchQuery('');
  }, [isOpen]);

  const effectiveIds = itemIds || [];

  const { data: spaces, isLoading: spacesLoading } = useQuery({
    queryKey: ['spaces'],
    queryFn: () => spacesApi.list(),
    enabled: isOpen,
  });

  const bulkMoveMutation = useMutation({
    mutationFn: () =>
      itemsApi.bulkMove(currentSpaceId, {
        itemIds: effectiveIds,
        targetSpaceId: selectedSpaceId,
        includeChildren,
      }),
    onSuccess: () => {
      // Toutes les listes d'éléments : l'élément peut venir d'un sous-espace affiché dans currentSpaceId, et les
      // espaces parents qui incluent l'origine ou la cible gardaient sinon l'ancien contenu (bug cmx7c31ek005h6tl9w2v6r1gu)
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['space', currentSpaceId] });
      queryClient.invalidateQueries({ queryKey: ['space', selectedSpaceId] });
      // La place dans le process (positions, couloirs) a changé d'espace côté API (processPlacement.ts)
      for (const id of [currentSpaceId, selectedSpaceId]) {
        queryClient.invalidateQueries({ queryKey: ['process-nodes', id] });
        queryClient.invalidateQueries({ queryKey: ['process-lanes', id] });
      }
      onClose();
    },
  });

  const availableSpaces = spaces?.filter((s) => s.id !== currentSpaceId) || [];

  const filteredSpaces = useMemo(() => {
    if (!searchQuery.trim()) return availableSpaces;
    const query = searchQuery.toLowerCase();
    return availableSpaces.filter((s) =>
      s.name.toLowerCase().includes(query) ||
      (s.community?.name && s.community.name.toLowerCase().includes(query))
    );
  }, [availableSpaces, searchQuery]);

  const spaceGroups = useMemo(() => groupSpacesByCommunity(filteredSpaces), [filteredSpaces]);

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, isOpen);
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <div ref={dialogRef} className="outline-none relative bg-card border rounded-lg shadow-xl w-[75vw] max-w-none mx-4 p-4" style={{ height: '75vh', display: 'flex', flexDirection: 'column' }}>
        <button
          onClick={onClose}
          className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
          title="Fermer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-6">
          <FolderInput className="w-6 h-6 text-primary" />
          <h2 className="text-xl font-semibold">
            Déplacer vers un autre espace
          </h2>
          <DevModalBadge name="MoveToSpaceModal" />
          <div className="ml-auto mr-8"><PageHelpButton pageKey="move-to-space" /></div>
        </div>

        <p className="text-sm text-muted-foreground mb-4">
          {effectiveIds.length} élément{effectiveIds.length > 1 ? 's' : ''} sélectionné{effectiveIds.length > 1 ? 's' : ''}
        </p>

        {spacesLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : availableSpaces.length === 0 ? (
          <p className="text-muted-foreground text-center py-8">
            Aucun autre espace disponible
          </p>
        ) : (
          <>
            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="Rechercher un espace..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                autoFocus
              />
            </div>

            {filteredSpaces.length === 0 ? (
              <p className="text-muted-foreground text-center py-6 text-sm">
                Aucun espace trouvé
              </p>
            ) : (
            <div className="flex-1 overflow-y-auto mb-4" data-tour="move-targets" data-help-zone="move-to-space:cibles">
              {spaceGroups.map((group) => (
                <div key={group.communityId || '_personal'}>
                  <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1 py-1.5 sticky top-0 bg-card">
                    {group.label}
                  </div>
                  <div className="flex flex-wrap">
                    {group.spaces.map((space) => (
                      <label
                        key={space.id}
                        className={`flex items-center gap-2 px-2 py-1 rounded cursor-pointer transition-colors w-auto max-w-xs ${
                          selectedSpaceId === space.id
                            ? 'bg-primary/10 text-primary'
                            : 'hover:bg-accent'
                        }`}
                      >
                        <input
                          type="radio"
                          name="targetSpace"
                          value={space.id}
                          checked={selectedSpaceId === space.id}
                          onChange={(e) => setSelectedSpaceId(e.target.value)}
                          className="w-3.5 h-3.5 flex-shrink-0"
                        />
                        <span className="text-sm truncate">{space.name}</span>
                        <span className="text-xs text-muted-foreground ml-auto flex-shrink-0">{space.type === 'PERSONAL' ? 'Personnel' : 'Groupe'}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            )}

            <HelpHint text={pageHint('move-to-space', 'includeChildren')} className="inline-flex self-start mb-3">
              <label className="flex items-center gap-2 text-sm" data-tour="move-children">
                <input
                  type="checkbox"
                  checked={includeChildren}
                  onChange={(e) => setIncludeChildren(e.target.checked)}
                  className="w-4 h-4 rounded"
                />
                <span>Inclure les éléments enfants</span>
              </label>
            </HelpHint>
          </>
        )}

        <div className="flex gap-2 justify-end">
          <Button variant="bordered" onClick={onClose}>
            Annuler
          </Button>
          <HelpHint text={pageHint('move-to-space', 'confirm')}>
            <Button
              data-tour="move-confirm"
              onClick={() => bulkMoveMutation.mutate()}
              disabled={!selectedSpaceId || bulkMoveMutation.isPending}
            >
              {bulkMoveMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Déplacement...
                </>
              ) : (
                'Déplacer'
              )}
            </Button>
          </HelpHint>
        </div>

        {bulkMoveMutation.isError && (
          <p className="mt-4 text-sm text-destructive text-center">
            Erreur lors du déplacement. Veuillez réessayer.
          </p>
        )}
      </div>
    </div>
  );
}
