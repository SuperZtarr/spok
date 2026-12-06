/*
 * AddAgendaItemsDialog — « Ajouter des éléments » du panneau Préparation (AgendaPanel). Deux moyens :
 * - recherche avec portée (ItemSearchPicker : cet espace, la communauté, tous mes espaces, selon les droits de chacun) :
 *   « Ajouter » → live.addToAgenda, immédiat, sans ses sous-éléments ; ouverte à tout membre de la séance (demande Thomas 2026-11-04) ;
 * - animateur/présentateurs seulement : ajout groupé des éléments d'un espace, toute l'arborescence à cocher à
 *   n'importe quel niveau (même liste que « Préparer la séance », AgendaChoiceList — 2026-12-04, auparavant premier
 *   niveau + enfants directs). Déjà dans la préparation = marqués et décochés, les nouveaux cochés.
 *   Espace choisi par deux menus (demande Thomas 2026-12-04) : « Communauté » (communautés où l'utilisateur voit des
 *   espaces, plus « Espaces personnels » ; par défaut celle de l'espace parent) puis « Espace » (ses espaces en
 *   arborescence, orderSpacesAsTree ; par défaut l'espace parent, sinon le premier). L'espace de séance n'est jamais
 *   proposé (l'API le refuse : pas de copie de copie).
 *   « Ajouter » → live.addToAgendaBulk(items, sourceSpaceId) : ajoutés en fin de préparation, dans l'ordre de la liste ;
 *   l'API vérifie le droit de lecture de l'espace choisi. Un invité n'a pas accès à l'espace parent : cette liste ne
 *   lui est pas proposée (l'API refuserait).
 * Case « Ajouter comme note du présentateur » (2026-12-05, en tête, vaut pour les deux moyens) : les lignes ajoutées
 * sont des notes (presenterNote) — jamais affichées ni copiées, montrées à l'animateur et à leur auteur (hint
 * addAgendaPresenterNote).
 * Versions d'un item (demande Thomas 2026-12-05 : même item, une image par version) : dans la recherche, un élément déjà
 * dans la préparation garde un bouton « Ajouter une version » (l'API l'insère après sa dernière version) ; case
 * « Choisir ce qui est diffusé » (cochée par défaut, sans objet pour une note) : chaque ajout par la recherche ouvre
 * AgendaShareDialog sur la ligne créée. Hint addAgendaVersions.
 * Case « Tout verrouiller » (LockAllToggle, 2026-12-06, mémorisée) : lignes ajoutées sans description ni contenu
 * diffusés, à publier en direct pièce par pièce (appliqué dans useLiveSession).
 * Dans les deux cas, l'utilisateur est le présentateur des lignes ajoutées. Annuler : la liste cochée n'est pas ajoutée.
 * Props : state (séance : espace parent, préparation actuelle), live (handle useLiveSession), onClose.
 * La liste des items est relue à chaque ouverture et à chaque changement d'espace (refetchOnMount) : c'est l'intérêt
 * — les éléments ajoutés depuis.
 * Textes d'aide : hints addAgendaSearch et addAgendaIntro de components/help/live-window.help.ts.
 * Zones confidentielles en rouge clair (CONFIDENTIAL_STYLE, liveStyles.ts — 2026-12-05).
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Lock } from 'lucide-react';
import type { LiveAgendaItem, LiveSessionState } from '@spok/shared';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { ItemSearchPicker } from '../ItemSearchPicker';
import { itemsApi, spacesApi } from '../../lib/api';
import { groupSpacesByCommunity, orderSpacesAsTree } from '../../lib/spaceGrouping';
import type { LiveSessionHandle } from '../../hooks/useLiveSession';
import { PAGE_HELP } from '../../help/pageHelp';
import { AgendaChoiceList } from './AgendaChoiceList';
import { AgendaShareDialog } from './AgendaShareDialog';
import { LockAllToggle } from './LockAllToggle';
import { CONFIDENTIAL_STYLE } from './liveStyles';
import { buildAgendaChoices, defaultSelection, toAgendaPayload, type AgendaSelection } from './initialAgenda';

interface Props { state: LiveSessionState; live: LiveSessionHandle; onClose: () => void }

/** Valeur du menu « Communauté » pour les espaces personnels (sans communauté). */
const PERSONAL = 'personal';

