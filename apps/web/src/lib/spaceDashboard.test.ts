/* Tests du calcul du tableau de bord d'espace (lib/spaceDashboard.ts) : retard, échéances proches, priorités,
   avancement des projets, rendez-vous à venir, répartition par assigné. Statuts pris par catégorie (statusIdsIn),
   types tirés du registre : aucune valeur recopiée. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_STATUSES, itemTypesWhere, PRIORITY_LEVELS, statusIdsIn, type Item } from '@spok/shared';

// Valeurs de priorité tirées du registre (P1 = URGENT = la plus grande valeur)
const [VP1, VP2, VP3] = [PRIORITY_LEVELS.URGENT, PRIORITY_LEVELS.HIGH, PRIORITY_LEVELS.MEDIUM];
import { computeSpaceContent, computeSpaceDashboard, computeTaskTracking, isItemOverdue, type DashboardItem } from './spaceDashboard';
import { NO_ASSIGNEE } from './itemHighlight';

const OPEN = statusIdsIn(['open'])[0];
const LATE = statusIdsIn(['late'])[0];
const ACTIVE = statusIdsIn(['active'])[0];
const REVIEW = statusIdsIn(['review'])[0];
const DONE = statusIdsIn(['done'])[0];
const CANCELLED = statusIdsIn(['cancelled'])[0];
const PROJECT = itemTypesWhere((t) => t.display === 'project')[0];
const MEETING = itemTypesWhere((t) => t.display === 'meeting')[0];
const TASK = itemTypesWhere((t) => t.display === 'task')[0];

const NOW = new Date(2026, 11, 18, 10, 0, 0);
const day = (offset: number) => new Date(2026, 11, 18 + offset, 12).toISOString();

let n = 0;
function item(p: Partial<Item>): Item {
  n++;
  return {
    id: p.id ?? `i${n}`, type: TASK, title: `Élément ${n}`, position: n, spaceId: 's', createdById: 'u',
    createdAt: day(-30), updatedAt: day(-n), ...p,
  } as Item;
}

describe('computeSpaceDashboard', () => {
  it('compte ouverts, terminés, en retard et échéances proches', () => {
    const items = [
      item({ status: OPEN, dueDate: day(-2) }),     // en retard par échéance
      item({ status: LATE }),                       // en retard par statut
      item({ status: OPEN, dueDate: day(3) }),      // échéance proche
      item({ status: OPEN, dueDate: day(20) }),     // lointaine
      item({ status: DONE, dueDate: day(-5) }),     // terminé : jamais en retard
      item({ status: CANCELLED }),
    ];
    const d = computeSpaceDashboard(items, DEFAULT_STATUSES, NOW);
    expect(d.total).toBe(6);
    expect(d.open).toBe(4);
    expect(d.done).toBe(1);
    expect(d.overdue).toBe(2);
    expect(d.dueSoon).toBe(1);
  });

  it("une échéance aujourd'hui n'est pas en retard", () => {
    expect(isItemOverdue(item({ status: OPEN, dueDate: day(0) }), DEFAULT_STATUSES, NOW)).toBe(false);
  });

  it('P1 / P2 ouverts hors retard, triés par priorité', () => {
    const p2 = item({ status: OPEN, priority: VP2 });
    const p1 = item({ status: OPEN, priority: VP1 });
    const lateP1 = item({ status: OPEN, priority: VP1, dueDate: day(-1) });
    const p3 = item({ status: OPEN, priority: VP3 });
    const d = computeSpaceDashboard([p2, p1, lateP1, p3], DEFAULT_STATUSES, NOW);
    expect(d.urgentItems.map((i) => i.id)).toEqual([p1.id, p2.id]);
  });

  it("avancement d'un projet sur tous ses descendants, annulés exclus", () => {
    const project = item({ type: PROJECT, id: 'p' });
    const a = item({ parentId: 'p', status: DONE, id: 'a' });
    const b = item({ parentId: 'p', status: OPEN, id: 'b' });
    const sub = item({ parentId: 'b', status: DONE });
    const cancelled = item({ parentId: 'p', status: CANCELLED });
    const d = computeSpaceDashboard([project, a, b, sub, cancelled], DEFAULT_STATUSES, NOW);
    expect(d.projects).toHaveLength(1);
    expect(d.projects[0]).toMatchObject({ done: 2, total: 3 });
  });

  it('rendez-vous à venir seulement, du plus proche au plus lointain', () => {
    const past = item({ type: MEETING, status: OPEN, startDate: day(-3) });
    const later = item({ type: MEETING, status: OPEN, startDate: day(10) });
    const soon = item({ type: MEETING, status: OPEN, startDate: day(1) });
    const d = computeSpaceDashboard([past, later, soon], DEFAULT_STATUSES, NOW);
    expect(d.upcoming.map((i) => i.id)).toEqual([soon.id, later.id]);
  });

  it('répartition des ouverts par assigné, non assignés regroupés', () => {
    const items = [
      item({ status: OPEN, assignedToId: 'u1', assignedTo: { id: 'u1', name: 'Alice' } } as Partial<Item>),
      item({ status: OPEN, assignedToId: 'u1', assignedTo: { id: 'u1', name: 'Alice' } } as Partial<Item>),
      item({ status: OPEN }),
      item({ status: DONE, assignedToId: 'u2' }),
    ];
    const d = computeSpaceDashboard(items, DEFAULT_STATUSES, NOW);
    expect(d.byAssignee).toEqual([
      { key: 'u1', label: 'Alice', count: 2 },
      { key: NO_ASSIGNEE, label: undefined, count: 1 },
    ]);
  });
});

describe('computeSpaceContent', () => {
  const tagA = { id: 'ta', name: 'alpha' } as any;
  const tagB = { id: 'tb', name: 'beta' } as any;

  it('composition par sorte de contenu, sortes absentes omises', () => {
    const items = [
      item({ contents: [{ kind: 'IMAGE' }, { kind: 'LINK' }] as any }),
      item({ contents: [{ kind: 'IMAGE' }] as any }),
      item({}),
    ];
    const d = computeSpaceContent(items, DEFAULT_STATUSES, NOW);
    expect(d.contentKinds.find((k) => k.kind === 'IMAGE')?.count).toBe(2);
    expect(d.contentKinds.find((k) => k.kind === 'LINK')?.count).toBe(1);
    expect(d.contentKinds.find((k) => k.kind === 'FILE')).toBeUndefined();
    expect(d.withContent).toBe(2);
  });

  it('complétude : description vide, sans tag, tâches ouvertes sans assigné ni échéance', () => {
    const items = [
      item({ description: '[b] [/b]', tags: [tagA], status: OPEN }),          // description vide après balises
      item({ description: 'Texte', tags: [], status: OPEN, dueDate: day(2) }), // tâche sans assigné
      item({ description: 'Texte', tags: [tagA], status: DONE }),             // tâche fermée : ignorée
    ];
    const d = computeSpaceContent(items, DEFAULT_STATUSES, NOW);
    const count = (key: string) => d.completeness.find((c) => c.key === key)!.items.length;
    expect(count('no-description')).toBe(1);
    expect(count('no-tag')).toBe(1);
    expect(count('task-no-assignee')).toBe(2);
    expect(count('task-no-due')).toBe(1);
  });

  it('dormants par seuil et activité par semaine', () => {
    const old = item({ updatedAt: new Date(2026, 3, 1).toISOString(), createdAt: new Date(2026, 0, 1).toISOString() });
    const fresh = item({ createdAt: day(-1), updatedAt: day(-1) });
    const d = computeSpaceContent([old, fresh], DEFAULT_STATUSES, NOW);
    expect(d.dormant.map((x) => x.items.length)).toEqual([1, 1, 0]);
    expect(d.activity).toHaveLength(12);
    expect(d.activity[11].created).toBe(1);
    expect(d.activity[11].updated).toBe(0);
  });

  it('tags les plus utilisés et tags uniques', () => {
    const d = computeSpaceContent([item({ tags: [tagA, tagB] }), item({ tags: [tagA] })], DEFAULT_STATUSES, NOW);
    expect(d.tags.map((t) => [t.tag.id, t.count])).toEqual([['ta', 2], ['tb', 1]]);
    expect(d.singleUseTags.map((t) => t.id)).toEqual(['tb']);
  });

  it('structure, isolés et discussions', () => {
    const root = item({ id: 'r' });
    const child = item({ id: 'c', parentId: 'r' });
    const grand = item({ parentId: 'c' });
    const linked = item({ relationsFrom: [{}] } as Partial<DashboardItem>);
    const alone = item({ contributionCount: 3 } as Partial<DashboardItem>);
    const d = computeSpaceContent([root, child, grand, linked, alone], DEFAULT_STATUSES, NOW);
    expect(d.roots).toBe(3);
    expect(d.nested).toBe(2);
    expect(d.maxDepth).toBe(2);
    expect(d.isolated.map((i) => i.id)).toEqual([alone.id]);
    expect(d.contributions).toBe(3);
    expect(d.mostDiscussed.map((i) => i.id)).toEqual([alone.id]);
  });
});

describe('computeTaskTracking', () => {
  it('à faire maintenant : retard > aujourd\'hui > P1 > semaine > P2, le reste exclu', () => {
    const p2 = item({ status: OPEN, priority: VP2 });
    const week = item({ status: OPEN, dueDate: day(4) });
    const p1 = item({ status: OPEN, priority: VP1 });
    const today = item({ status: OPEN, dueDate: day(0) });
    const late = item({ status: OPEN, dueDate: day(-3) });
    const other = item({ status: OPEN, priority: VP3 });
    const meeting = item({ type: MEETING, status: OPEN, dueDate: day(-3) });
    const d = computeTaskTracking([p2, week, p1, today, late, other, meeting], DEFAULT_STATUSES, NOW);
    expect(d.now.map((x) => x.item.id)).toEqual([late.id, today.id, p1.id, week.id, p2.id]);
    expect(d.now[0].reason).toEqual({ kind: 'overdue', days: 3 });
    expect(d.ready.map((i) => i.id)).toEqual([other.id]);
  });

  it('en cours : au point mort après le seuil, le plus ancien d\'abord', () => {
    const stalled = item({ status: ACTIVE, updatedAt: day(-10) });
    const fresh = item({ status: ACTIVE, updatedAt: day(-1) });
    const d = computeTaskTracking([fresh, stalled], DEFAULT_STATUSES, NOW);
    expect(d.inProgress.map((x) => [x.item.id, x.stalled])).toEqual([[stalled.id, true], [fresh.id, false]]);
  });

  it('bloquées seulement par un élément non fermé, exclues des prêtes', () => {
    const blocked = item({ status: OPEN, relationsTo: [{ type: 'blocks', fromItem: { id: 'x', title: 'Avant', status: OPEN } }] } as Partial<DashboardItem>);
    const freed = item({ status: OPEN, relationsTo: [{ type: 'blocks', fromItem: { id: 'y', title: 'Fini', status: DONE } }] } as Partial<DashboardItem>);
    const d = computeTaskTracking([blocked, freed], DEFAULT_STATUSES, NOW);
    expect(d.blocked.map((b) => [b.item.id, b.blockers.map((x) => x.title)])).toEqual([[blocked.id, ['Avant']]]);
    expect(d.ready.map((i) => i.id)).toEqual([freed.id]);
  });

  it('à valider, charge par personne et urgentes sans assigné', () => {
    const review = item({ status: REVIEW, assignedToId: 'u1' });
    const active = item({ status: ACTIVE, assignedToId: 'u1' });
    const lateFree = item({ status: OPEN, dueDate: day(-1) });
    const d = computeTaskTracking([review, active, lateFree], DEFAULT_STATUSES, NOW);
    expect(d.toValidate.map((i) => i.id)).toEqual([review.id]);
    expect(d.workload).toEqual([
      { key: 'u1', label: undefined, active: 1, todo: 1, late: 0 },
      { key: NO_ASSIGNEE, label: undefined, active: 0, todo: 0, late: 1 },
    ]);
    expect(d.unassignedNow.map((i) => i.id)).toEqual([lateFree.id]);
  });

  it('semaine à venir : 7 jours, échéances rangées par jour', () => {
    const t = item({ status: OPEN, dueDate: day(2) });
    const d = computeTaskTracking([t], DEFAULT_STATUSES, NOW);
    expect(d.week).toHaveLength(7);
    expect(d.week[2].items.map((i) => i.id)).toEqual([t.id]);
  });
});

describe('priorités du registre', () => {
  it('une P3 n\'est jamais urgente ; une P2 passe avant une P3 dans les prêtes', () => {
    const p3 = item({ status: OPEN, priority: VP3 });
    const p4 = item({ status: OPEN, priority: PRIORITY_LEVELS.LOW });
    const none = item({ status: OPEN });
    const d = computeTaskTracking([none, p4, p3], DEFAULT_STATUSES, NOW);
    expect(d.now).toEqual([]);
    expect(d.ready.map((i) => i.id)).toEqual([p3.id, p4.id, none.id]);
  });
});
