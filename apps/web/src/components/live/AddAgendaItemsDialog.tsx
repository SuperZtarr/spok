/*
 * AddAgendaItemsDialog — « Ajouter des éléments » du panneau Préparation (AgendaPanel). Forme commune AddItemsDialog
 * (2026-12-10 : la même modale sert au Process et à l'Article) ; ici, ce qui est propre à la séance. Deux moyens :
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
 * Aucun réglage de diffusion à l'ajout (refonte 2026-12-19) : il se fait dans la régie, selon le mode de la séance. Un
 * élément déjà dans la préparation n'est pas ajouté une seconde fois.
 * Dans les deux cas, l'utilisateur est le présentateur des lignes ajoutées. Annuler : la liste cochée n'est pas ajoutée.
 * Props : state (séance : espace parent, préparation actuelle), live (handle useLiveSession), onClose.
 * La liste des items est relue à chaque ouverture et à chaque changement d'espace (refetchOnMount, AddItemsDialog) :
 * c'est l'intérêt — les éléments ajoutés depuis.
 * Textes d'aide : hints addAgendaSearch et addAgendaIntro de components/help/live-window.help.ts.
 */
import { useMemo } from 'react';
import type { LiveSessionState } from '@spok/shared';
import { AddItemsDialog } from '../AddItemsDialog';
import type { LiveSessionHandle } from '../../hooks/useLiveSession';
import { PAGE_HELP } from '../../help/pageHelp';

interface Props { state: LiveSessionState; live: LiveSessionHandle; onClose: () => void }

export function AddAgendaItemsDialog({ state, live, onClose }: Props) {
  const parentSpaceId = state.session.parentSpaceId;
  const canListParent = state.myRole !== 'PARTICIPANT';
  const hints = PAGE_HELP['live-window'].hints;

  const alreadyIds = useMemo(() => new Set(state.agenda.map((a) => a.sourceItemId)), [state.agenda]);
  const addChecked = async (itemIds: string[], sourceSpaceId: string) => {
    await live.addToAgendaBulk(itemIds.map((sourceItemId) => ({ sourceItemId })), sourceSpaceId === parentSpaceId ? undefined : sourceSpaceId);
    onClose();
  };

  return (
    <AddItemsDialog
      isOpen
      onClose={onClose}
      title="Ajouter à la préparation"
      devName="AddAgendaItemsDialog"
      intro={hints?.addAgendaSearch}
      spaceId={parentSpaceId}
      communitySpaceId={state.session.spaceId}
      excludeSpaceId={state.session.spaceId}
      search={{
        doneIds: alreadyIds,
        defaultScope: canListParent ? 'space' : 'community',
        actionLabel: 'Ajouter',
        onPick: (hit) => live.addToAgenda(hit.id, hit.spaceId),
      }}
      // Un invité n'a pas accès à l'espace parent : pas de parcours (l'API refuserait)
      browse={canListParent ? {
        alreadyIds,
        alreadyDisabled: true,
        defaultChecked: true,
        intro: hints?.addAgendaIntro,
        onAdd: addChecked,
      } : undefined}
    />
  );
}
