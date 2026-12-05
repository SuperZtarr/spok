/**
 * Diff des relations de la MindMap : relations ajoutées, retirées ou modifiées entre deux listes d'items, pour ne
 * mettre à jour que les arêtes de relation quand la structure ne change pas (aucun recalcul des positions).
 * Depuis le radial unique (décision Thomas 2026-12-06), tout changement de structure recalcule la carte entière
 * (buildMindmapGraph) : il n'y a plus de diff d'items ni de placement local ici.
 * Fonctions pures, aucun import React : testables en Vitest.
 */
import type { ItemWithRelations } from '@spok/shared';

export interface RelationRef {
  id: string;
  type: string;
  label?: string | null;
  fromItemId: string;
  toItemId: string;
}

export interface RelationsDiff { added: RelationRef[]; removedIds: string[] }

type RelDiffInput = Pick<ItemWithRelations, 'id' | 'relationsFrom'>;

function collectRelations(items: RelDiffInput[]): Map<string, RelationRef> {
  const map = new Map<string, RelationRef>();
  for (const it of items) {
    for (const r of it.relationsFrom || []) {
      map.set(r.id, { id: r.id, type: r.type, label: r.label, fromItemId: r.fromItemId, toItemId: r.toItemId });
    }
  }
  return map;
}

export function diffRelations(prev: RelDiffInput[], next: RelDiffInput[]): RelationsDiff {
  const prevRels = collectRelations(prev);
  const nextRels = collectRelations(next);
  const added: RelationRef[] = [];
  const removedIds: string[] = [];

  for (const [id, rel] of nextRels) {
    const before = prevRels.get(id);
    if (!before) { added.push(rel); continue; }
    if (before.type !== rel.type || (before.label || '') !== (rel.label || '')) {
      removedIds.push(id);
      added.push(rel);
    }
  }
  for (const id of prevRels.keys()) {
    if (!nextRels.has(id)) removedIds.push(id);
  }
  return { added, removedIds };
}
