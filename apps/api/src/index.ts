/*
 * Point d'entrée de l'API Fastify : enregistrement des plugins (prisma, jwt, sensible, multipart,
 * helmet, rate-limit) et de toutes les routes avec leurs préfixes. Gestion d'erreurs Zod → 400 structuré.
 * rate-limit : 100 req/min/IP par défaut globalement, routes auth sensibles surchargées à 5/min (voir auth.ts).
 * /live-sessions : séances de présentation en direct ; le flux SSE /:id/stream est exempté du rate-limit.
 * /user/tokens : jetons personnels (MCP distant) ; /mcp : serveur MCP Streamable HTTP (cf. routes/mcp.ts).
 * /local-uploads : fichiers du stockage local de dev (utils/r2.ts), enregistrée seulement sans R2 hors production.
 * rate-limit : les sous-requêtes internes du MCP distant (x-spok-internal) en sont exemptées ; /mcp a sa propre
 * limite (120/min/jeton). requestContextPlugin : contexte d'audit (origine MCP) des sous-requêtes internes.
 * multipart : plafond = DOCUMENT_MAX_SIZE (@spok/shared, règles d'envoi partagées web/API).
 * Process (type PROCESS) : canevas servi par routes/item-process.ts, sous /spaces/:id/items/:id/process.
 * /admin/tags : tags globaux et doublons de tags (routes/admin/tags.ts).
 * /items/:id/location : espace d'un élément pour son lien court (routes/item-location.ts, règle item-share-link).
 * /community-groups : groupes personnels de communautés, filtre de la sidebar (routes/community-groups.ts).
 * /spaces/:id/raw-export et /spaces/raw-import : export brut réimportable JSON/XML (routes/raw-export.ts).
 * /spaces/:id/ai : actions IA sur un espace, résumé par Mistral AI (routes/space-ai.ts, clé MISTRAL_API_KEY).
 */
import 'dotenv/config';
import * as Sentry from '@sentry/node';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';

// Sentry : actif uniquement si SENTRY_DSN est défini (no-op sinon).
// Erreurs seulement (tracesSampleRate 0) pour rester dans le tier gratuit.
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'development',
    tracesSampleRate: 0,
  });
}
import sensible from '@fastify/sensible';
import multipart from '@fastify/multipart';
import { ZodError } from 'zod';
import { Prisma } from '@spok/database';
import { DOCUMENT_MAX_SIZE } from '@spok/shared';
import { prismaPlugin } from './plugins/prisma.js';
import { jwtPlugin } from './plugins/jwt.js';
import { adminAuthPlugin } from './plugins/adminAuth.js';
import { requestContextPlugin } from './plugins/requestContext.js';
import { isInternalRequest } from './mcp/internal.js';
import { mcpRoutes } from './routes/mcp.js';
import { authRoutes } from './routes/auth.js';
import { spacesRoutes } from './routes/spaces.js';
import { communitiesRoutes } from './routes/communities.js';
import { communityGroupsRoutes } from './routes/community-groups.js';
import { invitationsRoutes } from './routes/invitations.js';
import { adminUsersRoutes } from './routes/admin/users.js';
import { adminSpacesRoutes } from './routes/admin/spaces.js';
import { adminCommunitiesRoutes } from './routes/admin/communities.js';
import { adminAnomaliesRoutes } from './routes/admin/anomalies.js';
import { adminReferentielsRoutes } from './routes/admin/referentiels.js';
import { adminTestsRoutes } from './routes/admin/tests.js';
import { adminStatsRoutes } from './routes/admin/stats.js';
import { adminAuditLogsRoutes } from './routes/admin/auditLogs.js';
import { publicMenuRoutes, adminMenuRoutes } from './routes/admin/menu.js';
import { publicNewsRoutes, adminNewsRoutes } from './routes/admin/news.js';
import { adminBackupRoutes } from './routes/admin/backup.js';
import { adminPerfRoutes } from './routes/admin/perf.js';
import { adminVolumetryRoutes } from './routes/admin/volumetry.js';
import { startVolumetryWatch } from './utils/volumetryWatch.js';
import { startAdminStatsWatch } from './utils/adminStatsWatch.js';
import { adminDuplicatesRoutes } from './routes/admin/duplicates.js';
import { adminTagsRoutes } from './routes/admin/tags.js';
import { contactRoutes } from './routes/contact.js';
import { searchRoutes } from './routes/search.js';
import { itemLocationRoutes } from './routes/item-location.js';
import { localUploadsRoutes } from './routes/local-uploads.js';
import { isLocalStorageMode } from './utils/r2.js';
import { userRoutes } from './routes/user.js';
import { userTasksRoutes } from './routes/user-tasks.js';
import { calendarFeedsRoutes } from './routes/calendar-feeds.js';
import { personalTokensRoutes } from './routes/personal-tokens.js';
import { agendaRoutes } from './routes/agenda.js';
import { reviewQueueRoutes } from './routes/review-queue.js';
import { dayPlanRoutes } from './routes/day-plan.js';
import { graphRoutes } from './routes/graph.js';
import { notificationsRoutes } from './routes/notifications.js';
import { itemTemplatesRoutes } from './routes/item-templates.js';
import { activityRoutes } from './routes/activity.js';
import { urlMetaRoutes } from './routes/url-meta.js';
import { spacePreferencesRoutes } from './routes/space-preferences.js';
import { rawExportRoutes } from './routes/raw-export.js';
import { spaceAiRoutes } from './routes/space-ai.js';
import { liveSessionsRoutes } from './routes/live-sessions.js';

