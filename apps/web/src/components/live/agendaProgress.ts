/*
 * agendaProgress — où en est la séance dans sa préparation (régie, demande Thomas 2026-12-13).
 * - projectedRowId : ligne actuellement à l'écran. L'API pose presentedAt sur la ligne APRÈS avoir créé l'affichage
 *   (POST /display) : la ligne projetée est celle dont presentedAt est le plus récent, s'il n'est pas antérieur à
 *   l'affichage courant. Un affichage libre (Rechercher) plus récent = aucune ligne projetée.
 * - nextRowId : « Suivant » = première ligne non présentée et qui n'est pas une note du présentateur, après la ligne
 *   projetée ; à défaut, la première non présentée depuis le début ; null s'il n'y en a plus.
 * Fonctions pures, sans rôle : l'appelant décide qui peut projeter.
 */
import type { LiveAgendaItem, LiveSessionState } from '@spok/shared';

type Row = Pick<LiveAgendaItem, 'id' | 'presentedAt' | 'presenterNote'>;

export function projectedRowId(agenda: readonly Row[], current: LiveSessionState['current']): string | null {
  if (!current) return null;
  let latest: Row | null = null;
  for (const a of agenda) if (a.presentedAt && (!latest || a.presentedAt > latest.presentedAt!)) latest = a;
  if (!latest) return null;
  return new Date(latest.presentedAt!).getTime() >= new Date(current.entry.createdAt).getTime() ? latest.id : null;
}

export function nextRowId(agenda: readonly Row[], projectedId: string | null): string | null {
  const waiting = (a: Row) => !a.presentedAt && !a.presenterNote;
  const from = projectedId ? agenda.findIndex((a) => a.id === projectedId) + 1 : 0;
  return agenda.slice(from).find(waiting)?.id ?? agenda.find(waiting)?.id ?? null;
}
