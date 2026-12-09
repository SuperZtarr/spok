/* Statistiques d'administration comptées une fois par semaine (élément SPOK cmx5x80dj0435yzo5mywiw127, décision Thomas
   2026-12-09) : les comptages parcourent toute la base, ils ne sont plus refaits à chaque visite de Admin › Statistiques.
   - computeAdminStats(prisma) : compte tout l'historique (totaux, activité par jour, par type, 10 espaces les plus actifs).
   - recomputeAdminStats(prisma) : compte et garde le résultat dans app_config (ADMIN_STATS_CONFIG_KEY). Un seul comptage
     à la fois : un appel pendant un comptage en cours reçoit le même résultat.
   - loadAdminStats(prisma) : dernier comptage gardé, ou null.
   - sliceAdminStats(snapshot, period) : découpe l'activité à la période demandée (jours vides complétés), sans recompter.
   - runAdminStatsWatch / startAdminStatsWatch : lancée au démarrage de l'API (index.ts), regarde toutes les
     ADMIN_STATS_CHECK_INTERVAL_HOURS heures l'âge du dernier comptage et ne recompte qu'au-delà de ADMIN_STATS_REFRESH_DAYS.
   Délais et périodes : registre @spok/shared constants/adminStats.ts, jamais recopiés ici.
   Lu par routes/admin/stats.ts (GET lit, POST /recount recompte sur ordre). */
import type { PrismaClient } from '@spok/database';
import {
  ADMIN_STATS_CONFIG_KEY, ADMIN_STATS_PERIODS, ADMIN_STATS_DEFAULT_PERIOD, ADMIN_STATS_REFRESH_DAYS, ADMIN_STATS_CHECK_INTERVAL_HOURS,
  adminStatsNextComputeAt, type AdminStatsSnapshot, type AdminStatsDay, type AdminStatsResponse,
} from '@spok/shared';

const DAY_MS = 24 * 3600_000;
const toDay = (d: unknown) => (typeof d === 'string' ? d.slice(0, 10) : new Date(d as Date).toISOString().split('T')[0]);

export async function computeAdminStats(prisma: PrismaClient, now = new Date()): Promise<AdminStatsSnapshot> {
  const [items, contributions, users, spaces] = await Promise.all([
    prisma.item.count(), prisma.contribution.count(), prisma.user.count(), prisma.space.count(),
  ]);

  const [created, contribs, modified] = await Promise.all([
    prisma.$queryRaw<Array<{ date: unknown; count: bigint }>>`
      SELECT DATE("createdAt") as date, COUNT(*) as count FROM items GROUP BY DATE("createdAt")`,
    prisma.$queryRaw<Array<{ date: unknown; count: bigint }>>`
      SELECT DATE("createdAt") as date, COUNT(*) as count FROM contributions GROUP BY DATE("createdAt")`,
    prisma.$queryRaw<Array<{ date: unknown; count: bigint }>>`
      SELECT DATE(al."createdAt") as date, COUNT(*) as count FROM audit_logs al
      WHERE al.action = 'UPDATE' AND al.entity = 'Item' GROUP BY DATE(al."createdAt")`,
  ]);
  const days = new Map<string, AdminStatsDay>();
  const day = (d: string) => {
    if (!days.has(d)) days.set(d, { date: d, itemsCreated: 0, itemsModified: 0, contributions: 0 });
    return days.get(d)!;
  };
  for (const r of created) day(toDay(r.date)).itemsCreated = Number(r.count);
  for (const r of contribs) day(toDay(r.date)).contributions = Number(r.count);
  for (const r of modified) day(toDay(r.date)).itemsModified = Number(r.count);

  const byTypeRaw = await prisma.item.groupBy({ by: ['type'], _count: true });

  const topRaw = await prisma.$queryRaw<
    Array<{ spaceId: string; spaceName: string; itemCount: bigint; contributionCount: bigint }>
  >`
    SELECT s.id as "spaceId", s.name as "spaceName",
      (SELECT COUNT(*) FROM items i WHERE i."spaceId" = s.id) as "itemCount",
      (SELECT COUNT(*) FROM contributions c JOIN items i ON c."itemId" = i.id WHERE i."spaceId" = s.id) as "contributionCount"
    FROM spaces s
    ORDER BY (
      (SELECT COUNT(*) FROM items i WHERE i."spaceId" = s.id) +
      (SELECT COUNT(*) FROM contributions c JOIN items i ON c."itemId" = i.id WHERE i."spaceId" = s.id)
    ) DESC
    LIMIT 10
  `;

  return {
    computedAt: now.toISOString(),
    totals: { items, contributions, users, spaces },
    timeSeries: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    byType: byTypeRaw.map((r) => ({ type: r.type, count: r._count as number })),
    topSpaces: topRaw.map((r) => ({
      spaceId: r.spaceId, spaceName: r.spaceName,
      itemCount: Number(r.itemCount), contributionCount: Number(r.contributionCount),
    })),
  };
}

