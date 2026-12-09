/* Statistiques globales admin (préfixe /admin/stats, admin seulement) : compteurs par entité, activité par jour, par type,
   10 espaces les plus actifs. Depuis 2026-12-09 (élément SPOK cmx5x80dj0435yzo5mywiw127) rien n'est compté à la visite :
   - GET /?period=30d : lit le dernier comptage gardé (utils/adminStatsWatch.ts), découpé à la période ; s'il n'en existe
     aucun (première fois), le compte une fois.
   - POST /recount : recompte tout sur ordre d'un admin (bouton « Recompter maintenant »), renvoie le nouveau comptage.
   Le comptage automatique a lieu une fois par semaine (registre @spok/shared adminStats.ts). */
import { FastifyPluginAsync } from 'fastify';
import { ADMIN_STATS_DEFAULT_PERIOD } from '@spok/shared';
import { loadAdminStats, recomputeAdminStats, sliceAdminStats } from '../../utils/adminStatsWatch.js';

export const adminStatsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook('preHandler', fastify.authenticateAdmin);

  fastify.get('/', async (request) => {
    const { period = ADMIN_STATS_DEFAULT_PERIOD } = request.query as { period?: string };
    const snapshot = (await loadAdminStats(fastify.prisma)) ?? (await recomputeAdminStats(fastify.prisma));
    return sliceAdminStats(snapshot, period);
  });

  fastify.post('/recount', async (request) => {
    const { period = ADMIN_STATS_DEFAULT_PERIOD } = request.query as { period?: string };
    const snapshot = await recomputeAdminStats(fastify.prisma);
    return sliceAdminStats(snapshot, period);
  });
};
