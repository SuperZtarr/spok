/*
 * agendaProgress — où en est la séance dans sa préparation (régie, demande Thomas 2026-12-13).
 * - projectedRowId : ligne actuellement à l'écran = celle dont la copie est l'élément affiché (copyItemId, 2026-12-19).
 * - nextRowId : « Suivant » = première ligne non présentée après la ligne de départ ; à défaut, la première non présentée
 *   depuis le début ; null s'il n'y en a plus. Départ : la ligne projetée (mode Ouvert, « Suivant » projette) ou la
 *   carte choisie (mode Confidentiel, « Suivant » choisit la carte suivante sans rien montrer).
 * Fonctions pures, sans rôle : l'appelant décide qui peut projeter.
 */
import type { LiveAgendaItem, LiveSessionState } from '@spok/shared';

export function projectedRowId(agenda: ReadonlyArray<Pick<LiveAgendaItem, 'id' | 'copyItemId'>>, current: LiveSessionState['current']): string | null {
  return (current && agenda.find((a) => a.copyItemId === current.item.id)?.id) ?? null;
}

export function nextRowId(agenda: ReadonlyArray<Pick<LiveAgendaItem, 'id' | 'presentedAt'>>, fromId: string | null): string | null {
  const from = fromId ? agenda.findIndex((a) => a.id === fromId) + 1 : 0;
  const waiting = (a: { id: string; presentedAt: string | null }) => !a.presentedAt && a.id !== fromId;
  return agenda.slice(from).find(waiting)?.id ?? agenda.find(waiting)?.id ?? null;
}