const envToLogger = {
  development: {
    transport: {
      target: 'pino-pretty',
      options: {
        translateTime: 'HH:MM:ss Z',
        ignore: 'pid,hostname',
      },
    },
  },
  production: true,
  test: false,
};

/**
 * Formate les erreurs Zod en messages lisibles
 */
function formatZodError(error: ZodError): { message: string; field?: string; details: string[] } {
  const details = error.errors.map((e) => {
    const path = e.path.join('.');
    return path ? `${path}: ${e.message}` : e.message;
  });

  const firstError = error.errors[0];
  const field = firstError?.path?.join('.');

  return {
    message: `Données invalides: ${details[0]}`,
    field: field || undefined,
    details,
  };
}

/**
 * Formate les erreurs Prisma en messages lisibles
 */
function formatPrismaError(error: Prisma.PrismaClientKnownRequestError): {
  statusCode: number;
  message: string;
  code: string;
} {
  switch (error.code) {
    case 'P2002': {
      // Unique constraint violation
      const target = (error.meta?.target as string[])?.join(', ') || 'champ';
      return {
        statusCode: 409,
        message: `Cette valeur existe déjà pour: ${target}`,
        code: 'UNIQUE_CONSTRAINT',
      };
    }
    case 'P2003':
      // Foreign key constraint violation
      return {
        statusCode: 400,
        message: 'Référence invalide: l\'élément lié n\'existe pas',
        code: 'FOREIGN_KEY_CONSTRAINT',
      };
    case 'P2025':
      // Record not found
      return {
        statusCode: 404,
        message: 'Élément non trouvé',
        code: 'NOT_FOUND',
      };
    case 'P2014':
      // Required relation violation
      return {
        statusCode: 400,
        message: 'Une relation requise est manquante',
        code: 'REQUIRED_RELATION',
      };
    default:
      return {
        statusCode: 500,
        message: `Erreur base de données (${error.code})`,
        code: error.code,
      };
  }
}

