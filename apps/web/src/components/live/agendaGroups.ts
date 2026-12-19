/*
 * agendaGroups — préparation rangée par grappe pour la régie (demande Thomas 2026-12-19 : « réorganiser les vignettes,
 * c'est confus »). Fonctions pures :
 * - agendaBlocks : blocs dans l'ORDRE de la préparation, celui que suit « Suivant » — rien n'est déplacé pour regrouper.
 *   group = un élément et ses sous-éléments qui le suivent (rootId, calculé par l'API) ; loose = éléments seuls à la
 *   suite. Une grappe coupée par une autre ligne reprend plus loin dans un bloc sans tête (head null, « suite »).
 * - toPresent : lignes qu'il reste à présenter (la ligne à l'écran en fait partie : on la pilote encore).
 * Affichage : AgendaCards. Déplacement d'un bloc : moveBlock (agendaOrder.ts).
 */
import type { LiveAgendaItem } from '@spok/shared';

export interface AgendaBlock {
  /** Stable tant que la première ligne du bloc ne change pas (repli, glisser-déposer) */
  key: string;
  kind: 'group' | 'loose';
  title: string;
  /** group : ligne du parent, affichée comme titre de section ; null pour une suite */
  head: LiveAgendaItem | null;
  rows: LiveAgendaItem[];
}

export function agendaBlocks(agenda: LiveAgendaItem[]): AgendaBlock[] {
  const blocks: AgendaBlock[] = [];
  let rootId: string | null = null; // grappe du dernier bloc, null si éléments seuls
  agenda.forEach((row, i) => {
    const last = blocks[blocks.length - 1];
    if (row.rootId !== row.id) {
      if (last && rootId === row.rootId) { last.rows.push(row); return; }
      rootId = row.rootId;
      const root = agenda.find((a) => a.id === rootId);
      blocks.push({ key: `block-${row.id}`, kind: 'group', title: `${root?.title ?? ''} (suite)`, head: null, rows: [row] });
    } else if (agenda[i + 1]?.rootId === row.id) {
      rootId = row.id;
      blocks.push({ key: `block-${row.id}`, kind: 'group', title: row.title, head: row, rows: [] });
    } else if (last?.kind === 'loose') {
      last.rows.push(row);
    } else {
      rootId = null;
      blocks.push({ key: `block-${row.id}`, kind: 'loose', title: 'Éléments seuls', head: null, rows: [row] });
    }
  });
  return blocks;
}

export const blockIds = (b: AgendaBlock) => [...(b.head ? [b.head.id] : []), ...b.rows.map((r) => r.id)];

export const toPresent = (row: Pick<LiveAgendaItem, 'id' | 'presentedAt'>, projectedId: string | null) => !row.presentedAt || row.id === projectedId;