let inFlight: Promise<AdminStatsSnapshot> | null = null;

export function recomputeAdminStats(prisma: PrismaClient): Promise<AdminStatsSnapshot> {
  if (!inFlight) {
    inFlight = (async () => {
      const snapshot = await computeAdminStats(prisma);
      const value = snapshot as unknown as object;
      await prisma.appConfig.upsert({
        where: { key: ADMIN_STATS_CONFIG_KEY },
        create: { key: ADMIN_STATS_CONFIG_KEY, value },
        update: { value },
      });
      return snapshot;
    })().finally(() => { inFlight = null; });
  }
  return inFlight;
}

export async function loadAdminStats(prisma: PrismaClient): Promise<AdminStatsSnapshot | null> {
  const row = await prisma.appConfig.findUnique({ where: { key: ADMIN_STATS_CONFIG_KEY } });
  return (row?.value as unknown as AdminStatsSnapshot | undefined) ?? null;
}

/** Activité limitée à la période (jours sans activité complétés), le reste tel que compté */
export function sliceAdminStats(snapshot: AdminStatsSnapshot, period: string, now = new Date()): AdminStatsResponse {
  const nextComputeAt = adminStatsNextComputeAt(new Date(snapshot.computedAt)).toISOString();
  const found = ADMIN_STATS_PERIODS.find((p) => p.value === period)
    ?? ADMIN_STATS_PERIODS.find((p) => p.value === ADMIN_STATS_DEFAULT_PERIOD)!;
  const days: number | null = found.days;
  if (days === null) return { ...snapshot, nextComputeAt };

  const since = new Date(now.getTime() - days * DAY_MS);
  const sinceKey = since.toISOString().split('T')[0];
  const byDate = new Map(snapshot.timeSeries.filter((d) => d.date >= sinceKey).map((d) => [d.date, d]));
  for (const cur = new Date(since); cur <= now; cur.setDate(cur.getDate() + 1)) {
    const k = cur.toISOString().split('T')[0];
    if (!byDate.has(k)) byDate.set(k, { date: k, itemsCreated: 0, itemsModified: 0, contributions: 0 });
  }
  const timeSeries = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  return { ...snapshot, timeSeries, nextComputeAt };
}

/** Recompte si aucun comptage n'est gardé ou s'il a plus de ADMIN_STATS_REFRESH_DAYS jours. Renvoie true s'il a compté. */
export async function runAdminStatsWatch(prisma: PrismaClient, now = new Date()): Promise<boolean> {
  const last = await loadAdminStats(prisma);
  if (last && now.getTime() - new Date(last.computedAt).getTime() < ADMIN_STATS_REFRESH_DAYS * DAY_MS) return false;
  await recomputeAdminStats(prisma);
  return true;
}

/** Surveillance périodique ; minuteurs non bloquants (unref) pour ne pas retenir l'arrêt du processus. */
export function startAdminStatsWatch(prisma: PrismaClient, log: { error: (o: unknown, msg: string) => void }) {
  const tick = () => { runAdminStatsWatch(prisma).catch((err) => log.error(err, 'Comptage des statistiques admin en échec')); };
  const first = setTimeout(tick, 90_000);
  const every = setInterval(tick, ADMIN_STATS_CHECK_INTERVAL_HOURS * 3600_000);
  first.unref();
  every.unref();
  return () => { clearTimeout(first); clearInterval(every); };
}
