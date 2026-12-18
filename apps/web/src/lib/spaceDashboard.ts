/*
 * Calculs du tableau de bord d'un espace (vue « Vue d'ensemble », DashboardView) : chiffres clés, éléments à traiter,
 * répartitions, avancement des projets, activité récente, prochains rendez-vous. Fonction pure, testée seule
 * (spaceDashboard.test.ts) : la vue n'affiche que ce qu'elle renvoie.
 * Params : les éléments déjà chargés et filtrés par SpacePage (barre d'espace), les statuts de la communauté
 * (référentiels) et la date du jour (injectable pour les tests).
 * Règles (businessRules.ts, space-dashboard-overdue) :
 *  - ouvert / fermé / terminé : catégories de statut (isClosedStatus, isStatusIn), jamais un identifiant de statut ;
 *  - en retard : élément ouvert dont l'échéance est passée (avant aujourd'hui) OU dont le statut est de catégorie « late » ;
 *  - projets et rendez-vous : types tirés du registre des types par leur affichage (display), jamais une liste recopiée.
 * Ne pas y mettre de rendu ni de couleur : les couleurs viennent de getTypeHex / getStatusHex dans la vue.
 * Supervision du contenu (computeSpaceContent, 2026-12-18, demande Thomas « tout sur une page ») : composition par
 * sorte de contenu (ITEM_CONTENT_KIND_DEFS), complétude, fraîcheur, auteurs, tags, structure, éléments isolés,
 * discussions, questions. Lit les champs que la liste d'un espace renvoie en plus d'Item (contents, relationsFrom/To,
 * contributionCount, createdBy) : DashboardItem. « Qui modifie » n'est pas calculable (l'API ne renvoie pas le nom).
 * Suivi des tâches (computeTaskTracking, 2026-12-18, demande Thomas « suivi des tâches à traiter en priorité / en
 * cours ») : à faire maintenant (rang : retard > aujourd'hui > P1 > semaine > P2), en cours (au point mort après
 * DASHBOARD_STALL_DAYS jours sans modification), à valider, bloquées (relation « blocks » reçue d'un élément non fermé),
 * prêtes à démarrer, charge par personne, semaine à venir. Tâche = type affiché comme tâche (display 'task').
 */
import { isClosedStatus, isStatusIn, itemTypesWhere, ITEM_CONTENT_KIND_DEFS, PRIORITY_LEVELS, type Item, type StatusConfig, type Tag } from '@spok/shared';
import { assigneeKey, NO_ASSIGNEE } from './itemHighlight';
import { assigneeLabel } from './assignee';
import { stripMarkup } from './bbcode';

/** Priorités P1 et P2 et tri « la plus haute d'abord » : valeurs du registre (P1 = URGENT = la plus grande valeur),
 *  jamais 1 / 2 écrits en dur (bug du 2026-12-18 : P3 classée urgente). Sans priorité = après toutes les autres. */
const P1 = PRIORITY_LEVELS.URGENT;
const P2 = PRIORITY_LEVELS.HIGH;
const byPriorityDesc = (a: { priority?: number | null }, b: { priority?: number | null }) => (b.priority ?? -Infinity) - (a.priority ?? -Infinity) || 0;

/** Types affichés comme projets (avancement) et comme rendez-vous (réunions, périodes) : dérivés du registre */
const PROJECT_TYPES = new Set<string>(itemTypesWhere((t) => t.display === 'project'));
const APPOINTMENT_TYPES = new Set<string>(itemTypesWhere((t) => t.display === 'meeting' || t.display === 'period'));

/** Horizon des « échéances proches » et tailles des listes */
export const DASHBOARD_SOON_DAYS = 7;
export const DASHBOARD_LIST_SIZE = 10;

export interface DashboardCount { key: string; label?: string; count: number }
export interface DashboardProject { item: Item; done: number; total: number }

