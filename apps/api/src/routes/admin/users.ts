/*
 * Administration des utilisateurs : liste, détail, création, rôle global, activation/désactivation,
 * suppression avec réassignation des contenus — suppression physique réservée aux comptes sans trace
 * (countUserTraces), sinon désactivation. Inclut /:id/access-tree (arbre communautés/espaces
 * avec l'accès effectif de l'utilisateur — direct, hérité de la visibilité, ou aucun ; communauté
 * publique = visibility !== 'PRIVATE' uniquement, isPublic déprécié jamais lu).
 * /:id/mcp-access : accorde ou retire l'accès MCP distant (efface la demande en attente, trace AuditLog).
 * Adhésions : POST/DELETE /:id/communities et /:id/spaces ; PATCH …/:communityId et …/:spaceId (2026-10-29) change le
 * rôle Membre ↔ Propriétaire sans rétrograder les autres, et refuse de rétrograder le dernier propriétaire (409).
 * PATCH /:id/trust (2026-12-19) : marque « de confiance », note admin, parrain (règle user-trust-sponsor) — informatif, tracé
 * dans AuditLog. GET / ?toIdentify=1 : comptes actifs non admin, sans confiance ni parrain.
 */
import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { recordSponsor } from '../../utils/sponsor.js';
import bcrypt from 'bcrypt';
import type { PrismaClient } from '@spok/database';
import { ADMIN_NOTE_MAX } from '@spok/shared';
import type { CreateUserInput, UpdateUserInput, AdminUser, AccessTreeNode, AccessRole, AccessSource } from '@spok/shared';

/**
 * Traces laissées par un utilisateur qui interdisent sa suppression physique (libellé → nombre).
 * Tenir à jour à chaque nouvelle relation vers User sans onDelete (Restrict) ou dont la cascade
 * effacerait du contenu partagé.
 */
export async function countUserTraces(
  prisma: PrismaClient,
  userId: string,
): Promise<Record<string, number>> {
  const [created, assigned, updated, contributions, audit, emailsSent, emailsReceived, sessions, entries, agenda, templates] =
    await Promise.all([
      prisma.item.count({ where: { createdById: userId } }),
      prisma.item.count({ where: { assignedToId: userId } }),
      prisma.item.count({ where: { updatedById: userId } }),
      prisma.contribution.count({ where: { authorId: userId } }),
      prisma.auditLog.count({ where: { userId } }),
      prisma.communityEmail.count({ where: { sentById: userId } }),
      prisma.communityEmailRecipient.count({ where: { userId } }),
      prisma.liveSession.count({ where: { hostId: userId } }),
      prisma.liveSessionEntry.count({ where: { userId } }),
      prisma.liveSessionAgendaItem.count({ where: { presenterId: userId } }),
      prisma.itemTemplate.count({ where: { createdById: userId } }),
    ]);
  return {
    'item(s) créé(s)': created ?? 0,
    'item(s) assigné(s)': assigned ?? 0,
    'item(s) modifié(s)': updated ?? 0,
    'contribution(s)': contributions ?? 0,
    "entrée(s) d'audit": audit ?? 0,
    'e-mail(s) de communauté envoyé(s)': emailsSent ?? 0,
    'e-mail(s) de communauté reçu(s)': emailsReceived ?? 0,
    'séance(s) animée(s)': sessions ?? 0,
    'entrée(s) de journal de séance': entries ?? 0,
    'présentation(s) au programme de séance': agenda ?? 0,
    "modèle(s) d'items": templates ?? 0,
  };
}

const trustSchema = z.object({
  trusted: z.boolean().optional(),
  note: z.string().trim().max(ADMIN_NOTE_MAX).nullable().optional(),
  sponsorId: z.string().min(1).nullable().optional(),
}).strict();

/** Champs de confiance d'un compte : réservés aux réponses /admin (adminNote ne sort jamais ailleurs). */
const trustSelect = {
  trustedAt: true,
  adminNote: true,
  sponsoredBy: { select: { id: true, name: true } },
} as const;

