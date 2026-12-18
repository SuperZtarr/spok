/* Profil utilisateur : préférences (thème), avatar (R2 ; formats/tailles via validateUpload('image')
   de @spok/shared), changement de mot de passe, suivi de l'aide (GET/PATCH /help-state : tutoriel d'accueil et annonces
   traitées, règles dans utils/helpState.ts). Favoris (GET /bookmarks) : chaque item porte ses contenus (sorte, adresse,
   nom, sans xml) pour la vignette d'élément commune côté web.
   Mot de passe (PATCH /password) : l'ancien est exigé, sauf pour un compte sans mot de passe (créé par Google),
   qui en définit un premier.
   Préférences de notification (GET/PATCH /notification-preferences) : tous les types du registre @spok/shared
   NOTIFICATION_TYPE_REGISTRY, défauts compris (2026-12-09 ; avant, seuls 4 types étaient acceptés). */
import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { hash, compare } from 'bcrypt';
import {
  validateUpload, NOTIFICATION_CHANNELS, NOTIFICATION_TYPES, DEFAULT_NOTIFICATION_PREFERENCES, type NotificationChannel,
} from '@spok/shared';
import { processAvatar, uploadEntityImage, isR2Configured, deleteFileFromR2 } from '../utils/r2.js';
import { generateTokens, sendVerificationEmail } from './auth.js';
import { mergeHandled, resolveOnboardingDone } from '../utils/helpState.js';

const updatePreferencesSchema = z.object({
  themePreference: z.enum(['light', 'dark', 'system']).optional(),
});

const helpAnnouncementIdsSchema = z.array(z.string().min(1).max(100)).max(500);

const updateHelpStateSchema = z.object({
  onboardingDone: z.boolean().optional(),
  add: helpAnnouncementIdsSchema.optional(),
  remove: helpAnnouncementIdsSchema.optional(),
});

// Préférences de notification : types, canaux et défauts tirés du registre @spok/shared notificationTypes.ts (2026-12-09)
const notificationChannelSchema = z.enum(NOTIFICATION_CHANNELS.map((c) => c.value) as [NotificationChannel, ...NotificationChannel[]]);

const updateNotificationPreferencesSchema = z.object(
  Object.fromEntries(NOTIFICATION_TYPES.map((t) => [t, notificationChannelSchema.optional()])),
).partial();

const updateProfileSchema = z.object({
  name: z.string().min(1, 'Le nom ne peut pas être vide').max(100).optional(),
  email: z.string().email('Email invalide').optional(),
}).refine(data => data.name || data.email, { message: 'Au moins un champ requis' });

const changePasswordSchema = z.object({
  currentPassword: z.string().optional(), // absent pour un compte sans mot de passe (créé par Google)
  newPassword: z.string().min(8, 'Le nouveau mot de passe doit faire au moins 8 caractères'),
});

