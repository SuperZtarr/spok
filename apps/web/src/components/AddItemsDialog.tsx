/*
 * AddItemsDialog — modale commune « ajouter des éléments existants » (demande Thomas 2026-12-10 : uniformiser sur la
 * recherche des séances). Même forme partout : la séance (AddAgendaItemsDialog), le Process (« Ajouter d'un autre
 * espace », ProcessView) et l'Article (même bouton, ArticleComposer — remplace ArticleBrowser « Sélection multiple… »).
 * Deux moyens, l'un sous l'autre :
 * - recherche avec portée (ItemSearchPicker : cet espace, la communauté, tous mes espaces ; droits appliqués par
 *   l'API) : un clic sur le bouton d'une ligne = search.onPick, aussitôt ;
 * - parcours (prop browse, facultatif) : menu « Communauté » (communautés où l'on voit des espaces, plus « Espaces
 *   personnels » ; par défaut celle de spaceId) puis « Espace » (arborescence, orderSpacesAsTree ; par défaut spaceId),
 *   puis l'arbre de ses éléments à cocher à tout niveau (AgendaChoiceList) → « Ajouter les cochés (n) » =
 *   browse.onAdd(ids dans l'ordre de l'arbre, espace choisi). La liste est relue à chaque ouverture et changement
 *   d'espace (refetchOnMount) ; une erreur de onAdd s'affiche, la modale reste ouverte.
 * Props clés : spaceId (portée « Cet espace » et espace parcouru par défaut), communitySpaceId / excludeSpaceId (voir
 * ItemSearchPicker ; excludeSpaceId n'est jamais proposé au parcours non plus), search (props d'ItemSearchPicker),
 * browse : alreadyIds / alreadyLabel / alreadyDisabled (déjà présents chez l'appelant), defaultChecked (séance : tout
 * coché sauf le déjà-présent ; ailleurs rien), filter (éléments jamais proposés, ex. articles), intro, extra(espace)
 * (sous l'arbre : processus de l'Article), options (pied, à gauche : cases de l'Article) ; top / afterSearch : zones de
 * l'appelant (cases de la séance).
 * Règles : aucune logique propre à un appelant ici (elle passe par les props) ; textes par défaut dans
 * help/itemSearch.hints.ts (ADD_ITEMS_HINTS), ceux d'un appelant dans sa fiche d'aide.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import type { Item } from '@spok/shared';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { ItemSearchPicker, type ItemSearchPickerProps } from './ItemSearchPicker';
import { AgendaChoiceList } from './live/AgendaChoiceList';
import { buildAgendaChoices, type AgendaSelection } from './live/initialAgenda';
import { itemsApi, spacesApi } from '../lib/api';
import { groupSpacesByCommunity, orderSpacesAsTree } from '../lib/spaceGrouping';
import { HelpHint } from '../help/HelpHint';
import { ADD_ITEMS_HINTS as H } from '../help/itemSearch.hints';

export interface AddItemsBrowse {
  alreadyIds?: ReadonlySet<string>;
  alreadyLabel?: string;
  alreadyDisabled?: boolean;
  /** Tout cocher à l'arrivée de la liste (sauf alreadyIds) — sinon rien n'est coché */
  defaultChecked?: boolean;
  /** Garde un élément dans l'arbre (ex. pas d'article dans un article) */
  filter?: (item: Item) => boolean;
  intro?: string;
  onAdd: (itemIds: string[], sourceSpaceId: string) => void | Promise<void>;
  /** Contenu sous l'arbre, selon l'espace choisi */
  extra?: (sourceSpaceId: string) => ReactNode;
  /** Options du pied, à gauche des boutons */
  options?: ReactNode;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  devName: string;
  intro?: string;
  spaceId: string;
  communitySpaceId?: string;
  excludeSpaceId?: string;
  search: Omit<ItemSearchPickerProps, 'spaceId' | 'communitySpaceId' | 'excludeSpaceId' | 'autoFocus'>;
  browse?: AddItemsBrowse;
  top?: ReactNode;
  afterSearch?: ReactNode;
}

/** Valeur du menu « Communauté » pour les espaces personnels (sans communauté). */
const PERSONAL = 'personal';
const groupKey = (communityId: string | null) => communityId ?? PERSONAL;

