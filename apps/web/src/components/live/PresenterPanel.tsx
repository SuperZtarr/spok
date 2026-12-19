/*
 * PresenterPanel — panneau « Rechercher » (bandeau de séance et fenêtre en direct, animateur/présentateurs, séance en
 * direct) : recherche avec portée (ItemSearchPicker, bornée par l'API aux espaces lisibles) puis « Projeter » → l'élément
 * est ajouté à la préparation et projeté selon le mode de la séance (2026-12-19 : titre seul en Confidentiel).
 * Tant que rien n'est saisi (demande Thomas 2026-12-04) : les éléments de l'espace parent ABSENTS de la préparation
 * (sourceItemId des lignes), pour présenter d'un clic ce qui n'était pas prévu. Même requête (clé et taille) que
 * AddAgendaItemsDialog, relue à chaque ouverture.
 * Les résultats issus de l'espace de séance lui-même sont exclus (on n'affiche pas une copie de copie).
 * Props : state (espace de séance, espace parent, préparation), onDisplay.
 */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { LiveSessionState } from '@spok/shared';
import { itemsApi } from '../../lib/api';
import { ItemSearchPicker } from '../ItemSearchPicker';
import { LIVE_LABELS } from './liveLabels';

interface Props {
  state: LiveSessionState;
  onDisplay: (sourceSpaceId: string, sourceItemId: string) => Promise<void>;
}

export function PresenterPanel({ state, onDisplay }: Props) {
  const { spaceId: sessionSpaceId, parentSpaceId } = state.session;
  const { data } = useQuery({
    queryKey: ['items', parentSpaceId, 'live-initial-agenda'],
    queryFn: () => itemsApi.list(parentSpaceId, { pageSize: 5000 }),
    refetchOnMount: 'always',
  });
  const notInAgenda = useMemo(() => {
    const inAgenda = new Set(state.agenda.map((a) => a.sourceItemId));
    return (data?.data ?? [])
      .filter((i) => !inAgenda.has(i.id))
      .map((i) => ({ id: i.id, title: i.title, spaceId: parentSpaceId }));
  }, [data, state.agenda, parentSpaceId]);

  return (
    <div className="p-3 space-y-2">
      {!!data && (
        <p className="text-xs text-muted-foreground">
          {notInAgenda.length > 0
            ? 'Éléments de l\'espace absents de la préparation — ou cherchez ailleurs :'
            : 'Tous les éléments de l\'espace sont dans la préparation — cherchez ailleurs :'}
        </p>
      )}
      <ItemSearchPicker
        autoFocus
        spaceId={parentSpaceId}
        communitySpaceId={sessionSpaceId}
        excludeSpaceId={sessionSpaceId}
        browseItems={notInAgenda}
        actionLabel={LIVE_LABELS.project}
        onPick={(hit) => onDisplay(hit.spaceId, hit.id)}
      />
    </div>
  );
}