export const userRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /user/preferences
  fastify.get('/preferences', { preHandler: [fastify.authenticate] }, async (request) => {
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.userId },
      select: { themePreference: true },
    });

    return { themePreference: user?.themePreference ?? 'system' };
  });

  // PATCH /user/preferences
  fastify.patch('/preferences', { preHandler: [fastify.authenticate] }, async (request) => {
    const data = updatePreferencesSchema.parse(request.body);

    const user = await fastify.prisma.user.update({
      where: { id: request.user.userId },
      data,
      select: { themePreference: true },
    });

    return { themePreference: user.themePreference };
  });

  // GET /user/help-state — tutoriel d'accueil traité ou non, annonces déjà traitées
  fastify.get('/help-state', { preHandler: [fastify.authenticate] }, async (request) => {
    const user = await fastify.prisma.user.findUniqueOrThrow({
      where: { id: request.user.userId },
      select: { onboardingDone: true, helpAnnouncementsHandled: true, createdAt: true },
    });

    return {
      onboardingDone: resolveOnboardingDone(user.onboardingDone, user.createdAt),
      handled: user.helpAnnouncementsHandled,
    };
  });

  // PATCH /user/help-state — ajoute ou retire des annonces traitées, enregistre la réponse au tutoriel
  fastify.patch('/help-state', { preHandler: [fastify.authenticate] }, async (request) => {
    const { onboardingDone, add, remove } = updateHelpStateSchema.parse(request.body);

    const current = await fastify.prisma.user.findUniqueOrThrow({
      where: { id: request.user.userId },
      select: { helpAnnouncementsHandled: true },
    });
    const user = await fastify.prisma.user.update({
      where: { id: request.user.userId },
      data: {
        ...(onboardingDone === undefined ? {} : { onboardingDone }),
        helpAnnouncementsHandled: mergeHandled(current.helpAnnouncementsHandled, add, remove),
      },
      select: { onboardingDone: true, helpAnnouncementsHandled: true, createdAt: true },
    });

    return {
      onboardingDone: resolveOnboardingDone(user.onboardingDone, user.createdAt),
      handled: user.helpAnnouncementsHandled,
    };
  });

  // PATCH /user/profile — update name and/or email
  fastify.patch('/profile', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const data = updateProfileSchema.parse(request.body);

    // Check email uniqueness if changing email
    if (data.email) {
      const existing = await fastify.prisma.user.findUnique({ where: { email: data.email } });
      if (existing && existing.id !== request.user.userId) {
        return reply.conflict('Cet email est déjà utilisé');
      }
    }

    const updateData: { name?: string; email?: string; emailVerified?: boolean } = {};
    if (data.name) updateData.name = data.name;
    if (data.email) updateData.email = data.email;

    // If email is changing, reset verification
    const isEmailChanging = data.email && data.email !== request.user.email;
    if (isEmailChanging) {
      updateData.emailVerified = false;
    }

    const user = await fastify.prisma.user.update({
      where: { id: request.user.userId },
      data: updateData,
      select: { name: true, email: true, emailVerified: true },
    });

    // If email changed, regenerate tokens and send verification email
    if (isEmailChanging) {
      const tokens = await generateTokens(fastify, request.user.userId, user.email);

      // Send verification email for the new address (fire-and-forget)
      sendVerificationEmail(fastify, request.user.userId, user.email, user.name).catch((error) => {
        fastify.log.error(error, 'Failed to send verification email after email change');
      });

      return { name: user.name, email: user.email, emailVerified: user.emailVerified, tokens };
    }

    return { name: user.name, email: user.email, emailVerified: user.emailVerified };
  });

  // PATCH /user/password — change password
  fastify.patch('/password', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { currentPassword, newPassword } = changePasswordSchema.parse(request.body);

    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.userId },
      select: { passwordHash: true },
    });

    if (!user) return reply.notFound('Utilisateur non trouvé');

    // Compte avec mot de passe : l'ancien est exigé ; compte Google sans mot de passe : premier mot de passe.
    if (user.passwordHash) {
      if (!currentPassword) return reply.badRequest('Mot de passe actuel requis');
      const valid = await compare(currentPassword, user.passwordHash);
      if (!valid) {
        return reply.badRequest('Mot de passe actuel incorrect');
      }
    }

    const passwordHash = await hash(newPassword, 10);
    await fastify.prisma.user.update({
      where: { id: request.user.userId },
      data: { passwordHash },
    });

    return { success: true };
  });

  // GET /user/notification-preferences
  fastify.get('/notification-preferences', { preHandler: [fastify.authenticate] }, async (request) => {
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.userId },
      select: { notificationPreferences: true },
    });

    return { ...DEFAULT_NOTIFICATION_PREFERENCES, ...(user?.notificationPreferences as any || {}) };
  });

  // PATCH /user/notification-preferences
  fastify.patch('/notification-preferences', { preHandler: [fastify.authenticate] }, async (request) => {
    const updates = updateNotificationPreferencesSchema.parse(request.body);

    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.userId },
      select: { notificationPreferences: true },
    });

    const current = (user?.notificationPreferences as any) || {};
    const merged = { ...current, ...updates };

    await fastify.prisma.user.update({
      where: { id: request.user.userId },
      data: { notificationPreferences: merged },
    });

    return { ...DEFAULT_NOTIFICATION_PREFERENCES, ...merged };
  });

  // POST /user/avatar — upload avatar (stored as data URI in DB)
  fastify.post('/avatar', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const file = await request.file();

    if (!file) {
      return reply.badRequest('Aucun fichier envoyé');
    }

    const typeError = validateUpload('image', { mimeType: file.mimetype, fileName: file.filename });
    if (typeError) return reply.badRequest(typeError);

    const buffer = await file.toBuffer();
    const sizeError = validateUpload('image', { mimeType: file.mimetype, fileName: file.filename, size: buffer.length });
    if (sizeError) return reply.badRequest(sizeError);

    const processed = await processAvatar(buffer);

    // Delete old avatar from R2 if exists
    const currentUser = await fastify.prisma.user.findUnique({ where: { id: request.user.userId }, select: { avatarUrl: true } });
    if (currentUser?.avatarUrl?.startsWith('http')) {
      await deleteFileFromR2(currentUser.avatarUrl).catch(() => {});
    }

    let avatarUrl: string;
    if (isR2Configured()) {
      avatarUrl = await uploadEntityImage(processed, `users/${request.user.userId}/avatar`);
    } else {
      avatarUrl = `data:image/webp;base64,${processed.toString('base64')}`;
    }

    const user = await fastify.prisma.user.update({
      where: { id: request.user.userId },
      data: { avatarUrl },
      select: { avatarUrl: true },
    });

    return { avatarUrl: user.avatarUrl };
  });

  // DELETE /user/avatar — remove avatar
  fastify.delete('/avatar', { preHandler: [fastify.authenticate] }, async (request) => {
    const currentUser = await fastify.prisma.user.findUnique({ where: { id: request.user.userId }, select: { avatarUrl: true } });
    if (currentUser?.avatarUrl?.startsWith('http')) {
      await deleteFileFromR2(currentUser.avatarUrl).catch(() => {});
    }

    await fastify.prisma.user.update({
      where: { id: request.user.userId },
      data: { avatarUrl: null },
    });

    return { success: true };
  });

  // ─── ITEM BOOKMARKS ──────────────────────────────────────────────

  // List bookmarked items with details
  fastify.get(
    '/bookmarks',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      const bookmarks = await fastify.prisma.itemBookmark.findMany({
        where: { userId: request.user.userId },
        orderBy: { createdAt: 'desc' },
        include: {
          item: {
            include: {
              space: { select: { id: true, name: true } },
              createdBy: { select: { id: true, name: true } },
              assignedTo: { select: { id: true, name: true } },
              tags: { include: { tag: true } },
              // Vignette commune (web lib/itemFace.ts) : miniature et pastilles, sans xml
              contents: { select: { kind: true, url: true, name: true }, orderBy: { position: 'asc' } },
            },
          },
        },
      });
      return bookmarks.map(b => ({
        ...b.item,
        bookmarkedAt: b.createdAt,
      }));
    }
  );

  // List bookmarked item IDs only (lightweight)
  fastify.get(
    '/bookmark-ids',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      const bookmarks = await fastify.prisma.itemBookmark.findMany({
        where: { userId: request.user.userId },
        select: { itemId: true },
      });
      return bookmarks.map(b => b.itemId);
    }
  );

  // Add item to bookmarks
  fastify.post<{ Params: { itemId: string } }>(
    '/bookmarks/:itemId',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      try {
        await fastify.prisma.itemBookmark.create({
          data: { userId: request.user.userId, itemId: request.params.itemId },
        });
      } catch {
        // Already bookmarked — ignore
      }
      return { success: true };
    }
  );

  // Remove item from bookmarks
  fastify.delete<{ Params: { itemId: string } }>(
    '/bookmarks/:itemId',
    { preHandler: [fastify.authenticate] },
    async (request) => {
      await fastify.prisma.itemBookmark.deleteMany({
        where: { userId: request.user.userId, itemId: request.params.itemId },
      });
      return { success: true };
    }
  );
};