export function AddItemsDialog({ isOpen, onClose, title, devName, intro, spaceId, communitySpaceId, excludeSpaceId, search, browse, top, afterSearch }: Props) {
  const { data: allSpaces } = useQuery({
    queryKey: ['spaces'],
    queryFn: () => spacesApi.list(),
    enabled: isOpen && !!browse,
  });
  const groups = useMemo(
    () => groupSpacesByCommunity((allSpaces ?? []).filter((s) => s.id !== excludeSpaceId)),
    [allSpaces, excludeSpaceId],
  );
  const homeGroup = groups.find((g) => g.spaces.some((s) => s.id === spaceId));

  const [communityKey, setCommunityKey] = useState<string | null>(null);
  const [sourceSpaceId, setSourceSpaceId] = useState(spaceId);
  // Réouverture : retour à l'espace de départ
  useEffect(() => {
    if (isOpen) { setCommunityKey(null); setSourceSpaceId(spaceId); }
  }, [isOpen, spaceId]);
  const currentKey = communityKey ?? (homeGroup ? groupKey(homeGroup.communityId) : null);
  const currentGroup = groups.find((g) => groupKey(g.communityId) === currentKey);
  const spaceOptions = useMemo(() => orderSpacesAsTree(currentGroup?.spaces ?? []), [currentGroup]);

  const changeCommunity = (key: string) => {
    setCommunityKey(key);
    const group = groups.find((g) => groupKey(g.communityId) === key);
    const tree = orderSpacesAsTree(group?.spaces ?? []);
    setSourceSpaceId(tree.some((e) => e.space.id === spaceId) ? spaceId : tree[0]?.space.id ?? spaceId);
  };

  const { data, isLoading } = useQuery({
    queryKey: ['items', sourceSpaceId, 'add-items-browse'],
    queryFn: () => itemsApi.list(sourceSpaceId, { pageSize: 5000 }),
    refetchOnMount: 'always',
    enabled: isOpen && !!browse,
  });
  const filter = browse?.filter;
  const choices = useMemo(
    () => buildAgendaChoices((data?.data ?? []).filter((i) => !filter || filter(i))),
    [data, filter],
  );
  const [selection, setSelection] = useState<AgendaSelection>({});
  // Sélection posée à l'arrivée de la liste (ou d'un autre espace), pas à chaque changement de alreadyIds (temps réel)
  useEffect(() => {
    const on = !!browse?.defaultChecked;
    setSelection(Object.fromEntries(choices.map((c) => [c.id, on && !browse?.alreadyIds?.has(c.id)])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices]);
  const checkedIds = choices.filter((c) => selection[c.id]).map((c) => c.id);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    if (!browse) return;
    setBusy(true);
    setError(null);
    try {
      await browse.onAdd(checkedIds, sourceSpaceId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ajout impossible');
    } finally {
      setBusy(false);
    }
  };

  const selectClass = 'h-8 min-w-0 flex-1 rounded border border-border bg-background px-2 text-sm';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} devName={devName}>
      {intro && <p className="text-sm text-muted-foreground mb-3">{intro}</p>}
      {top}
      <ItemSearchPicker {...search} autoFocus spaceId={spaceId} communitySpaceId={communitySpaceId} excludeSpaceId={excludeSpaceId} />
      {afterSearch}
      {browse && (
        <div className="mt-4 border-t border-border pt-3">
          <p className="text-sm text-muted-foreground mb-2">{browse.intro ?? H.browseIntro}</p>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <HelpHint text={H.community} className="flex-1 min-w-0 flex">
              <select aria-label="Communauté" className={selectClass} value={currentKey ?? ''} onChange={(e) => changeCommunity(e.target.value)}>
                {groups.map((g) => <option key={groupKey(g.communityId)} value={groupKey(g.communityId)}>{g.label}</option>)}
              </select>
            </HelpHint>
            <HelpHint text={H.space} className="flex-1 min-w-0 flex">
              <select aria-label="Espace" className={selectClass} value={sourceSpaceId} onChange={(e) => setSourceSpaceId(e.target.value)}>
                {spaceOptions.map(({ space, depth }) => (
                  <option key={space.id} value={space.id}>{`${'  '.repeat(depth)}${depth ? '└ ' : ''}${space.name}`}</option>
                ))}
              </select>
            </HelpHint>
          </div>
          {isLoading ? (
            <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Chargement…</div>
          ) : choices.length === 0 ? (
            <p className="text-sm text-muted-foreground p-2">{H.emptySpace}</p>
          ) : (
            <AgendaChoiceList choices={choices} selection={selection} onChange={setSelection}
              alreadyIds={browse.alreadyIds} alreadyLabel={browse.alreadyLabel} alreadyDisabled={browse.alreadyDisabled} />
          )}
          {browse.extra?.(sourceSpaceId)}
        </div>
      )}
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2 mt-4">
        {browse?.options && <div className="mr-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">{browse.options}</div>}
        {/* type="button" : la modale peut être rendue dans le <form> de la fiche — sinon le clic soumet et ferme la fiche */}
        <Button type="button" variant="bordered" onClick={onClose} disabled={busy}>{browse ? 'Annuler' : 'Fermer'}</Button>
        {browse && (
          <HelpHint text={H.addChecked}>
            <Button type="button" disabled={busy || isLoading || checkedIds.length === 0} onClick={add}>
              {busy ? 'Ajout…' : `Ajouter les cochés (${checkedIds.length})`}
            </Button>
          </HelpHint>
        )}
      </div>
    </Modal>
  );
}