export interface SpaceDashboardData {
  total: number;
  open: number;
  done: number;
  overdue: number;
  dueSoon: number;
  /** En retard, échéance la plus ancienne d'abord */
  overdueItems: Item[];
  /** Ouverts en priorité P1 / P2, hors retard, par priorité puis échéance */
  urgentItems: Item[];
  byStatus: DashboardCount[];
  byType: DashboardCount[];
  /** Éléments ouverts par assigné ; clé NO_ASSIGNEE = non assigné */
  byAssignee: DashboardCount[];
  projects: DashboardProject[];
  recent: Item[];
  upcoming: Item[];
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function time(value: string | null | undefined): number | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

function countBy(items: Item[], keyOf: (i: Item) => string, labelOf?: (i: Item) => string | undefined): DashboardCount[] {
  const map = new Map<string, DashboardCount>();
  for (const item of items) {
    const key = keyOf(item);
    const entry = map.get(key);
    if (entry) entry.count++;
    else map.set(key, { key, label: labelOf?.(item), count: 1 });
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

/** L'élément est ouvert et en retard (échéance passée ou statut de catégorie « late ») */
export function isItemOverdue(item: Item, statuses: StatusConfig[] | undefined, today: Date): boolean {
  if (isClosedStatus(item.status, statuses)) return false;
  if (isStatusIn(item.status, ['late'], statuses)) return true;
  const due = time(item.dueDate);
  return due !== null && due < startOfDay(today).getTime();
}

export function computeSpaceDashboard(items: Item[], statuses: StatusConfig[] | undefined, now: Date = new Date()): SpaceDashboardData {
  const today = startOfDay(now).getTime();
  const soonLimit = today + (DASHBOARD_SOON_DAYS + 1) * 86_400_000;

  const openItems = items.filter((i) => !isClosedStatus(i.status, statuses));
  const overdueItems = openItems
    .filter((i) => isItemOverdue(i, statuses, now))
    .sort((a, b) => (time(a.dueDate) ?? Infinity) - (time(b.dueDate) ?? Infinity));
  const overdueIds = new Set(overdueItems.map((i) => i.id));

  const dueSoon = openItems.filter((i) => {
    const due = time(i.dueDate);
    return due !== null && due >= today && due < soonLimit;
  }).length;

  const urgentItems = openItems
    .filter((i) => !overdueIds.has(i.id) && (i.priority === P1 || i.priority === P2))
    .sort((a, b) => byPriorityDesc(a, b) || ((time(a.dueDate) ?? Infinity) - (time(b.dueDate) ?? Infinity)));

  // Avancement : chaque projet, part de ses descendants terminés (catégorie « done », annulés exclus du total)
  const childrenOf = new Map<string, Item[]>();
  for (const item of items) {
    if (!item.parentId) continue;
    const list = childrenOf.get(item.parentId);
    if (list) list.push(item);
    else childrenOf.set(item.parentId, [item]);
  }
  const projects: DashboardProject[] = items
    .filter((i) => PROJECT_TYPES.has(i.type))
    .map((project) => {
      let done = 0;
      let total = 0;
      const stack = [...(childrenOf.get(project.id) ?? [])];
      const seen = new Set<string>();
      while (stack.length) {
        const child = stack.pop()!;
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        if (!isStatusIn(child.status, ['cancelled'], statuses)) {
          total++;
          if (isStatusIn(child.status, ['done'], statuses)) done++;
        }
        stack.push(...(childrenOf.get(child.id) ?? []));
      }
      return { item: project, done, total };
    })
    .sort((a, b) => (a.total ? a.done / a.total : 1) - (b.total ? b.done / b.total : 1));

  const recent = [...items]
    .sort((a, b) => (time(b.updatedAt) ?? 0) - (time(a.updatedAt) ?? 0))
    .slice(0, DASHBOARD_LIST_SIZE);

  const upcoming = items
    .filter((i) => APPOINTMENT_TYPES.has(i.type) && !isClosedStatus(i.status, statuses))
    .map((i) => ({ i, at: time(i.startDate) ?? time(i.dueDate), end: time(i.endDate) }))
    .filter(({ at, end }) => at !== null && Math.max(at, end ?? at) >= today)
    .sort((a, b) => a.at! - b.at!)
    .slice(0, DASHBOARD_LIST_SIZE)
    .map(({ i }) => i);

  return {
    total: items.length,
    open: openItems.length,
    done: items.filter((i) => isStatusIn(i.status, ['done'], statuses)).length,
    overdue: overdueItems.length,
    dueSoon,
    overdueItems: overdueItems.slice(0, DASHBOARD_LIST_SIZE),
    urgentItems: urgentItems.slice(0, DASHBOARD_LIST_SIZE),
    byStatus: countBy(items, (i) => (!i.status || i.status === 'none' ? 'undefined' : i.status)),
    byType: countBy(items, (i) => i.type),
    byAssignee: countBy(openItems, (i) => assigneeKey(i) ?? NO_ASSIGNEE, (i) => assigneeLabel(i) ?? undefined),
    projects,
    recent,
    upcoming,
  };
}

// ---------------------------------------------------------------------------
// Supervision du contenu
// ---------------------------------------------------------------------------

/** Élément tel que renvoyé par la liste d'un espace (champs lus en plus d'Item) */
export type DashboardItem = Item & {
  contributionCount?: number;
  childCount?: number;
  relationsFrom?: unknown[];
  relationsTo?: unknown[];
};

/** Seuils des éléments dormants (mois sans modification) */
export const DASHBOARD_DORMANT_MONTHS = [3, 6, 12] as const;
/** Nombre de semaines de la courbe d'activité */
export const DASHBOARD_ACTIVITY_WEEKS = 12;

const TASK_TYPES = new Set<string>(itemTypesWhere((t) => t.display === 'task'));

/** Contrôles de complétude, dans l'ordre d'affichage : clé, libellé, test (vrai = élément incomplet) */
export const COMPLETENESS_CHECKS = [
  { key: 'no-description', label: 'Sans description', test: (i: DashboardItem) => !stripMarkup(i.description ?? '').trim() },
  { key: 'no-tag', label: 'Sans tag', test: (i: DashboardItem) => !i.tags?.length },
  { key: 'no-status', label: 'Sans statut', test: (i: DashboardItem) => isStatusIn(i.status, ['none']) },
  { key: 'task-no-assignee', label: 'Tâches ouvertes sans assigné', test: (i: DashboardItem) => TASK_TYPES.has(i.type) && !assigneeKey(i) },
  { key: 'task-no-due', label: 'Tâches ouvertes sans échéance', test: (i: DashboardItem) => TASK_TYPES.has(i.type) && !i.dueDate },
] as const;

export interface DashboardCheck { key: string; label: string; items: DashboardItem[] }
export interface DashboardWeek { start: Date; created: number; updated: number }

export interface SpaceContentData {
  /** Nombre de contenus par sorte présente, dans l'ordre du registre (sortes absentes omises) */
  contentKinds: { kind: string; label: string; count: number }[];
  withContent: number;
  /** Contrôles de complétude ; les contrôles « tâches » ne portent que sur les éléments ouverts */
  completeness: DashboardCheck[];
  /** Éléments sans modification depuis N mois (N = DASHBOARD_DORMANT_MONTHS), les plus anciens d'abord */
  dormant: { months: number; items: DashboardItem[] }[];
  /** Créations et modifications par semaine, de la plus ancienne à la courante */
  activity: DashboardWeek[];
  authors: DashboardCount[];
  tags: { tag: Tag; count: number }[];
  /** Tags posés sur un seul élément (doublon ou faute probable) */
  singleUseTags: Tag[];
  roots: number;
  nested: number;
  maxDepth: number;
  /** Éléments qui ont le plus d'enfants */
  biggest: { item: DashboardItem; children: number }[];
  /** Sans parent, sans enfant, sans relation (liste complète : la vue en montre DASHBOARD_LIST_SIZE) */
  isolated: DashboardItem[];
  contributions: number;
  mostDiscussed: DashboardItem[];
  openQuestions: DashboardItem[];
  decidedQuestions: DashboardItem[];
}

function startOfWeek(d: Date): Date {
  const s = startOfDay(d);
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7)); // lundi
  return s;
}

export function computeSpaceContent(items: DashboardItem[], statuses: StatusConfig[] | undefined, now: Date = new Date()): SpaceContentData {
  const byUpdated = [...items].sort((a, b) => (time(a.updatedAt) ?? 0) - (time(b.updatedAt) ?? 0));

  // Composition
  const kindCount = new Map<string, number>();
  for (const item of items) for (const c of item.contents ?? []) kindCount.set(c.kind, (kindCount.get(c.kind) ?? 0) + 1);
  const contentKinds = ITEM_CONTENT_KIND_DEFS.map((d) => ({ kind: d.id, label: d.label, count: kindCount.get(d.id) ?? 0 })).filter((k) => k.count > 0);

  // Complétude
  const completeness = COMPLETENESS_CHECKS.map((c) => ({
    key: c.key,
    label: c.label,
    items: items.filter((i) => (c.key.startsWith('task-') ? !isClosedStatus(i.status, statuses) : true) && c.test(i)),
  }));

  // Fraîcheur
  const dormant = DASHBOARD_DORMANT_MONTHS.map((months) => {
    const limit = new Date(now);
    limit.setMonth(limit.getMonth() - months);
    return { months, items: byUpdated.filter((i) => (time(i.updatedAt) ?? 0) < limit.getTime()) };
  });
  const firstWeek = startOfWeek(now);
  firstWeek.setDate(firstWeek.getDate() - 7 * (DASHBOARD_ACTIVITY_WEEKS - 1));
  const activity: DashboardWeek[] = Array.from({ length: DASHBOARD_ACTIVITY_WEEKS }, (_, k) => {
    const start = new Date(firstWeek);
    start.setDate(start.getDate() + 7 * k);
    return { start, created: 0, updated: 0 };
  });
  const weekIndex = (value: string | null | undefined) => {
    const t = time(value);
    if (t === null || t < firstWeek.getTime()) return -1;
    return Math.min(DASHBOARD_ACTIVITY_WEEKS - 1, Math.floor((t - firstWeek.getTime()) / (7 * 86_400_000)));
  };
  for (const item of items) {
    const c = weekIndex(item.createdAt);
    if (c >= 0) activity[c].created++;
    const u = weekIndex(item.updatedAt);
    if (u >= 0 && item.updatedAt !== item.createdAt) activity[u].updated++;
  }

  // Tags
  const tagCount = new Map<string, { tag: Tag; count: number }>();
  for (const item of items) for (const tag of item.tags ?? []) {
    const e = tagCount.get(tag.id);
    if (e) e.count++;
    else tagCount.set(tag.id, { tag, count: 1 });
  }
  const tags = [...tagCount.values()].sort((a, b) => b.count - a.count || a.tag.name.localeCompare(b.tag.name, 'fr'));

  // Structure (sur les éléments chargés)
  const byId = new Map(items.map((i) => [i.id, i]));
  const childCount = new Map<string, number>();
  for (const item of items) if (item.parentId && byId.has(item.parentId)) childCount.set(item.parentId, (childCount.get(item.parentId) ?? 0) + 1);
  const depthOf = (item: DashboardItem): number => {
    let depth = 0;
    let cur = item;
    const seen = new Set<string>();
    while (cur.parentId && byId.has(cur.parentId) && !seen.has(cur.id)) {
      seen.add(cur.id);
      cur = byId.get(cur.parentId)!;
      depth++;
    }
    return depth;
  };
  const roots = items.filter((i) => !i.parentId || !byId.has(i.parentId)).length;
  const biggest = [...childCount]
    .map(([id, children]) => ({ item: byId.get(id)!, children }))
    .sort((a, b) => b.children - a.children)
    .slice(0, 5);

  const isolated = items.filter((i) =>
    !i.parentId && !childCount.get(i.id) && !i.childCount
    && !i.relationsFrom?.length && !i.relationsTo?.length);

  const questions = items.filter((i) => i.type === 'QUESTION');
  const recentFirst = (a: DashboardItem, b: DashboardItem) => (time(b.updatedAt) ?? 0) - (time(a.updatedAt) ?? 0);

  return {
    contentKinds,
    withContent: items.filter((i) => (i.contents?.length ?? 0) > 0).length,
    completeness,
    dormant,
    activity,
    authors: countBy(items.filter((i) => i.createdBy), (i) => i.createdBy!.id, (i) => i.createdBy!.name),
    tags: tags.slice(0, DASHBOARD_LIST_SIZE),
    singleUseTags: tags.filter((t) => t.count === 1).map((t) => t.tag),
    roots,
    nested: items.length - roots,
    maxDepth: items.reduce((m, i) => Math.max(m, depthOf(i)), 0),
    biggest,
    isolated,
    contributions: items.reduce((s, i) => s + (i.contributionCount ?? 0), 0),
    mostDiscussed: items
      .filter((i) => (i.contributionCount ?? 0) > 0)
      .sort((a, b) => (b.contributionCount ?? 0) - (a.contributionCount ?? 0))
      .slice(0, DASHBOARD_LIST_SIZE),
    openQuestions: questions.filter((i) => !isClosedStatus(i.status, statuses)).sort(recentFirst).slice(0, DASHBOARD_LIST_SIZE),
    decidedQuestions: questions.filter((i) => isStatusIn(i.status, ['done'], statuses)).sort(recentFirst).slice(0, DASHBOARD_LIST_SIZE),
  };
}

// ---------------------------------------------------------------------------
// Suivi des tâches
// ---------------------------------------------------------------------------

/** Jours sans modification au-delà desquels une tâche en cours est « au point mort » */
export const DASHBOARD_STALL_DAYS = 7;
/** Type de relation qui empêche la cible de démarrer (RELATION_TYPES) */
const BLOCKING_RELATION = 'blocks';

type RelationEnd = { type?: string; fromItem?: { id: string; title: string; status?: string | null } };

export type NowReason =
  | { kind: 'overdue'; days: number | null }
  | { kind: 'today' }
  | { kind: 'p1' }
  | { kind: 'week'; due: string }
  | { kind: 'p2' };

export interface TaskTrackingData {
  /** Tâches ouvertes à traiter en premier, avec la raison de leur rang */
  now: { item: DashboardItem; reason: NowReason }[];
  inProgress: { item: DashboardItem; idleDays: number; stalled: boolean }[];
  toValidate: DashboardItem[];
  blocked: { item: DashboardItem; blockers: { id: string; title: string }[] }[];
  /** À faire, non bloquées, hors « à faire maintenant », par priorité puis échéance */
  ready: DashboardItem[];
  /** Par assigné : en cours, à faire (dont à valider), en retard ; NO_ASSIGNEE = non assigné */
  workload: { key: string; label?: string; active: number; todo: number; late: number }[];
  /** Tâches de « à faire maintenant » sans assigné */
  unassignedNow: DashboardItem[];
  /** Les 7 jours à partir d'aujourd'hui, avec les tâches ouvertes qui y ont leur échéance */
  week: { date: Date; items: DashboardItem[] }[];
}

const DAY = 86_400_000;

export function computeTaskTracking(items: DashboardItem[], statuses: StatusConfig[] | undefined, now: Date = new Date()): TaskTrackingData {
  const today = startOfDay(now).getTime();
  const weekEnd = today + DASHBOARD_SOON_DAYS * DAY;
  const tasks = items.filter((i) => TASK_TYPES.has(i.type) && !isClosedStatus(i.status, statuses));

  // À faire maintenant
  const rankOf = (i: DashboardItem): { rank: number; reason: NowReason } | null => {
    const due = time(i.dueDate);
    const dueDay = due === null ? null : startOfDay(new Date(due)).getTime();
    if (isItemOverdue(i, statuses, now)) return { rank: 0, reason: { kind: 'overdue', days: dueDay !== null && dueDay < today ? Math.round((today - dueDay) / DAY) : null } };
    if (dueDay === today) return { rank: 1, reason: { kind: 'today' } };
    if (i.priority === P1) return { rank: 2, reason: { kind: 'p1' } };
    if (dueDay !== null && dueDay > today && dueDay < weekEnd) return { rank: 3, reason: { kind: 'week', due: i.dueDate! } };
    if (i.priority === P2) return { rank: 4, reason: { kind: 'p2' } };
    return null;
  };
  const ranked = tasks
    .map((item) => ({ item, r: rankOf(item) }))
    .filter((x): x is { item: DashboardItem; r: { rank: number; reason: NowReason } } => x.r !== null)
    .sort((a, b) => a.r.rank - b.r.rank
      || (time(a.item.dueDate) ?? Infinity) - (time(b.item.dueDate) ?? Infinity)
      || byPriorityDesc(a.item, b.item));
  const nowIds = new Set(ranked.map((x) => x.item.id));

  // En cours
  const inProgress = tasks
    .filter((i) => isStatusIn(i.status, ['active'], statuses))
    .map((item) => {
      const idleDays = Math.max(0, Math.floor((now.getTime() - (time(item.updatedAt) ?? now.getTime())) / DAY));
      return { item, idleDays, stalled: idleDays > DASHBOARD_STALL_DAYS };
    })
    .sort((a, b) => b.idleDays - a.idleDays);

  // Bloquées : relation « blocks » reçue d'un élément non fermé
  const blocked = tasks
    .map((item) => ({
      item,
      blockers: ((item.relationsTo ?? []) as RelationEnd[])
        .filter((r) => r.type === BLOCKING_RELATION && r.fromItem && !isClosedStatus(r.fromItem.status, statuses))
        .map((r) => ({ id: r.fromItem!.id, title: r.fromItem!.title })),
    }))
    .filter((b) => b.blockers.length > 0);
  const blockedIds = new Set(blocked.map((b) => b.item.id));

  const ready = tasks
    .filter((i) => isStatusIn(i.status, ['none', 'open'], statuses) && !blockedIds.has(i.id) && !nowIds.has(i.id))
    .sort((a, b) => byPriorityDesc(a, b) || (time(a.dueDate) ?? Infinity) - (time(b.dueDate) ?? Infinity));

  // Charge par personne
  const load = new Map<string, { key: string; label?: string; active: number; todo: number; late: number }>();
  for (const i of tasks) {
    const key = assigneeKey(i) ?? NO_ASSIGNEE;
    let e = load.get(key);
    if (!e) load.set(key, (e = { key, label: assigneeLabel(i) ?? undefined, active: 0, todo: 0, late: 0 }));
    if (isItemOverdue(i, statuses, now)) e.late++;
    else if (isStatusIn(i.status, ['active'], statuses)) e.active++;
    else e.todo++;
  }

  const week = Array.from({ length: DASHBOARD_SOON_DAYS }, (_, k) => {
    const date = new Date(today + k * DAY);
    const start = startOfDay(date).getTime();
    return {
      date,
      items: tasks.filter((i) => {
        const due = time(i.dueDate);
        return due !== null && startOfDay(new Date(due)).getTime() === start;
      }),
    };
  });

  return {
    now: ranked.slice(0, DASHBOARD_LIST_SIZE * 2).map((x) => ({ item: x.item, reason: x.r.reason })),
    inProgress,
    toValidate: tasks
      .filter((i) => isStatusIn(i.status, ['review'], statuses))
      .sort((a, b) => (time(a.updatedAt) ?? 0) - (time(b.updatedAt) ?? 0)),
    blocked,
    ready: ready.slice(0, DASHBOARD_LIST_SIZE),
    workload: [...load.values()].sort((a, b) => (b.active + b.todo + b.late) - (a.active + a.todo + a.late)),
    unassignedNow: ranked.filter((x) => !assigneeKey(x.item)).map((x) => x.item),
    week,
  };
}
