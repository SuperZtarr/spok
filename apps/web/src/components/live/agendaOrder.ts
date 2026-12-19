/*
 * Règles de déplacement des lignes de la préparation côté client — miroir de PUT /live-sessions/:id/agenda/order.
 * Glisser-déposer (demande Thomas 2026-12-04, remplace les flèches ↑/↓) :
 * - canDragRow : l'animateur glisse toutes les lignes, un présentateur seulement les siennes, un participant aucune ;
 * - reorderIds : nouvel ordre complet après avoir lâché la ligne activeId sur overId, ou null si le geste est interdit
 *   ou sans effet. L'animateur déplace librement (arrayMove) ; un présentateur ne fait que permuter SES lignes entre
 *   leurs places — les lignes des autres ne bougent pas (l'API refuserait sinon) ;
 * - moveBlock (2026-12-19, régie) : plusieurs lignes ensemble (une grappe, ou une carte seule) avant ou après un autre
 *   bloc, selon le sens du geste ; animateur seulement.
 */
import type { LiveAgendaItem } from '@spok/shared';

type Row = Pick<LiveAgendaItem, 'id' | 'presenter'>;

export function canDragRow(row: Row, userId: string, isHost: boolean): boolean {
  return isHost || row.presenter.id === userId;
}

function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

export function reorderIds(agenda: Row[], activeId: string, overId: string, userId: string, isHost: boolean): string[] | null {
  const ids = agenda.map((a) => a.id);
  const from = ids.indexOf(activeId);
  const to = ids.indexOf(overId);
  if (from < 0 || to < 0 || from === to) return null;
  if (isHost) return move(ids, from, to);
  // Présentateur : ses lignes seulement, permutées entre leurs propres places
  if (agenda[from].presenter.id !== userId || agenda[to].presenter.id !== userId) return null;
  const slots = agenda.map((a, i) => (a.presenter.id === userId ? i : -1)).filter((i) => i >= 0);
  const mine = slots.map((i) => ids[i]);
  const reordered = move(mine, mine.indexOf(activeId), mine.indexOf(overId));
  const next = [...ids];
  slots.forEach((slot, k) => { next[slot] = reordered[k]; });
  return next;
}

export function moveBlock(ids: string[], moving: string[], target: string[], isHost: boolean): string[] | null {
  if (!isHost || !target.length || target.some((id) => moving.includes(id))) return null;
  const rest = ids.filter((id) => !moving.includes(id));
  const down = ids.indexOf(moving[0]) < ids.indexOf(target[0]);
  const at = down ? rest.indexOf(target[target.length - 1]) + 1 : rest.indexOf(target[0]);
  const next = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
  return next.every((id, i) => id === ids[i]) ? null : next;
}
