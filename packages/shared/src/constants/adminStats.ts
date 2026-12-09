/* Registre des statistiques d'administration (page Admin › Statistiques, élément SPOK cmx5x80dj0435yzo5mywiw127,
   décision Thomas 2026-12-09) : les comptages pèsent sur toute la base, ils ne sont donc plus refaits à chaque visite.
   L'API les calcule une fois par semaine (ADMIN_STATS_REFRESH_DAYS, utils/adminStatsWatch.ts), les garde dans
   app_config (clé ADMIN_STATS_CONFIG_KEY) et ne les recompte sur ordre que par POST /admin/stats/recount.
   ADMIN_STATS_PERIODS : seule source des périodes proposées (boutons de la page, découpage côté API).
   Types : réponse de GET /admin/stats et POST /admin/stats/recount, partagés web / API. */

/** Délai entre deux comptages automatiques, en jours */
export const ADMIN_STATS_REFRESH_DAYS = 7;
/** Fréquence à laquelle l'API regarde l'âge du dernier comptage, en heures */
export const ADMIN_STATS_CHECK_INTERVAL_HOURS = 1;
/** Clé de la ligne app_config qui garde le dernier comptage */
export const ADMIN_STATS_CONFIG_KEY = 'admin_stats_snapshot';

/** Périodes de l'activité : days = null → tout l'historique */
export const ADMIN_STATS_PERIODS = [
  { value: '7d', label: '7j', days: 7 },
  { value: '30d', label: '30j', days: 30 },
  { value: '90d', label: '90j', days: 90 },
  { value: '365d', label: '1an', days: 365 },
  { value: 'all', label: 'Tout', days: null },
] as const satisfies ReadonlyArray<{ value: string; label: string; days: number | null }>;

export type AdminStatsPeriod = (typeof ADMIN_STATS_PERIODS)[number]['value'];
export const ADMIN_STATS_DEFAULT_PERIOD: AdminStatsPeriod = '30d';

export interface AdminStatsDay { date: string; itemsCreated: number; itemsModified: number; contributions: number }

/** Ce qui est compté et gardé (tout l'historique ; la période ne fait que découper timeSeries) */
export interface AdminStatsSnapshot {
  computedAt: string;
  totals: { items: number; contributions: number; users: number; spaces: number };
  timeSeries: AdminStatsDay[];
  byType: Array<{ type: string; count: number }>;
  topSpaces: Array<{ spaceId: string; spaceName: string; itemCount: number; contributionCount: number }>;
}

/** Réponse de GET /admin/stats : le comptage gardé, série découpée à la période, date du prochain comptage */
export interface AdminStatsResponse extends AdminStatsSnapshot {
  nextComputeAt: string;
}

/** Date du prochain comptage automatique après un comptage fait à computedAt */
export function adminStatsNextComputeAt(computedAt: Date): Date {
  return new Date(computedAt.getTime() + ADMIN_STATS_REFRESH_DAYS * 24 * 3600_000);
}
