/* Journal d'audit global (admin) : tous espaces, filtres entité/action/utilisateur/dates, restauration.
 * Restaurer l'assigné d'un item repose la date d'assignation (assignmentStamp — accusé de lecture).
 * Copie de séance verrouillée (itemLock) : seul le rangement (parentId, position) peut être restauré.
 * Recréation d'espace/communauté : utils/audit.ts (spaceRestoreData, communityRestoreData) — l'ancien
 * isPublic des entrées d'audit antérieures est converti en visibility.
 * Alerte d'accumulation : plus ici (2026-11-18), voir utils/volumetryWatch.ts ; purges manuelles en fin de fichier.
 * Restauration d'un élément supprimé (unitaire et par lot, 2026-11-21) : recrée aussi ses contenus et données
 * sécurisées sauvegardés dans « before » (restoreItemContents / restoreItemSecrets), fichiers sortis d'abord de la
 * corbeille du stockage (restoreDeletedItemFiles, 2026-11-26 ; perdus → lostFiles). Liste : redactAuditChanges
 * (chiffrés jamais renvoyés).
 * Espace d'un élément recréé : restoredItemSpaceId (l'entrée perd spaceId quand l'espace est supprimé, FK SetNull) ;
 * lot : orderBatchForRestore (parents avant enfants), relançable sans doublon (existants ignorés) — 2026-12-05.
 * Lot d'un espace supprimé (bug cmxax2ua500ngdrrwpyde9o2u, 2026-12-09) : membres et tags propres de l'espace
 * (restoreSpaceExtras), relations avec leur commentaire, puis — une fois TOUS les éléments recréés — leurs liens
 * (restoreItemLinks : tags, réf. externes, contributions, Question, blocs d'Article, canevas, url / assignation).
 * Ce qui renvoie à une chose disparue est sauté et signalé dans le message du résultat.
 * Copie de séance (lockedAt) : verrou levé pour un admin global en mode admin (adminLockBypass, 2026-12-15).
 */
import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { AuditAction, AuditEntity } from '@spok/shared';
import { assignmentStamp } from '../../utils/assignment.js';
import { adminLockBypass, isLocked, LOCKED_MESSAGE } from '../../utils/itemLock.js';
import {
  communityRestoreData, orderBatchForRestore, restoredCommunityVisibility, restoredItemSpaceId, spaceRestoreData,
} from '../../utils/audit.js';
import { restoreItemContents, restoreDeletedItemFiles } from '../../utils/itemContentCopy.js';
import { restoreItemSecrets, redactAuditChanges } from '../../utils/itemSecrets.js';
import { restoreItemLinks, restoreSpaceExtras } from '../../utils/itemLinksBackup.js';

