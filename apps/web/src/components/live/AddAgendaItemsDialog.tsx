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
 * Case « Ajouter comme note du présentateur » (2026-12-05, en tête, vaut pour les deux moyens) : les lignes ajoutées
 * sont des notes (presenterNote) — jamais affichées ni copiées, montrées à l'animateur et à leur auteur (hint
 * addAgendaPresenterNote).
 * Versions d'un item (demande Thomas 2026-12-05 : même item, une image par version) : dans la recherche, un élément déjà
 * dans la préparation garde un bouton « Ajouter une version » (l'API l'insère après sa dernière version).
 * Case « Choisir ce qui est diffusé » (en tête depuis 2026-12-13, vaut pour les deux moyens ; préférence mémorisée
 * chooseShare.ts, cochée par défaut, sans objet pour une note) : un ajout par la recherche ouvre la fenêtre Diffuser
 * sur la ligne créée, ici (la fenêtre d'ajout reste ouverte) ; « Ajouter les cochés » ferme la fenêtre puis l'ouvre
 * sur chaque ligne créée, l'une après l'autre (queueShareOfNewRows → LiveSessionHost). Hint addAgendaVersions.
 * Case « Tout verrouiller » (LockAllToggle, 2026-12-06, mémorisée) : lignes ajoutées sans description ni contenu
 * diffusés, à publier en direct pièce par pièce (appliqué dans useLiveSession).
 * Dans les deux cas, l'utilisateur est le présentateur des lignes ajoutées. Annuler : la liste cochée n'est pas ajoutée.
 * Props : state (séance : espace parent, préparation actuelle), live (handle useLiveSession), onClose.
 * La liste des items est relue à chaque ouverture et à chaque changement d'espace (refetchOnMount, AddItemsDialog) :
 * c'est l'intérêt — les éléments ajoutés depuis.
 * Textes d'aide : hints addAgendaSearch et addAgendaIntro de components/help/live-window.help.ts.
 * Zones confidentielles en rouge clair (CONFIDENTIAL_STYLE, liveStyles.ts — 2026-12-05).
 */
import { useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import type { LiveSessionState } from '@spok/shared';
import { AddItemsDialog } from '../AddItemsDialog';
import type { LiveSessionHandle } from '../../hooks/useLiveSession';
import { PAGE_HELP } from '../../help/pageHelp';
import { AgendaShareQueue } from './AgendaShareQueue';
import { LockAllToggle } from './LockAllToggle';
import { newAgendaRowIds, queueShareOfNewRows, useChooseShare } from './chooseShare';
import { CONFIDENTIAL_STYLE } from './liveStyles';

interface Props { state: LiveSessionState; live: LiveSessionHandle; onClose: () => void }

export function AddAgendaItemsDialog({ state, live, onClose }: Props) {
  const parentSpaceId = state.session.parentSpaceId;
  const canListParent = state.myRole !== 'PARTICIPANT';
  const hints = PAGE_HELP['live-window'].hints;

  const alreadyIds = useMemo(() => new Set(state.agenda.map((a) => a.sourceItemId)), [state.agenda]);
  // Les éléments ajoutés deviennent des notes du présentateur (jamais diffusées)
  const [presenterNote, setPresenterNote] = useState(false);
  // « Diffuser » après chaque ajout (2026-12-05, préférence mémorisée et étendue à l'arbre à cocher 2026-12-13)
  const [chooseShare, setChooseShare] = useChooseShare();
  const [sharing, setSharing] = useState<string[] | null>(null);
  const pickFromSearch = async (hit: { id: string; spaceId: string }) => {
    const before = state.agenda;
    const agenda = await live.addToAgenda(hit.id, hit.spaceId, presenterNote);
    const added = newAgendaRowIds(before, agenda);
    if (chooseShare && added.length) setSharing(added);
  };
  const addChecked = async (itemIds: string[], sourceSpaceId: string) => {
    const before = state.agenda;
    const agenda = await live.addToAgendaBulk(itemIds.map((sourceItemId) => ({ sourceItemId })), sourceSpaceId === parentSpaceId ? undefined : sourceSpaceId, presenterNote);
    onClose();
    // Fenêtre Diffuser sur chaque ligne créée, après fermeture de la fenêtre d'ajout (rendue par LiveSessionHost)
    queueShareOfNewRows(state.session.id, before, agenda);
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
        doneActionLabel: 'Ajouter une version',
        defaultScope: canListParent ? 'space' : 'community',
        actionLabel: 'Ajouter',
        onPick: pickFromSearch,
      }}
      // Un invité n'a pas accès à l'espace parent : pas de parcours (l'API refuserait)
      browse={canListParent ? {
        alreadyIds,
        defaultChecked: true,
        intro: hints?.addAgendaIntro,
        onAdd: addChecked,
      } : undefined}
      top={(
        <>
          {/* Descriptions réservées dès l'ajout (2026-12-06) : préférence mémorisée, vaut pour tous les ajouts */}
          <LockAllToggle />
          {/* Choisir ce qui est diffusé (2026-12-13 : en tête, vaut pour les deux moyens d'ajout) */}
          <label data-tour="live-add-choose-share" className={`mb-3 flex items-start gap-2 text-sm ${presenterNote ? 'opacity-50' : ''}`}>
            <input type="checkbox" className="mt-0.5" checked={chooseShare} disabled={presenterNote} onChange={(e) => setChooseShare(e.target.checked)} />
            <span>
              <span className="font-medium">Choisir ce qui est diffusé</span>
              <span className="block text-xs text-muted-foreground">{hints?.addAgendaVersions}</span>
            </span>
          </label>
          {/* Note du présentateur (2026-12-05) : vaut pour les deux moyens d'ajout */}
          <label data-tour="live-add-presenter-note" className={`mb-3 flex items-start gap-2 p-2 text-sm ${CONFIDENTIAL_STYLE.box}`}>
            <input type="checkbox" className="mt-0.5" checked={presenterNote} onChange={(e) => setPresenterNote(e.target.checked)} />
            <span>
              <span className="inline-flex items-center gap-1 font-medium"><Lock className="h-3.5 w-3.5" /> Ajouter comme note du présentateur</span>
              <span className="block text-xs text-muted-foreground">{hints?.addAgendaPresenterNote}</span>
            </span>
          </label>
        </>
      )}
      afterSearch={sharing && (
        // Ajout par la recherche : choisir aussitôt ce que la nouvelle ligne diffuse (la fenêtre d'ajout reste ouverte)
        <AgendaShareQueue sessionId={state.session.id} agenda={state.agenda} rowIds={sharing}
          onSave={(rowId, share) => live.setAgendaShare(rowId, share)} onDone={() => setSharing(null)} />
      )}
    />
  );
}