interface ListUsersQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  anomaly?: string;
  toIdentify?: string;
}

interface UserParams {
  id: string;
}

export const adminUsersRoutes: FastifyPluginAsync = async (fastify) => {
  // All routes require admin authentication
  fastify.addHook('preHandler', fastify.authenticateAdmin);

  // GET /admin/users - List all users with pagination and search
  fastify.get<{ Querystring: ListUsersQuery }>('/', async (request) => {
    const { search, anomaly } = request.query;
    const page = Number(request.query.page) || 1;
    const pageSize = Number(request.query.pageSize) || 20;
    const skip = (page - 1) * pageSize;

    const where: Record<string, unknown> = {};

    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' as const } },
        { name: { contains: search, mode: 'insensitive' as const } },
      ];
    }

    if (anomaly === 'no-personal-space') {
      where.memberships = { none: { space: { type: 'PERSONAL' } } };
    }

    if (request.query.toIdentify === '1') {
      Object.assign(where, { trustedAt: null, sponsoredById: null, globalRole: 'USER', disabledAt: null });
    }

    const [users, total] = await Promise.all([
      fastify.prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          emailVerified: true,
          name: true,
          avatarUrl: true,
          globalRole: true,
          disabledAt: true,
          lastLoginAt: true,
          mcpAccessGrantedAt: true,
          mcpAccessRequestedAt: true,
          ...trustSelect,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: { memberships: true, communityMemberships: true, createdItems: true, contributions: true },
          },
        },
        skip,
        take: pageSize,
        orderBy: { lastLoginAt: { sort: 'desc', nulls: 'last' } },
      }),
      fastify.prisma.user.count({ where }),
    ]);

    return {
      data: users,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  });

  // GET /admin/users/:id - Get a single user
  fastify.get<{ Params: UserParams }>('/:id', async (request, reply) => {
    const { id } = request.params;

    const user = await fastify.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        name: true,
        globalRole: true,
        createdAt: true,
        updatedAt: true,
        notificationPreferences: true,
        ...trustSelect,
        _count: {
          select: { memberships: true, communityMemberships: true },
        },
        memberships: {
          select: {
            id: true,
            role: true,
            joinedAt: true,
            space: {
              select: {
                id: true,
                name: true,
                type: true,
              },
            },
          },
        },
        communityMemberships: {
          select: {
            id: true,
            role: true,
            joinedAt: true,
            community: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      return reply.notFound('User not found');
    }

    return user;
  });

  // POST /admin/users - Create a new user
  fastify.post<{ Body: CreateUserInput }>('/', async (request, reply) => {
    const { email, password, name, globalRole = 'USER' } = request.body;

    // Check if email already exists
    const existingUser = await fastify.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return reply.conflict('Email already in use');
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 10);

    // Create user with personal space
    const user = await fastify.prisma.user.create({
      data: {
        email,
        passwordHash,
        name,
        globalRole,
        sponsoredById: request.user.userId,
        memberships: {
          create: {
            role: 'OWNER',
            space: {
              create: {
                name: `Espace de ${name}`,
                type: 'PERSONAL',
              },
            },
          },
        },
      },
      select: {
        id: true,
        email: true,
        name: true,
        globalRole: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { memberships: true },
        },
      },
    });

    return reply.code(201).send(user);
  });

  // PATCH /admin/users/:id - Update a user
  fastify.patch<{ Params: UserParams; Body: UpdateUserInput }>('/:id', async (request, reply) => {
    const { id } = request.params;
    const { email, password, name, globalRole } = request.body;

    // Check if user exists
    const existingUser = await fastify.prisma.user.findUnique({
      where: { id },
    });

    if (!existingUser) {
      return reply.notFound('User not found');
    }

    // If changing to non-admin, check if this is the last admin
    if (globalRole && globalRole !== 'ADMIN' && existingUser.globalRole === 'ADMIN') {
      const adminCount = await fastify.prisma.user.count({
        where: { globalRole: 'ADMIN' },
      });

      if (adminCount <= 1) {
        return reply.badRequest('Cannot remove admin role from the last admin');
      }
    }

    // Check email uniqueness if changing
    if (email && email !== existingUser.email) {
      const emailExists = await fastify.prisma.user.findUnique({
        where: { email },
      });

      if (emailExists) {
        return reply.conflict('Email already in use');
      }
    }

    // Prepare update data
    const updateData: {
      email?: string;
      passwordHash?: string;
      name?: string;
      globalRole?: 'USER' | 'ADMIN';
    } = {};

    if (email) updateData.email = email;
    if (name) updateData.name = name;
    if (globalRole) updateData.globalRole = globalRole;
    if (password) {
      updateData.passwordHash = await bcrypt.hash(password, 10);
    }

    const user = await fastify.prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        email: true,
        name: true,
        globalRole: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { memberships: true },
        },
      },
    });

    return user;
  });

  // DELETE /admin/users/:id - Delete a user
  fastify.delete<{ Params: UserParams }>('/:id', async (request, reply) => {
    const { id } = request.params;
    const currentUserId = request.user.userId;

    // Prevent self-deletion
    if (id === currentUserId) {
      return reply.badRequest('Cannot delete your own account');
    }

    // Check if user exists
    const user = await fastify.prisma.user.findUnique({
      where: { id },
    });

    if (!user) {
      return reply.notFound('User not found');
    }

    // Check if this is the last admin
    if (user.globalRole === 'ADMIN') {
      const adminCount = await fastify.prisma.user.count({
        where: { globalRole: 'ADMIN' },
      });

      if (adminCount <= 1) {
        return reply.badRequest('Cannot delete the last admin');
      }
    }

    // Suppression réservée aux comptes sans aucune trace : sinon la base refuse (FK sans cascade :
    // items, audit, e-mails de communauté) ou la cascade efface du contenu partagé (séances animées,
    // modèles d'items globaux, journal de séance). Dans ces cas : désactivation.
    const traces = await countUserTraces(fastify.prisma, id);
    const blocking = Object.entries(traces).filter(([, count]) => count > 0);
    if (blocking.length > 0) {
      const detail = blocking.map(([label, count]) => `${count} ${label}`).join(', ');
      return reply.badRequest(
        `Ce compte a laissé des traces (${detail}). Utilisez la désactivation au lieu de la suppression.`
      );
    }

    // Delete user (cascade will handle memberships, etc.) ; refresh_tokens n'a pas de FK → purge explicite
    await fastify.prisma.refreshToken.deleteMany({ where: { userId: id } });
    await fastify.prisma.user.delete({
      where: { id },
    });

    return { success: true };
  });

  // POST /admin/users/:id/disable - Disable a user account
  fastify.post<{ Params: UserParams }>('/:id/disable', async (request, reply) => {
    const { id } = request.params;

    if (id === request.user.userId) {
      return reply.badRequest('Cannot disable your own account');
    }

    const user = await fastify.prisma.user.findUnique({ where: { id } });
    if (!user) return reply.notFound('User not found');
    if (user.disabledAt) return reply.badRequest('Account is already disabled');

    // Prevent disabling the last admin
    if (user.globalRole === 'ADMIN') {
      const activeAdminCount = await fastify.prisma.user.count({
        where: { globalRole: 'ADMIN', disabledAt: null },
      });
      if (activeAdminCount <= 1) {
        return reply.badRequest('Cannot disable the last active admin');
      }
    }

    await fastify.prisma.user.update({
      where: { id },
      data: { disabledAt: new Date() },
    });

    return { success: true };
  });

  // POST /admin/users/:id/enable - Re-enable a user account
  fastify.post<{ Params: UserParams }>('/:id/enable', async (request, reply) => {
    const { id } = request.params;

    const user = await fastify.prisma.user.findUnique({ where: { id } });
    if (!user) return reply.notFound('User not found');
    if (!user.disabledAt) return reply.badRequest('Account is not disabled');

    await fastify.prisma.user.update({
      where: { id },
      data: { disabledAt: null },
    });

    return { success: true };
  });

  // POST /admin/users/:id/mcp-access - Accorder (granted: true) ou retirer l'accès MCP distant.
  // Le retrait coupe immédiatement les jetons existants (vérifié à chaque requête) sans les révoquer.
  fastify.post<{ Params: UserParams; Body: { granted?: unknown } }>('/:id/mcp-access', async (request, reply) => {
    const { id } = request.params;
    if (typeof request.body?.granted !== 'boolean') return reply.badRequest('granted (booléen) requis');
    const granted = request.body.granted;

    const user = await fastify.prisma.user.findUnique({
      where: { id },
      select: { id: true, mcpAccessGrantedAt: true, mcpAccessRequestedAt: true },
    });
    if (!user) return reply.notFound('User not found');

    const after = { mcpAccessGrantedAt: granted ? (user.mcpAccessGrantedAt ?? new Date()) : null, mcpAccessRequestedAt: null };
    await fastify.prisma.user.update({ where: { id }, data: after });
    await fastify.prisma.auditLog.create({
      data: {
        action: 'UPDATE',
        entity: 'User',
        entityId: id,
        userId: request.user.userId,
        changes: {
          before: { mcpAccessGrantedAt: user.mcpAccessGrantedAt, mcpAccessRequestedAt: user.mcpAccessRequestedAt },
          after,
        } as any,
      },
    });

    return { mcpAccessGrantedAt: after.mcpAccessGrantedAt, mcpAccessRequestedAt: null };
  });

  // PATCH /admin/users/:id/trust - Confiance, note admin et parrain. Seuls les champs présents changent.
  fastify.patch<{ Params: UserParams }>('/:id/trust', async (request, reply) => {
    const { id } = request.params;
    const body = trustSchema.parse(request.body);

    const user = await fastify.prisma.user.findUnique({
      where: { id },
      select: { id: true, trustedAt: true, adminNote: true, sponsoredById: true },
    });
    if (!user) return reply.notFound('Utilisateur introuvable');

    if (body.sponsorId) {
      if (body.sponsorId === id) return reply.badRequest('Un compte ne peut pas être son propre parrain');
      const sponsor = await fastify.prisma.user.findUnique({ where: { id: body.sponsorId }, select: { id: true } });
      if (!sponsor) return reply.notFound('Parrain introuvable');
    }

    const after = {
      trustedAt: body.trusted === undefined ? user.trustedAt : body.trusted ? (user.trustedAt ?? new Date()) : null,
      adminNote: body.note === undefined ? user.adminNote : body.note || null,
      sponsoredById: body.sponsorId === undefined ? user.sponsoredById : body.sponsorId,
    };
    const updated = await fastify.prisma.user.update({ where: { id }, data: after, select: trustSelect });
    await fastify.prisma.auditLog.create({
      data: {
        action: 'UPDATE',
        entity: 'User',
        entityId: id,
        userId: request.user.userId,
        changes: {
          before: { trustedAt: user.trustedAt, adminNote: user.adminNote, sponsoredById: user.sponsoredById },
          after,
        } as any,
      },
    });

    return updated;
  });

  // PATCH /admin/users/:id/notification-preferences - Update user notification preferences
  fastify.patch<{ Params: UserParams; Body: Record<string, string> }>(
    '/:id/notification-preferences',
    async (request, reply) => {
      const { id } = request.params;

      const user = await fastify.prisma.user.findUnique({ where: { id }, select: { notificationPreferences: true } });
      if (!user) {
        return reply.notFound('User not found');
      }

      const current = (user.notificationPreferences as any) || {};
      const merged = { ...current, ...request.body };

      await fastify.prisma.user.update({
        where: { id },
        data: { notificationPreferences: merged },
      });

      const defaults = { INVITATION: 'all', ASSIGNMENT: 'all', CONTRIBUTION: 'in_app', MENTION: 'all' };
      return { ...defaults, ...merged };
    }
  );

  // POST /admin/users/:id/communities - Add user to a community
  fastify.post<{ Params: UserParams; Body: { communityId: string; role: 'OWNER' | 'MEMBER' } }>(
    '/:id/communities',
    async (request, reply) => {
      const { id } = request.params;
      const { communityId, role } = request.body;

      const user = await fastify.prisma.user.findUnique({ where: { id } });
      if (!user) {
        return reply.notFound('User not found');
      }

      const community = await fastify.prisma.community.findUnique({ where: { id: communityId } });
      if (!community) {
        return reply.notFound('Community not found');
      }

      const existingMembership = await fastify.prisma.communityMembership.findUnique({
        where: { userId_communityId: { userId: id, communityId } },
      });

      if (existingMembership) {
        return reply.conflict('User is already a member of this community');
      }

      // If adding as OWNER, demote current owner to MEMBER
      if (role === 'OWNER') {
        await fastify.prisma.communityMembership.updateMany({
          where: { communityId, role: 'OWNER' },
          data: { role: 'MEMBER' },
        });
      }

      const membership = await fastify.prisma.communityMembership.create({
        data: { userId: id, communityId, role },
        include: {
          community: { select: { id: true, name: true } },
        },
      });

      await recordSponsor(fastify.prisma, id, request.user.userId);

      return reply.code(201).send({
        id: membership.id,
        role: membership.role,
        joinedAt: membership.joinedAt,
        community: membership.community,
      });
    }
  );

  // PATCH /admin/users/:id/communities/:communityId - Changer le rôle d'un membre (fiche utilisateur, colonnes
  // Membre ↔ Propriétaire). Ne rétrograde personne d'autre (plusieurs propriétaires possibles) ; refuse de
  // rétrograder le DERNIER propriétaire (la communauté resterait sans propriétaire).
  fastify.patch<{ Params: { id: string; communityId: string }; Body: { role: 'OWNER' | 'MEMBER' } }>(
    '/:id/communities/:communityId',
    async (request, reply) => {
      const { id, communityId } = request.params;
      const { role } = request.body;
      if (role !== 'OWNER' && role !== 'MEMBER') return reply.badRequest('Rôle invalide');
      const membership = await fastify.prisma.communityMembership.findUnique({
        where: { userId_communityId: { userId: id, communityId } },
      });
      if (!membership) return reply.notFound('User is not a member of this community');
      if (membership.role === 'OWNER' && role === 'MEMBER') {
        const owners = await fastify.prisma.communityMembership.count({ where: { communityId, role: 'OWNER' } });
        if (owners <= 1) return reply.conflict('Dernier propriétaire de la communauté : désignez-en un autre avant de le rétrograder');
      }
      const updated = await fastify.prisma.communityMembership.update({ where: { id: membership.id }, data: { role } });
      return { id: updated.id, role: updated.role };
    }
  );

  // DELETE /admin/users/:id/communities/:communityId - Remove user from a community
  fastify.delete<{ Params: { id: string; communityId: string } }>(
    '/:id/communities/:communityId',
    async (request, reply) => {
      const { id, communityId } = request.params;

      const membership = await fastify.prisma.communityMembership.findUnique({
        where: { userId_communityId: { userId: id, communityId } },
      });

      if (!membership) {
        return reply.notFound('User is not a member of this community');
      }

      await fastify.prisma.communityMembership.delete({
        where: { id: membership.id },
      });

      return { success: true };
    }
  );

  // POST /admin/users/:id/spaces - Add user to a space
  fastify.post<{ Params: UserParams; Body: { spaceId: string; role: 'OWNER' | 'MEMBER' } }>(
    // '/' de tête indispensable : sans lui la route répondait à /admin/usersXX/spaces, jamais appelée (corrigé 2026-10-29)
    '/:id/spaces',
    async (request, reply) => {
      const { id } = request.params;
      const { spaceId, role } = request.body;

      const user = await fastify.prisma.user.findUnique({ where: { id } });
      if (!user) {
        return reply.notFound('User not found');
      }

      const space = await fastify.prisma.space.findUnique({ where: { id: spaceId } });
      if (!space) {
        return reply.notFound('Space not found');
      }

      if (space.type === 'PERSONAL') {
        return reply.badRequest('Cannot add members to a personal space');
      }

      const existingMembership = await fastify.prisma.spaceMembership.findUnique({
        where: { userId_spaceId: { userId: id, spaceId } },
      });

      if (existingMembership) {
        return reply.conflict('User is already a member of this space');
      }

      // If adding as OWNER, demote current owner to MEMBER
      if (role === 'OWNER') {
        await fastify.prisma.spaceMembership.updateMany({
          where: { spaceId, role: 'OWNER' },
          data: { role: 'MEMBER' },
        });
      }

      const membership = await fastify.prisma.spaceMembership.create({
        data: {
          userId: id,
          spaceId,
          role,
        },
        include: {
          space: {
            select: { id: true, name: true, type: true },
          },
        },
      });

      await recordSponsor(fastify.prisma, id, request.user.userId);

      return reply.status(201).send({
        id: membership.id,
        role: membership.role,
        joinedAt: membership.joinedAt,
        space: membership.space,
      });
    }
  );

  // PATCH /admin/users/:id/spaces/:spaceId - Changer le rôle d'un membre d'espace (mêmes règles que la communauté)
  fastify.patch<{ Params: { id: string; spaceId: string }; Body: { role: 'OWNER' | 'MEMBER' } }>(
    '/:id/spaces/:spaceId',
    async (request, reply) => {
      const { id, spaceId } = request.params;
      const { role } = request.body;
      if (role !== 'OWNER' && role !== 'MEMBER') return reply.badRequest('Rôle invalide');
      const membership = await fastify.prisma.spaceMembership.findUnique({
        where: { userId_spaceId: { userId: id, spaceId } },
        include: { space: true },
      });
      if (!membership) return reply.notFound('User is not a member of this space');
      if (membership.space.type === 'PERSONAL') return reply.badRequest('Cannot change roles in a personal space');
      if (membership.role === 'OWNER' && role === 'MEMBER') {
        const owners = await fastify.prisma.spaceMembership.count({ where: { spaceId, role: 'OWNER' } });
        if (owners <= 1) return reply.conflict('Dernier propriétaire de l\'espace : désignez-en un autre avant de le rétrograder');
      }
      const updated = await fastify.prisma.spaceMembership.update({ where: { id: membership.id }, data: { role } });
      return { id: updated.id, role: updated.role };
    }
  );

  // DELETE /admin/users/:id/spaces/:spaceId - Remove user from a space
  fastify.delete<{ Params: { id: string; spaceId: string } }>(
    '/:id/spaces/:spaceId',
    async (request, reply) => {
      const { id, spaceId } = request.params;

      const membership = await fastify.prisma.spaceMembership.findUnique({
        where: { userId_spaceId: { userId: id, spaceId } },
        include: { space: true },
      });

      if (!membership) {
        return reply.notFound('User is not a member of this space');
      }

      // Cannot remove from personal space
      if (membership.space.type === 'PERSONAL') {
        return reply.badRequest('Cannot remove user from their personal space');
      }

      await fastify.prisma.spaceMembership.delete({
        where: { id: membership.id },
      });

      return { success: true };
    }
  );

  // GET /admin/users/:id/access-tree - Arbre communautés → espaces (GROUP) avec l'accès effectif
  // de cet utilisateur sur chaque nœud (direct, hérité de la visibilité, ou aucun). Même sémantique
  // que checkSpaceAccess/getEffectiveVisibility (items.ts) mais chargée en masse (pas de N+1) puisque
  // calculée sur tout l'arbre en une fois.
  fastify.get<{ Params: UserParams }>('/:id/access-tree', async (request, reply) => {
    const { id } = request.params;

    const user = await fastify.prisma.user.findUnique({ where: { id }, select: { globalRole: true } });
    if (!user) return reply.notFound('User not found');
    const isAdmin = user.globalRole === 'ADMIN';

    const [communities, spaces, communityMemberships, spaceMemberships] = await Promise.all([
      fastify.prisma.community.findMany({
        select: { id: true, name: true, visibility: true },
      }),
      fastify.prisma.space.findMany({
        where: { type: 'GROUP' },
        select: { id: true, name: true, communityId: true, parentId: true, visibility: true },
      }),
      fastify.prisma.communityMembership.findMany({ where: { userId: id }, select: { communityId: true, role: true } }),
      fastify.prisma.spaceMembership.findMany({ where: { userId: id }, select: { spaceId: true, role: true } }),
    ]);

    const communityMembershipMap = new Map(communityMemberships.map((m) => [m.communityId, m.role]));
    const spaceMembershipMap = new Map(spaceMemberships.map((m) => [m.spaceId, m.role]));
    const spaceById = new Map(spaces.map((s) => [s.id, s]));
    const communityById = new Map(communities.map((c) => [c.id, c]));

    // Visibilité effective : espace → espace parent → communauté (même ordre que getEffectiveVisibility)
    function getEffectiveVisibility(spaceId: string): string {
      const space = spaceById.get(spaceId);
      if (!space) return 'PRIVATE';
      if (space.visibility) return space.visibility;
      if (space.parentId) return getEffectiveVisibility(space.parentId);
      const community = space.communityId ? communityById.get(space.communityId) : undefined;
      return community?.visibility || 'PRIVATE';
    }

    function computeSpaceAccess(spaceId: string): { role: AccessRole; source: AccessSource } {
      if (isAdmin) return { role: 'ADMIN', source: 'admin' };
      const directRole = spaceMembershipMap.get(spaceId);
      if (directRole) return { role: directRole as AccessRole, source: 'direct' };

      const space = spaceById.get(spaceId)!;
      const visibility = getEffectiveVisibility(spaceId);
      if (visibility === 'PRIVATE') return { role: null, source: null };
      const implicitRole: AccessRole = visibility === 'OPEN' ? 'MEMBER' : 'VIEWER';

      if (space.communityId && communityMembershipMap.has(space.communityId)) {
        return { role: implicitRole, source: 'community' };
      }
      const community = space.communityId ? communityById.get(space.communityId) : undefined;
      const communityIsPublic = !!community && community.visibility !== 'PRIVATE';
      if (communityIsPublic) return { role: implicitRole, source: 'public' };
      return { role: null, source: null };
    }

    function computeCommunityAccess(communityId: string): { role: AccessRole; source: AccessSource } {
      if (isAdmin) return { role: 'ADMIN', source: 'admin' };
      const directRole = communityMembershipMap.get(communityId);
      if (directRole) return { role: directRole as AccessRole, source: 'direct' };

      const community = communityById.get(communityId)!;
      if (community.visibility === 'PRIVATE') return { role: null, source: null };
      const implicitRole: AccessRole = community.visibility === 'OPEN' ? 'MEMBER' : 'VIEWER';
      return { role: implicitRole, source: 'public' };
    }

    function buildSpaceNode(space: (typeof spaces)[number]): AccessTreeNode {
      const { role, source } = computeSpaceAccess(space.id);
      const children = spaces.filter((s) => s.parentId === space.id).map(buildSpaceNode);
      return { id: space.id, name: space.name, kind: 'space', role, source, children };
    }

    const tree: AccessTreeNode[] = communities.map((c) => {
      const { role, source } = computeCommunityAccess(c.id);
      const rootSpaces = spaces.filter((s) => s.communityId === c.id && !s.parentId);
      return {
        id: c.id,
        name: c.name,
        kind: 'community' as const,
        role,
        source,
        children: rootSpaces.map(buildSpaceNode),
      };
    });

    return { tree };
  });
};