const querySchema = z.object({
  entity: z.enum(['Item', 'ItemRelation', 'Space', 'Community', 'Tag']).optional(),
  action: z.enum(['CREATE', 'UPDATE', 'DELETE', 'MOVE', 'BULK_MOVE', 'ADD_RELATION', 'DELETE_RELATION', 'MERGE']).optional(),
  entityId: z.string().optional(),
  userId: z.string().optional(),
  spaceId: z.string().optional(),
  communityId: z.string().optional(),
  batchId: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const adminAuditLogsRoutes: FastifyPluginAsync = async (fastify) => {
  // All routes require admin authentication
  fastify.addHook('preHandler', fastify.authenticateAdmin);

  // GET /admin/audit-logs - List all audit logs with filters and pagination
  fastify.get<{
    Querystring: z.infer<typeof querySchema>;
  }>('/', async (request) => {
    const query = querySchema.parse(request.query);
    const { page, pageSize, entity, action, entityId, userId, spaceId, communityId, batchId, from, to } = query;

    const where: any = {};

    if (entity) where.entity = entity;
    if (action) where.action = action;
    if (entityId) where.entityId = entityId;
    if (userId) where.userId = userId;
    if (spaceId) where.spaceId = spaceId;
    if (batchId) where.batchId = batchId;

    // Filter by communityId: find logs for spaces belonging to this community
    if (communityId) {
      const communitySpaces = await fastify.prisma.space.findMany({
        where: { communityId },
        select: { id: true },
      });
      const spaceIds = communitySpaces.map(s => s.id);
      // Include logs for these spaces OR logs directly on the community entity
      where.OR = [
        { spaceId: { in: spaceIds } },
        { entity: 'Community', entityId: communityId },
      ];
    }

    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(from);
      if (to) where.createdAt.lte = new Date(to);
    }

    const [logs, total] = await Promise.all([
      fastify.prisma.auditLog.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          space: {
            select: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      fastify.prisma.auditLog.count({ where }),
    ]);

    return {
      data: logs.map((log) => ({
        ...log,
        // Données sécurisées : chiffrés jamais renvoyés (libellés gardés pour l'admin)
        changes: redactAuditChanges(log.changes, { keepLabels: true }) as any,
        action: log.action as AuditAction,
        entity: log.entity as AuditEntity,
      })),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  });

  // GET /admin/audit-logs/stats - Audit log statistics
  fastify.get('/stats', async () => {
    const [
      totalCount,
      entityCounts,
      actionCounts,
      batchCount,
    ] = await Promise.all([
      fastify.prisma.auditLog.count(),
      fastify.prisma.auditLog.groupBy({
        by: ['entity'],
        _count: true,
        orderBy: { _count: { entity: 'desc' } },
      }),
      fastify.prisma.auditLog.groupBy({
        by: ['action'],
        _count: true,
        orderBy: { _count: { action: 'desc' } },
      }),
      fastify.prisma.auditLog.groupBy({
        by: ['batchId'],
        where: { batchId: { not: null } },
        _count: true,
      }),
    ]);

    // Get recent daily activity (last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const recentLogs = await fastify.prisma.auditLog.findMany({
      where: { createdAt: { gte: thirtyDaysAgo } },
      select: { createdAt: true },
      orderBy: { createdAt: 'asc' },
    });

    // Group by day
    const dailyActivity: Record<string, number> = {};
    for (const log of recentLogs) {
      const day = log.createdAt.toISOString().split('T')[0];
      dailyActivity[day] = (dailyActivity[day] || 0) + 1;
    }

    // Estimate storage size (rough: ~500 bytes per log)
    const estimatedSizeBytes = totalCount * 500;

    // L'alerte d'accumulation (AUDIT_ALERT) ne part plus d'ici depuis le 2026-11-18 : la surveillance périodique de
    // la volumétrie (utils/volumetryWatch.ts) la déclenche, seuils du registre @spok/shared volumetry.ts.

    return {
      totalCount,
      entityBreakdown: entityCounts.map(e => ({
        entity: e.entity,
        count: e._count,
      })),
      actionBreakdown: actionCounts.map(a => ({
        action: a.action,
        count: a._count,
      })),
      batchCount: batchCount.length,
      dailyActivity,
      estimatedSizeMB: Math.round(estimatedSizeBytes / 1024 / 1024 * 100) / 100,
    };
  });

  // POST /admin/audit-logs/:id/restore - Restore from a single audit log
  fastify.post<{
    Params: { id: string };
    Body: { fieldsToRestore?: string[] };
  }>('/:id/restore', async (request, reply) => {
    const log = await fastify.prisma.auditLog.findUnique({
      where: { id: request.params.id },
    });

    if (!log) {
      return reply.notFound('Audit log not found');
    }

    const changes = log.changes as { before?: Record<string, unknown>; after?: Record<string, unknown> } | null;

    // Handle UPDATE/MOVE: restore selected fields to their before-state
    if ((log.action === 'UPDATE' || log.action === 'MOVE') && changes?.before) {
      const body = request.body as { fieldsToRestore?: string[] } | null;
      const fieldsToRestore = body?.fieldsToRestore;

      // Determine which fields to restore
      const before = changes.before;
      const restoreData: Record<string, unknown> = {};

      // Allowed fields for each entity type
      const ITEM_FIELDS = ['type', 'title', 'description', 'content', 'url', 'status', 'priority', 'position', 'dueDate', 'startDate', 'endDate', 'parentId', 'spaceId', 'assignedToId', 'assignedToName'];
      const SPACE_FIELDS = ['name', 'description', 'type', 'parentId', 'communityId', 'visibility', 'defaultRole', 'defaultView', 'position', 'avatarUrl', 'coverUrl'];
      const COMMUNITY_FIELDS = ['name', 'description', 'visibility', 'context', 'avatarUrl', 'coverUrl'];

      let allowedFields: string[];
      switch (log.entity) {
        case 'Item': allowedFields = ITEM_FIELDS; break;
        case 'Space': allowedFields = SPACE_FIELDS; break;
        case 'Community': allowedFields = COMMUNITY_FIELDS; break;
        default:
          return reply.badRequest(`Restore not supported for entity type: ${log.entity}`);
      }

      for (const field of (fieldsToRestore || Object.keys(before))) {
        // Ancienne entrée de communauté : isPublic (supprimé) se restaure en visibility
        if (log.entity === 'Community' && field === 'isPublic' && field in before && !('visibility' in before)) {
          restoreData.visibility = restoredCommunityVisibility(before);
          continue;
        }
        if (allowedFields.includes(field) && field in before) {
          let value = before[field];
          // Convert date strings back to Date objects for Prisma
          if (['dueDate', 'startDate', 'endDate'].includes(field) && typeof value === 'string') {
            value = new Date(value);
          }
          restoreData[field] = value ?? null;
        }
      }

      if (Object.keys(restoreData).length === 0) {
        return reply.badRequest('No valid fields to restore');
      }

      let restored: unknown;
      switch (log.entity) {
        case 'Item': {
          const existing = await fastify.prisma.item.findUnique({ where: { id: log.entityId } });
          if (!existing) return reply.notFound('Item no longer exists');
          if (isLocked(existing) && Object.keys(restoreData).some((f) => f !== 'parentId' && f !== 'position') && !(await adminLockBypass(fastify.prisma, request))) {
            return reply.forbidden(LOCKED_MESSAGE);
          }
          // Restaurer l'assigné = nouvelle assignation (accusé de lecture, utils/assignment.ts)
          const stamp = 'assignedToId' in restoreData
            ? assignmentStamp(existing.assignedToId, restoreData.assignedToId as string | null, request.user.userId)
            : {};
          restored = await fastify.prisma.item.update({
            where: { id: log.entityId },
            data: { ...restoreData, ...stamp } as any,
          });
          break;
        }
        case 'Space': {
          const existing = await fastify.prisma.space.findUnique({ where: { id: log.entityId } });
          if (!existing) return reply.notFound('Space no longer exists');
          restored = await fastify.prisma.space.update({
            where: { id: log.entityId },
            data: restoreData as any,
          });
          break;
        }
        case 'Community': {
          const existing = await fastify.prisma.community.findUnique({ where: { id: log.entityId } });
          if (!existing) return reply.notFound('Community no longer exists');
          restored = await fastify.prisma.community.update({
            where: { id: log.entityId },
            data: restoreData as any,
          });
          break;
        }
      }

      await fastify.prisma.auditLog.create({
        data: {
          action: 'UPDATE',
          entity: log.entity,
          entityId: log.entityId,
          spaceId: log.spaceId,
          userId: request.user.userId,
          changes: {
            before: changes.after || {},
            after: restoreData,
            restoredFromAuditLogId: log.id,
            restoredFields: Object.keys(restoreData),
          } as any,
        },
      });

      return { success: true, restored, entity: log.entity, restoredFields: Object.keys(restoreData) };
    }

    if (log.action !== 'DELETE' || !changes?.before) {
      return reply.badRequest('Only DELETE or UPDATE/MOVE logs with before-state can be restored');
    }

    const before = changes.before;

    switch (log.entity) {
      case 'Item': {
        const existing = await fastify.prisma.item.findUnique({ where: { id: log.entityId } });
        if (existing) {
          return reply.conflict('Item already exists');
        }

        // Check parent exists
        let parentId = before.parentId as string | null;
        if (parentId) {
          const parentExists = await fastify.prisma.item.findUnique({ where: { id: parentId }, select: { id: true } });
          if (!parentExists) parentId = null;
        }

        // Check space exists (log.spaceId perdu si l'espace a été supprimé → before.spaceId)
        const itemSpaceId = restoredItemSpaceId(log.spaceId, before);
        const spaceExists = itemSpaceId
          ? await fastify.prisma.space.findUnique({ where: { id: itemSpaceId }, select: { id: true } })
          : null;
        if (!spaceExists) {
          return reply.badRequest('Target space no longer exists. Restore the space first.');
        }

        // Check creator exists
        let createdById = before.createdById as string;
        const creatorExists = await fastify.prisma.user.findUnique({ where: { id: createdById }, select: { id: true } });
        if (!creatorExists) createdById = request.user.userId;

        const restoredItem = await fastify.prisma.item.create({
          data: {
            id: before.id as string,
            type: before.type as string,
            title: before.title as string,
            description: before.description as string | null,
            content: before.content as any,
            status: before.status as string | null,
            priority: before.priority as number | null,
            position: before.position as number,
            dueDate: before.dueDate ? new Date(before.dueDate as string) : null,
            startDate: before.startDate ? new Date(before.startDate as string) : null,
            endDate: before.endDate ? new Date(before.endDate as string) : null,
            manualHorizon: (before.manualHorizon as string | null) ?? null,
            horizonSetAt: before.horizonSetAt ? new Date(before.horizonSetAt as string) : null,
            spaceId: itemSpaceId!,
            createdById,
            parentId,
          } as any,
        });
        // Contenus et données sécurisées sauvegardés à la suppression (2026-11-21) ; fichiers sortis de la corbeille
        // du stockage d'abord (2026-11-26)
        const lostFiles = await restoreDeletedItemFiles(fastify.prisma, before);
        await restoreItemContents(fastify.prisma, restoredItem.id, before.contents, lostFiles);
        await restoreItemSecrets(fastify.prisma, restoredItem.id, before.secrets);

        await fastify.prisma.auditLog.create({
          data: {
            action: 'CREATE',
            entity: 'Item',
            entityId: log.entityId,
            spaceId: itemSpaceId,
            userId: request.user.userId,
            changes: { after: before, restoredFromAuditLogId: log.id } as any,
          },
        });

        return {
          success: true, restored: restoredItem, entity: 'Item', lostFiles: lostFiles.size,
          ...(lostFiles.size ? { message: `${lostFiles.size} fichier(s) effacé(s) définitivement (délai de la corbeille passé) ne reviennent pas.` } : {}),
        };
      }

      case 'Contribution': {
        // Check if the parent item still exists
        const parentItem = await fastify.prisma.item.findUnique({
          where: { id: before.itemId as string },
          select: { id: true },
        });
        if (!parentItem) {
          return reply.badRequest('The parent item no longer exists');
        }

        let authorId = before.authorId as string | undefined;
        if (authorId) {
          const authorExists = await fastify.prisma.user.findUnique({ where: { id: authorId }, select: { id: true } });
          if (!authorExists) authorId = request.user.userId;
        } else {
          authorId = request.user.userId;
        }

        const restoredContribution = await fastify.prisma.contribution.create({
          data: {
            content: before.content as string,
            itemId: before.itemId as string,
            authorId,
          },
        });

        await fastify.prisma.auditLog.create({
          data: {
            action: 'CREATE',
            entity: 'Contribution',
            entityId: restoredContribution.id,
            spaceId: log.spaceId,
            userId: request.user.userId,
            changes: { after: { content: restoredContribution.content, itemId: restoredContribution.itemId }, restoredFromAuditLogId: log.id } as any,
          },
        });

        return { success: true, restored: restoredContribution, entity: 'Contribution' };
      }

      case 'ItemRelation': {
        const existing = await fastify.prisma.itemRelation.findUnique({ where: { id: log.entityId } });
        if (existing) {
          return reply.conflict('Relation already exists');
        }

        const [fromItem, toItem] = await Promise.all([
          fastify.prisma.item.findUnique({ where: { id: before.fromItemId as string } }),
          fastify.prisma.item.findUnique({ where: { id: before.toItemId as string } }),
        ]);

        if (!fromItem || !toItem) {
          return reply.badRequest('One or both related items no longer exist');
        }

        const restoredRelation = await fastify.prisma.itemRelation.create({
          data: {
            id: before.id as string,
            fromItemId: before.fromItemId as string,
            toItemId: before.toItemId as string,
            type: before.type as string,
          } as any,
        });

        await fastify.prisma.auditLog.create({
          data: {
            action: 'ADD_RELATION',
            entity: 'ItemRelation',
            entityId: log.entityId,
            spaceId: log.spaceId,
            userId: request.user.userId,
            changes: { after: before, restoredFromAuditLogId: log.id } as any,
          },
        });

        return { success: true, restored: restoredRelation, entity: 'ItemRelation' };
      }

      case 'Space': {
        const existing = await fastify.prisma.space.findUnique({ where: { id: log.entityId } });
        if (existing) {
          return reply.conflict('Space already exists');
        }

        // Check parent space exists
        let parentId = before.parentId as string | null;
        if (parentId) {
          const parentExists = await fastify.prisma.space.findUnique({ where: { id: parentId }, select: { id: true } });
          if (!parentExists) parentId = null;
        }

        // Check community exists
        let communityId = before.communityId as string | null;
        if (communityId) {
          const communityExists = await fastify.prisma.community.findUnique({ where: { id: communityId }, select: { id: true } });
          if (!communityExists) communityId = null;
        }

        const restoredSpace = await fastify.prisma.space.create({
          data: spaceRestoreData(before, { communityId, parentId }) as any,
        });

        // Create OWNER membership for the restoring admin
        await fastify.prisma.spaceMembership.create({
          data: {
            userId: request.user.userId,
            spaceId: restoredSpace.id,
            role: 'OWNER',
          },
        });

        await fastify.prisma.auditLog.create({
          data: {
            action: 'CREATE',
            entity: 'Space',
            entityId: log.entityId,
            spaceId: log.entityId,
            userId: request.user.userId,
            changes: { after: before, restoredFromAuditLogId: log.id } as any,
          },
        });

        return { success: true, restored: restoredSpace, entity: 'Space' };
      }

      case 'Community': {
        const existing = await fastify.prisma.community.findUnique({ where: { id: log.entityId } });
        if (existing) {
          return reply.conflict('Community already exists');
        }

        const restoredCommunity = await fastify.prisma.community.create({
          data: communityRestoreData(before) as any,
        });

        // Create OWNER membership for the restoring admin
        await fastify.prisma.communityMembership.create({
          data: {
            userId: request.user.userId,
            communityId: restoredCommunity.id,
            role: 'OWNER',
          },
        });

        await fastify.prisma.auditLog.create({
          data: {
            action: 'CREATE',
            entity: 'Community',
            entityId: log.entityId,
            spaceId: null,
            userId: request.user.userId,
            changes: { after: before, restoredFromAuditLogId: log.id } as any,
          },
        });

        return { success: true, restored: restoredCommunity, entity: 'Community' };
      }

      default:
        return reply.badRequest(`Restore not supported for entity type: ${log.entity}`);
    }
  });

  // POST /admin/audit-logs/batch/:batchId/restore - Restore all logs of a batch
  fastify.post<{
    Params: { batchId: string };
  }>('/batch/:batchId/restore', async (request, reply) => {
    const { batchId } = request.params;

    const batchLogs = await fastify.prisma.auditLog.findMany({
      where: { batchId, action: 'DELETE' },
      orderBy: { createdAt: 'asc' }, // Restore in order: parent entities first
    });

    if (batchLogs.length === 0) {
      return reply.notFound('No DELETE logs found for this batch');
    }

    // Communautés, espaces, éléments, relations ; parents du lot avant leurs enfants (hiérarchie conservée)
    const sortedLogs = orderBatchForRestore(batchLogs);

    const results: Array<{ logId: string; entity: string; entityId: string; status: 'restored' | 'skipped' | 'error'; message?: string }> = [];
    const pendingLinks: Array<{ resultIndex: number; itemId: string; links: unknown }> = [];

    for (const log of sortedLogs) {
      const changes = log.changes as { before?: Record<string, unknown> } | null;
      if (!changes?.before) {
        results.push({ logId: log.id, entity: log.entity, entityId: log.entityId, status: 'skipped', message: 'No before-state' });
        continue;
      }

      const before = changes.before;

      try {
        switch (log.entity) {
          case 'Community': {
            const existing = await fastify.prisma.community.findUnique({ where: { id: log.entityId } });
            if (existing) {
              results.push({ logId: log.id, entity: 'Community', entityId: log.entityId, status: 'skipped', message: 'Already exists' });
              break;
            }
            await fastify.prisma.community.create({
              data: communityRestoreData(before) as any,
            });
            await fastify.prisma.communityMembership.create({
              data: { userId: request.user.userId, communityId: log.entityId, role: 'OWNER' },
            });
            results.push({ logId: log.id, entity: 'Community', entityId: log.entityId, status: 'restored' });
            break;
          }

          case 'Space': {
            const existing = await fastify.prisma.space.findUnique({ where: { id: log.entityId } });
            if (existing) {
              results.push({ logId: log.id, entity: 'Space', entityId: log.entityId, status: 'skipped', message: 'Already exists' });
              break;
            }

            let parentId = before.parentId as string | null;
            if (parentId) {
              const parentExists = await fastify.prisma.space.findUnique({ where: { id: parentId }, select: { id: true } });
              if (!parentExists) parentId = null;
            }

            let communityId = before.communityId as string | null;
            if (communityId) {
              const communityExists = await fastify.prisma.community.findUnique({ where: { id: communityId }, select: { id: true } });
              if (!communityExists) communityId = null;
            }

            await fastify.prisma.space.create({
              data: spaceRestoreData(before, { communityId, parentId }) as any,
            });
            await fastify.prisma.spaceMembership.create({
              data: { userId: request.user.userId, spaceId: log.entityId, role: 'OWNER' },
            });
            // Membres et tags propres sauvegardés à la suppression (bug cmxax2ua500ngdrrwpyde9o2u) ; tags avant les éléments
            const extras = await restoreSpaceExtras(fastify.prisma, log.entityId, before);
            results.push({
              logId: log.id, entity: 'Space', entityId: log.entityId, status: 'restored',
              ...(extras.skipped ? { message: `${extras.skipped} membre(s) disparu(s) non recréé(s)` } : {}),
            });
            break;
          }

          case 'Item': {
            const existing = await fastify.prisma.item.findUnique({ where: { id: log.entityId } });
            if (existing) {
              results.push({ logId: log.id, entity: 'Item', entityId: log.entityId, status: 'skipped', message: 'Already exists' });
              break;
            }

            // Check space exists (log.spaceId perdu si l'espace a été supprimé → before.spaceId)
            const itemSpaceId = restoredItemSpaceId(log.spaceId, before);
            const spaceExists = itemSpaceId
              ? await fastify.prisma.space.findUnique({ where: { id: itemSpaceId }, select: { id: true } })
              : null;
            if (!spaceExists) {
              results.push({ logId: log.id, entity: 'Item', entityId: log.entityId, status: 'skipped', message: 'Space does not exist' });
              break;
            }

            let parentId = before.parentId as string | null;
            if (parentId) {
              const parentExists = await fastify.prisma.item.findUnique({ where: { id: parentId }, select: { id: true } });
              if (!parentExists) parentId = null;
            }

            let createdById = before.createdById as string;
            const creatorExists = await fastify.prisma.user.findUnique({ where: { id: createdById }, select: { id: true } });
            if (!creatorExists) createdById = request.user.userId;

            await fastify.prisma.item.create({
              data: {
                id: before.id as string,
                type: before.type as string,
                title: before.title as string,
                description: before.description as string | null,
                content: before.content as any,
                status: before.status as string | null,
                priority: before.priority as number | null,
                position: before.position as number,
                dueDate: before.dueDate ? new Date(before.dueDate as string) : null,
                startDate: before.startDate ? new Date(before.startDate as string) : null,
                endDate: before.endDate ? new Date(before.endDate as string) : null,
                manualHorizon: (before.manualHorizon as string | null) ?? null,
                horizonSetAt: before.horizonSetAt ? new Date(before.horizonSetAt as string) : null,
                spaceId: itemSpaceId,
                createdById,
                parentId,
              } as any,
            });
            const lostFiles = await restoreDeletedItemFiles(fastify.prisma, before);
            await restoreItemContents(fastify.prisma, before.id as string, before.contents, lostFiles);
            await restoreItemSecrets(fastify.prisma, before.id as string, before.secrets);
            if (before.links) pendingLinks.push({ resultIndex: results.length, itemId: before.id as string, links: before.links });
            results.push({
              logId: log.id, entity: 'Item', entityId: log.entityId, status: 'restored',
              ...(lostFiles.size ? { message: `${lostFiles.size} fichier(s) effacé(s) définitivement` } : {}),
            });
            break;
          }

          case 'ItemRelation': {
            const existing = await fastify.prisma.itemRelation.findUnique({ where: { id: log.entityId } });
            if (existing) {
              results.push({ logId: log.id, entity: 'ItemRelation', entityId: log.entityId, status: 'skipped', message: 'Already exists' });
              break;
            }

            const [fromItem, toItem] = await Promise.all([
              fastify.prisma.item.findUnique({ where: { id: before.fromItemId as string } }),
              fastify.prisma.item.findUnique({ where: { id: before.toItemId as string } }),
            ]);

            if (!fromItem || !toItem) {
              results.push({ logId: log.id, entity: 'ItemRelation', entityId: log.entityId, status: 'skipped', message: 'Related items do not exist' });
              break;
            }

            await fastify.prisma.itemRelation.create({
              data: {
                id: before.id as string,
                fromItemId: before.fromItemId as string,
                toItemId: before.toItemId as string,
                type: before.type as string,
                label: (before.label as string | null | undefined) ?? null,
              } as any,
            });
            results.push({ logId: log.id, entity: 'ItemRelation', entityId: log.entityId, status: 'restored' });
            break;
          }

          default:
            results.push({ logId: log.id, entity: log.entity, entityId: log.entityId, status: 'skipped', message: 'Unknown entity type' });
        }
      } catch (err: any) {
        results.push({ logId: log.id, entity: log.entity, entityId: log.entityId, status: 'error', message: err.message });
      }
    }

    // Liens des éléments (tags, contributions, Question, blocs, canevas…) APRÈS la recréation de tout le lot : un bloc
    // ou une place peut renvoyer à un autre élément du lot (bug cmxax2ua500ngdrrwpyde9o2u)
    for (const p of pendingLinks) {
      const r = results[p.resultIndex];
      try {
        const { skipped } = await restoreItemLinks(fastify.prisma, p.itemId, p.links);
        if (skipped) r.message = [r.message, `${skipped} lien(s) vers un élément, tag ou utilisateur disparu non recréé(s)`].filter(Boolean).join(' ; ');
      } catch (err: any) {
        r.message = [r.message, `liens non restaurés : ${err.message}`].filter(Boolean).join(' ; ');
      }
    }

    // Create a single audit log for the batch restore
    await fastify.prisma.auditLog.create({
      data: {
        action: 'CREATE',
        entity: 'Item',
        entityId: batchId,
        spaceId: null,
        userId: request.user.userId,
        changes: {
          batchRestore: true,
          batchId,
          results: results.filter(r => r.status === 'restored').length,
        } as any,
      },
    });

    const restored = results.filter(r => r.status === 'restored').length;
    const skipped = results.filter(r => r.status === 'skipped').length;
    const errors = results.filter(r => r.status === 'error').length;

    return {
      success: true,
      batchId,
      summary: { restored, skipped, errors, total: results.length },
      details: results,
    };
  });

  // DELETE /admin/audit-logs/purge-overflow - Purge logs beyond the threshold (keep the N most recent)
  fastify.delete<{
    Querystring: { keep?: string };
  }>('/purge-overflow', async (request, reply) => {
    const keep = parseInt((request.query as Record<string, string>).keep || '10000', 10);
    if (isNaN(keep) || keep < 1) {
      return reply.badRequest('keep must be a positive integer');
    }

    const totalCount = await fastify.prisma.auditLog.count();
    if (totalCount <= keep) {
      return { success: true, purged: 0, totalCount, message: `Moins de ${keep} logs, aucune purge nécessaire.` };
    }

    // Find the ID of the Nth most recent log (cutoff)
    const cutoffLog = await fastify.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      skip: keep - 1,
      take: 1,
      select: { createdAt: true },
    });

    if (!cutoffLog.length) {
      return { success: true, purged: 0, totalCount };
    }

    const cutoffDate = cutoffLog[0].createdAt;
    const result = await fastify.prisma.auditLog.deleteMany({
      where: { createdAt: { lt: cutoffDate } },
    });

    return {
      success: true,
      purged: result.count,
      kept: keep,
      cutoffDate: cutoffDate.toISOString(),
    };
  });

  // DELETE /admin/audit-logs/purge - Purge old audit logs
  fastify.delete<{
    Querystring: { olderThanDays?: string };
  }>('/purge', async (request, reply) => {
    const days = parseInt((request.query as Record<string, string>).olderThanDays || '90', 10);
    if (isNaN(days) || days < 1) {
      return reply.badRequest('olderThanDays must be a positive integer');
    }

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);

    const result = await fastify.prisma.auditLog.deleteMany({
      where: { createdAt: { lt: cutoffDate } },
    });

    return {
      success: true,
      purged: result.count,
      olderThan: cutoffDate.toISOString(),
    };
  });
};
