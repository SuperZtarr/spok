/* Tests du diff des relations MindMap : relations ajoutées, supprimées, modifiées (mise à jour des seules arêtes de
 * relation). Le diff d'items et le placement local ont disparu avec le radial unique (2026-12-06). */
import { describe, it, expect } from 'vitest';
import { diffRelations } from './mindmap-incremental';

describe('diffRelations', () => {
  const withRel = (id: string, rels: any[]) => ({ id, parentId: null, relationsFrom: rels }) as any;
  const rel = (id: string, from: string, to: string, type = 'relates', label: string | null = null) =>
    ({ id, fromItemId: from, toItemId: to, type, label });

  it('détecte une relation ajoutée', () => {
    const prev = [withRel('a', [])];
    const next = [withRel('a', [rel('r1', 'a', 'b')])];
    const d = diffRelations(prev, next);
    expect(d.added.map(r => r.id)).toEqual(['r1']);
    expect(d.removedIds).toEqual([]);
  });

  it('détecte une relation supprimée', () => {
    const prev = [withRel('a', [rel('r1', 'a', 'b')])];
    const next = [withRel('a', [])];
    const d = diffRelations(prev, next);
    expect(d.removedIds).toEqual(['r1']);
  });

  it('une relation modifiée (type/label) est retirée puis ré-ajoutée', () => {
    const prev = [withRel('a', [rel('r1', 'a', 'b', 'relates')])];
    const next = [withRel('a', [rel('r1', 'a', 'b', 'blocks')])];
    const d = diffRelations(prev, next);
    expect(d.removedIds).toEqual(['r1']);
    expect(d.added.map(r => r.id)).toEqual(['r1']);
  });
});