export function AddAgendaItemsDialog({ state, live, onClose }: Props) {
  const parentSpaceId = state.session.parentSpaceId;
  const canListParent = state.myRole !== 'PARTICIPANT';
  const hints = PAGE_HELP['live-window'].hints;

  // Espaces visibles, regroupés par communauté — sans l'espace de séance
  const { data: allSpaces } = useQuery({
    queryKey: ['spaces'],
    queryFn: () => spacesApi.list(),
    enabled: canListParent,
  });
  const groups = useMemo(
    () => groupSpacesByCommunity((allSpaces ?? []).filter((s) => s.id !== state.session.spaceId)),
    [allSpaces, state.session.spaceId],
  );
  const groupKey = (communityId: string | null) => communityId ?? PERSONAL;
  const parentGroup = groups.find((g) => g.spaces.some((s) => s.id === parentSpaceId));

  const [communityKey, setCommunityKey] = useState<string | null>(null);
  const [sourceSpaceId, setSourceSpaceId] = useState(parentSpaceId);
  const currentKey = communityKey ?? (parentGroup ? groupKey(parentGroup.communityId) : null);
  const currentGroup = groups.find((g) => groupKey(g.communityId) === currentKey);
  const spaceOptions = useMemo(() => orderSpacesAsTree(currentGroup?.spaces ?? []), [currentGroup]);

  const changeCommunity = (key: string) => {
    setCommunityKey(key);
    const group = groups.find((g) => groupKey(g.communityId) === key);
    const tree = orderSpacesAsTree(group?.spaces ?? []);
    setSourceSpaceId(tree.some((e) => e.space.id === parentSpaceId) ? parentSpaceId : tree[0]?.space.id ?? parentSpaceId);
  };

  const { data, isLoading } = useQuery({
    queryKey: ['items', sourceSpaceId, 'live-initial-agenda'],
    queryFn: () => itemsApi.list(sourceSpaceId, { pageSize: 5000 }),
    refetchOnMount: 'always',
    enabled: canListParent,
  });
  const alreadyIds = useMemo(() => new Set(state.agenda.map((a) => a.sourceItemId)), [state.agenda]);
  const choices = useMemo(() => buildAgendaChoices(data?.data ?? []), [data]);
  const [selection, setSelection] = useState<AgendaSelection>({});
  // Sélection par défaut posée à l'arrivée de la liste (ou d'un autre espace), pas à chaque changement de la préparation (temps réel)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setSelection(defaultSelection(choices, alreadyIds)); }, [choices]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Les éléments ajoutés deviennent des notes du présentateur (jamais diffusées)
  const [presenterNote, setPresenterNote] = useState(false);
  // Versions d'un item (2026-12-05) : chaque ajout par la recherche ouvre « Diffuser » sur la ligne créée
  const [chooseShare, setChooseShare] = useState(true);
  const [sharing, setSharing] = useState<LiveAgendaItem | null>(null);
  const pickFromSearch = async (hit: { id: string; spaceId: string }) => {
    const before = new Set(state.agenda.map((a) => a.id));
    const agenda = await live.addToAgenda(hit.id, hit.spaceId, presenterNote);
    const added = agenda.find((a) => !before.has(a.id));
    if (chooseShare && !presenterNote && added) setSharing(added);
  };
  const payload = toAgendaPayload(choices, selection);

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await live.addToAgendaBulk(payload, sourceSpaceId === parentSpaceId ? undefined : sourceSpaceId, presenterNote);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ajout impossible');
    } finally {
      setBusy(false);
    }
  };

  const selectClass = 'h-8 min-w-0 flex-1 rounded border border-border bg-background px-2 text-sm';

  return (
    <Modal isOpen onClose={onClose} title="Ajouter à la préparation" devName="AddAgendaItemsDialog">
      <p className="text-sm text-muted-foreground mb-3">{hints?.addAgendaSearch}</p>
      {/* Descriptions réservées dès l'ajout (2026-12-06) : préférence mémorisée, vaut pour tous les ajouts */}
      <LockAllToggle />
      {/* Note du présentateur (2026-12-05) : vaut pour les deux moyens d'ajout ci-dessous */}
      <label data-tour="live-add-presenter-note" className={`mb-3 flex items-start gap-2 p-2 text-sm ${CONFIDENTIAL_STYLE.box}`}>
        <input type="checkbox" className="mt-0.5" checked={presenterNote} onChange={(e) => setPresenterNote(e.target.checked)} />
        <span>
          <span className="inline-flex items-center gap-1 font-medium"><Lock className="h-3.5 w-3.5" /> Ajouter comme note du présentateur</span>
          <span className="block text-xs text-muted-foreground">{hints?.addAgendaPresenterNote}</span>
        </span>
      </label>
      <ItemSearchPicker
        autoFocus
        spaceId={parentSpaceId}
        communitySpaceId={state.session.spaceId}
        excludeSpaceId={state.session.spaceId}
        doneIds={alreadyIds}
        doneActionLabel="Ajouter une version"
        defaultScope={canListParent ? 'space' : 'community'}
        actionLabel="Ajouter"
        onPick={pickFromSearch}
      />
      {/* Versions d'un item (2026-12-05) : choisir aussitôt ce que la nouvelle ligne diffuse */}
      <label data-tour="live-add-choose-share" className={`mt-2 flex items-start gap-2 text-sm ${presenterNote ? 'opacity-50' : ''}`}>
        <input type="checkbox" className="mt-0.5" checked={chooseShare} disabled={presenterNote} onChange={(e) => setChooseShare(e.target.checked)} />
        <span>
          <span className="font-medium">Choisir ce qui est diffusé</span>
          <span className="block text-xs text-muted-foreground">{hints?.addAgendaVersions}</span>
        </span>
      </label>
      {sharing && (
        <AgendaShareDialog sessionId={state.session.id} row={sharing}
          onSave={(share) => live.setAgendaShare(sharing.id, share)} onClose={() => setSharing(null)} />
      )}
      {canListParent && (
        <div className="mt-4 border-t border-border pt-3">
          <p className="text-sm text-muted-foreground mb-2">{hints?.addAgendaIntro}</p>
          {/* Espace des éléments à cocher : communauté puis espace (2026-12-04) */}
          <div data-tour="live-add-source" className="mb-3 flex flex-wrap items-center gap-2">
            <select aria-label="Communauté" className={selectClass} value={currentKey ?? ''} onChange={(e) => changeCommunity(e.target.value)}>
              {groups.map((g) => <option key={groupKey(g.communityId)} value={groupKey(g.communityId)}>{g.label}</option>)}
            </select>
            <select aria-label="Espace" className={selectClass} value={sourceSpaceId} onChange={(e) => setSourceSpaceId(e.target.value)}>
              {spaceOptions.map(({ space, depth }) => (
                <option key={space.id} value={space.id}>
                  {`${'  '.repeat(depth)}${depth ? '└ ' : ''}${space.name}${space.id === parentSpaceId ? ' (espace de la séance)' : ''}`}
                </option>
              ))}
            </select>
          </div>
          {isLoading ? (
            <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Chargement…</div>
          ) : choices.length === 0 ? (
            <p className="text-sm text-muted-foreground p-2">Cet espace ne contient aucun élément.</p>
          ) : (
            <AgendaChoiceList choices={choices} selection={selection} onChange={setSelection} alreadyIds={alreadyIds} />
          )}
        </div>
      )}
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
      <div className="flex justify-end gap-2 mt-4">
        <Button type="button" variant="bordered" onClick={onClose} disabled={busy}>{canListParent ? 'Annuler' : 'Fermer'}</Button>
        {canListParent && (
          <Button type="button" disabled={busy || isLoading || payload.length === 0} onClick={add}>
            {busy ? 'Ajout…' : `Ajouter les cochés (${payload.length})`}
          </Button>
        )}
      </div>
    </Modal>
  );
}