async function buildApp() {
  const app = Fastify({
    logger: envToLogger[process.env.NODE_ENV as keyof typeof envToLogger] ?? true,
    // Railway place 2 proxys devant l'API (edge public puis proxy interne 100.64.0.1, relevé le 2026-10-12) :
    // sans ce réglage request.ip vaut 100.64.0.1 pour tous et les limites de débit par IP deviennent un quota commun.
    // Ne pas passer à `true` : on ferait confiance à un X-Forwarded-For forgé par le client.
    trustProxy: 2,
  });

  // Surveillance des temps de réponse et volumes de données
  const SLOW_THRESHOLD_MS = 1000;   // log si > 1s
  const HEAVY_THRESHOLD_KB = 500;   // log si > 500 Ko
  const PERF_BUFFER_SIZE = 500;     // dernières entrées conservées

  interface PerfEntry {
    timestamp: string;
    method: string;
    url: string;
    status: number;
    ms: number;
    kb: number;
    slow: boolean;
    heavy: boolean;
  }

  const perfBuffer: PerfEntry[] = [];

  // Expose le buffer sur l'instance pour que les routes admin y accèdent
  (app as any).perfBuffer = perfBuffer;

  app.addHook('onResponse', (request, reply, done) => {
    const ms = Math.round(reply.elapsedTime);
    const bytes = Number(reply.getHeader('content-length') ?? 0);
    const kb = Math.round(bytes / 1024);
    const url = request.url.split('?')[0];
    const method = request.method;
    const status = reply.statusCode;

    const isSlow = ms > SLOW_THRESHOLD_MS;
    const isHeavy = kb > HEAVY_THRESHOLD_KB;

    if (isSlow || isHeavy) {
      app.log.warn(`[PERF] ${method} ${url} → ${status} | ${isSlow ? `SLOW ${ms}ms` : ''} ${isHeavy ? `HEAVY ${kb}Ko` : ''}`.trim());
    }

    // Toujours enregistrer dans le buffer (pour l'admin)
    if (perfBuffer.length >= PERF_BUFFER_SIZE) perfBuffer.shift();
    perfBuffer.push({ timestamp: new Date().toISOString(), method, url, status, ms, kb, slow: isSlow, heavy: isHeavy });

    done();
  });

  // Gestionnaire d'erreurs global
  app.setErrorHandler((error, request, reply) => {
    app.log.error(error);

    // Toute réponse 5xx part à Sentry, quelle que soit la branche (Prisma connue, statusCode posé, inconnue).
    // Les 4xx attendues (validation, droits, introuvable) n'y vont pas. Avant le 2026-12-06, seules les erreurs
    // « inconnues » étaient envoyées : une 500 Prisma ou une erreur portant statusCode 500 passait inaperçue.
    const reportServerError = (statusCode: number) => {
      if (statusCode < 500 || !process.env.SENTRY_DSN) return;
      Sentry.captureException(error, {
        extra: { method: request.method, url: request.url, statusCode, userId: (request as any).user?.userId },
      });
    };

    // Erreurs de validation Zod
    if (error instanceof ZodError) {
      const formatted = formatZodError(error);
      return reply.status(400).send({
        statusCode: 400,
        error: 'Validation Error',
        message: formatted.message,
        field: formatted.field,
        details: formatted.details,
        code: 'VALIDATION_ERROR',
      });
    }

    // Erreurs Prisma connues
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const formatted = formatPrismaError(error);
      reportServerError(formatted.statusCode);
      return reply.status(formatted.statusCode).send({
        statusCode: formatted.statusCode,
        error: 'Database Error',
        message: formatted.message,
        code: formatted.code,
      });
    }

    // Erreurs Prisma de validation
    if (error instanceof Prisma.PrismaClientValidationError) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'Validation Error',
        message: 'Données invalides pour la base de données',
        code: 'PRISMA_VALIDATION',
      });
    }

    // Erreurs Fastify (via @fastify/sensible)
    if ('statusCode' in error && typeof error.statusCode === 'number') {
      reportServerError(error.statusCode);
      return reply.status(error.statusCode).send({
        statusCode: error.statusCode,
        error: error.name || 'Error',
        message: error.message || 'Une erreur est survenue',
        code: (error as any).code,
      });
    }

    // Erreur inconnue → 500, remontée à Sentry
    reportServerError(500);
    const statusCode = 500;
    const message =
      process.env.NODE_ENV === 'development'
        ? error.message
        : 'Une erreur interne est survenue';

    return reply.status(statusCode).send({
      statusCode,
      error: 'Internal Server Error',
      message,
      code: 'INTERNAL_ERROR',
    });
  });

  // Gestionnaire 404 pour les routes non trouvées
  app.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      statusCode: 404,
      error: 'Not Found',
      message: `Route non trouvée: ${request.method} ${request.url}`,
      code: 'ROUTE_NOT_FOUND',
      availableRoutes: ['/health', '/auth/*', '/spaces/*', '/communities/*', '/live-sessions/*', '/admin/*', '/mcp'],
    });
  });

  // Register plugins
  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://spok').split(',');
  await app.register(cors, {
    origin: allowedOrigins,
    credentials: true,
  });

  await app.register(helmet);
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    allowList: (req) => isInternalRequest(req.headers as Record<string, unknown>),
  });
  await app.register(requestContextPlugin);

  await app.register(sensible);
  // Plafond multipart = plus gros fichier autorisé (documents), cf. uploadRules de @spok/shared
  await app.register(multipart, { limits: { fileSize: DOCUMENT_MAX_SIZE } });

  await app.register(prismaPlugin);
  await app.register(jwtPlugin);
  await app.register(adminAuthPlugin);

  // Register routes
  await app.register(authRoutes, { prefix: '/auth' });
  await app.register(spacesRoutes, { prefix: '/spaces' });
  await app.register(spacePreferencesRoutes, { prefix: '/spaces' });
  await app.register(rawExportRoutes, { prefix: '/spaces' });
  await app.register(spaceAiRoutes, { prefix: '/spaces' });
  await app.register(communitiesRoutes, { prefix: '/communities' });
  await app.register(communityGroupsRoutes, { prefix: '/community-groups' });
  await app.register(invitationsRoutes, { prefix: '/invitations' });
  await app.register(adminUsersRoutes, { prefix: '/admin/users' });
  await app.register(adminSpacesRoutes, { prefix: '/admin/spaces' });
  await app.register(adminCommunitiesRoutes, { prefix: '/admin/communities' });
  await app.register(adminAnomaliesRoutes, { prefix: '/admin/anomalies' });
  await app.register(adminReferentielsRoutes, { prefix: '/admin/referentiels' });
  await app.register(adminTestsRoutes, { prefix: '/admin/tests' });
  await app.register(adminStatsRoutes, { prefix: '/admin/stats' });
  await app.register(adminAuditLogsRoutes, { prefix: '/admin/audit-logs' });
  await app.register(adminMenuRoutes, { prefix: '/admin/menu' });
  await app.register(adminBackupRoutes, { prefix: '/admin/backup-log' });
  await app.register(adminPerfRoutes, { prefix: '/admin/perf' });
  await app.register(adminVolumetryRoutes, { prefix: '/admin/volumetry' });
  await app.register(adminDuplicatesRoutes, { prefix: '/admin/duplicates' });
  await app.register(adminTagsRoutes, { prefix: '/admin/tags' });
  await app.register(publicMenuRoutes, { prefix: '/menu' });
  await app.register(adminNewsRoutes, { prefix: '/admin/news' });
  await app.register(publicNewsRoutes, { prefix: '/news' });
  await app.register(contactRoutes, { prefix: '/contact' });
  await app.register(searchRoutes, { prefix: '/search' });
  // Lien court d'un élément (règle item-share-link) : espace d'un élément connu par son seul identifiant
  await app.register(itemLocationRoutes, { prefix: '/items' });
  // Stockage local de dev (pas de R2, hors production) : sert les fichiers envoyés — absent en prod
  if (isLocalStorageMode()) await app.register(localUploadsRoutes, { prefix: '/local-uploads' });
  await app.register(userRoutes, { prefix: '/user' });
  await app.register(userTasksRoutes, { prefix: '/user' });
  await app.register(calendarFeedsRoutes, { prefix: '/user' });
  await app.register(personalTokensRoutes, { prefix: '/user' });
  await app.register(agendaRoutes, { prefix: '/user' });
  await app.register(reviewQueueRoutes, { prefix: '/user' });
  await app.register(dayPlanRoutes, { prefix: '/user' });
  await app.register(graphRoutes);
  await app.register(notificationsRoutes, { prefix: '/notifications' });
  await app.register(itemTemplatesRoutes, { prefix: '/item-templates' });
  await app.register(activityRoutes, { prefix: '/activity' });
  await app.register(liveSessionsRoutes, { prefix: '/live-sessions' });
  await app.register(urlMetaRoutes);
  await app.register(mcpRoutes);

  // Health check
  app.get('/health', async () => {
    let database = 'disconnected';
    let databaseError: string | undefined;
    try {
      await app.prisma.$queryRaw`SELECT 1`;
      database = 'connected';
    } catch (err) {
      database = 'disconnected';
      databaseError = err instanceof Error ? err.message : 'Erreur inconnue';
    }
    return {
      status: database === 'connected' ? 'ok' : 'degraded',
      database,
      databaseError,
      timestamp: new Date().toISOString(),
      env: process.env.NODE_ENV,
    };
  });

  return app;
}

async function start() {
  const app = await buildApp();

  const port = parseInt(process.env.API_PORT || '3001', 10);
  const host = process.env.API_HOST || '0.0.0.0';

  // Graceful shutdown handler
  const shutdown = async (signal: string) => {
    app.log.info(`${signal} received, shutting down gracefully...`);
    try {
      await app.close();
      app.log.info('Server closed');
      process.exit(0);
    } catch (err) {
      app.log.error(err, 'Error during shutdown');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  try {
    await app.listen({ port, host });
    console.log(`Server running at http://${host}:${port}`);
    // Surveillance de la volumétrie (2026-11-18) : alerte les admins au-delà des seuils, jamais de purge automatique
    startVolumetryWatch(app.prisma, app.log);
    // Statistiques admin (2026-12-09) : comptées une fois par semaine, jamais à chaque visite de la page
    startAdminStatsWatch(app.prisma, app.log);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
