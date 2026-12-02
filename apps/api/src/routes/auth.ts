/*
 * Authentification : register (vérification email via Resend), login, refresh, logout,
 * reset/forgot password. Tokens JWT (access 15 min / refresh 7 j) — hash bcrypt cost 10.
 * Refresh token stocké en base sous forme de hash SHA-256 (hashRefreshToken), jamais en clair.
 * Jetons expirés de l'utilisateur purgés à chaque émission (generateTokens).
 * Routes sensibles (register/login/forgot-password/reset-password) limitées à 5 req/min/IP
 * via strictRateLimit (le plugin @fastify/rate-limit global est enregistré dans index.ts).
 *
 * Connexion Google (« Continuer avec Google », décision Thomas 2026-12-03) :
 * - GET /auth/google/config → { clientId } lu dans GOOGLE_CLIENT_ID (null = bouton masqué côté web).
 * - POST /auth/google { credential } : attestation (ID token) Google vérifiée par google-auth-library
 *   (signature, destinataire = GOOGLE_CLIENT_ID, email certifié par Google obligatoire). Compte retrouvé par
 *   googleId, sinon rattaché par email identique (googleId posé ; si l'adresse n'avait jamais été vérifiée, mot de
 *   passe retiré et sessions fermées — protection contre un compte pré-créé par un tiers), sinon créé sur le champ (sans mot de passe,
 *   email vérifié, pseudo dédoublonné, espace personnel, admins notifiés). Délivre les MÊMES jetons que /login :
 *   le refresh proactif du web n'a rien de spécifique à Google — ne pas créer de session parallèle.
 * - Compte sans mot de passe (passwordHash null) : /login répond le message générique (pas d'énumération) ;
 *   /forgot-password et le profil (PATCH /user/password) permettent d'en définir un.
 * - hasPassword est exposé dans AuthUser (login, google, /me) pour que le profil propose « Définir ».
 */
import { FastifyPluginAsync } from 'fastify';
import { hash, compare } from 'bcrypt';
import { z } from 'zod';
import { randomBytes, createHash } from 'crypto';
import { Resend } from 'resend';
import { OAuth2Client } from 'google-auth-library';
import type { AuthResponse, AuthTokens, AuthUser } from '@spok/shared';
import { createNotification } from '../utils/notifications.js';

const resend = new Resend(process.env.RESEND_API_KEY);

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

const refreshSchema = z.object({
  refreshToken: z.string(),
});

const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

const resetPasswordSchema = z.object({
  token: z.string(),
  password: z.string().min(8),
});

const googleSchema = z.object({
  credential: z.string().min(1),
});

const strictRateLimit = { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } };

// Client de vérification des attestations Google (clés publiques mises en cache par la bibliothèque).
const googleClient = new OAuth2Client();

export const authRoutes: FastifyPluginAsync = async (fastify) => {
  // Register
  fastify.post<{ Body: z.infer<typeof registerSchema> }>('/register', strictRateLimit, async (request, reply) => {
    const body = registerSchema.parse(request.body);

    // Check if email already used
    const existingEmail = await fastify.prisma.user.findUnique({
      where: { email: body.email },
    });
    if (existingEmail) {
      return reply.conflict('Cet email est déjà utilisé');
    }

    // Check if name already taken
    const existingName = await fastify.prisma.user.findFirst({
      where: { name: { equals: body.name, mode: 'insensitive' } },
    });
    if (existingName) {
      return reply.conflict('Ce pseudo est déjà utilisé');
    }

    // Create user
    const passwordHash = await hash(body.password, 10);
    const user = await fastify.prisma.user.create({
      data: {
        email: body.email,
        passwordHash,
        name: body.name,
      },
    });

    // Create personal space
    await fastify.prisma.space.create({
      data: {
        name: 'Mon espace personnel',
        type: 'PERSONAL',
        memberships: {
          create: {
            userId: user.id,
            role: 'OWNER',
          },
        },
      },
    });

    // Generate tokens
    const tokens = await generateTokens(fastify, user.id, user.email);

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      emailVerified: false,
      name: user.name,
      globalRole: user.globalRole,
      themePreference: user.themePreference as AuthUser['themePreference'],
      avatarUrl: user.avatarUrl ?? undefined,
    };

    // Send verification email (fire-and-forget)
    sendVerificationEmail(fastify, user.id, user.email, user.name).catch((error) => {
      fastify.log.error(error, 'Failed to send verification email');
    });

    // Create in-app notification for email verification
    createNotification(fastify.prisma, {
      userId: user.id,
      type: 'EMAIL_VERIFICATION',
      title: 'Vérifiez votre adresse email',
      message: 'Un email de vérification a été envoyé. Pensez à vérifier vos courriers indésirables.',
    }).catch(() => {});

    // Notify all admins of the new registration (fire-and-forget)
    notifyAdmins(fastify.prisma, {
      type: 'NEW_USER',
      title: `Nouvelle inscription : ${user.name}`,
      message: `${user.name} (${user.email}) vient de s'inscrire.`,
      link: '/admin/users',
      metadata: { userId: user.id, userName: user.name, userEmail: user.email },
    }).catch(() => {});

    const response: AuthResponse = {
      user: authUser,
      tokens,
    };

    return reply.status(201).send(response);
  });

  // Login
  fastify.post<{ Body: z.infer<typeof loginSchema> }>('/login', strictRateLimit, async (request, reply) => {
    const body = loginSchema.parse(request.body);

    const user = await fastify.prisma.user.findUnique({
      where: { email: body.email },
    });

    // Compte sans mot de passe (créé par Google) : même message qu'un email inconnu, pas d'énumération.
    if (!user || !user.passwordHash) {
      return reply.unauthorized('Email ou mot de passe incorrect');
    }

    if (user.disabledAt) {
      return reply.unauthorized('Ce compte a été désactivé. Contactez un administrateur.');
    }

    const validPassword = await compare(body.password, user.passwordHash);
    if (!validPassword) {
      return reply.unauthorized('Email ou mot de passe incorrect');
    }

    // Ensure user has a personal space (fix for legacy users created without one)
    const hasPersonalSpace = await fastify.prisma.spaceMembership.findFirst({
      where: { userId: user.id, space: { type: 'PERSONAL' } },
    });
    if (!hasPersonalSpace) {
      await fastify.prisma.space.create({
        data: {
          name: 'Mon espace personnel',
          type: 'PERSONAL',
          memberships: {
            create: {
              userId: user.id,
              role: 'OWNER',
            },
          },
        },
      });
    }

    // Save previous login date before overwriting it
    const previousLoginAt = user.lastLoginAt;
    await fastify.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    const tokens = await generateTokens(fastify, user.id, user.email);

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      emailVerified: user.emailVerified,
      name: user.name,
      globalRole: user.globalRole,
      themePreference: user.themePreference as AuthUser['themePreference'],
      avatarUrl: user.avatarUrl ?? undefined,
      lastLoginAt: previousLoginAt?.toISOString(),
      hasPassword: true,
    };

    // Notify admins on first login (previousLoginAt === null means never logged in before)
    if (previousLoginAt === null) {
      notifyAdmins(fastify.prisma, {
        type: 'NEW_USER',
        title: `Première connexion : ${user.name}`,
        message: `${user.name} (${user.email}) s'est connecté pour la première fois.`,
        link: '/admin/users',
        metadata: { userId: user.id, userName: user.name, userEmail: user.email },
      }).catch(() => {});
    }

    // Create email verification notification if not verified and none exists
    if (!user.emailVerified) {
      const existingNotif = await fastify.prisma.notification.findFirst({
        where: { userId: user.id, type: 'EMAIL_VERIFICATION' },
      });
      if (!existingNotif) {
        createNotification(fastify.prisma, {
          userId: user.id,
          type: 'EMAIL_VERIFICATION',
          title: 'Vérifiez votre adresse email',
          message: 'Un email de vérification a été envoyé. Pensez à vérifier vos courriers indésirables.',
        }).catch(() => {});
      }
    }

    const response: AuthResponse = {
      user: authUser,
      tokens,
    };

    return response;
  });

  // Connexion Google — identifiant client public (null = connexion Google non configurée, bouton masqué)
  fastify.get('/google/config', async () => {
    return { clientId: process.env.GOOGLE_CLIENT_ID || null };
  });

  // Connexion Google — vérifie l'attestation, retrouve / rattache / crée le compte, délivre les jetons SPOK
  fastify.post<{ Body: z.infer<typeof googleSchema> }>('/google', strictRateLimit, async (request, reply) => {
    const { credential } = googleSchema.parse(request.body);
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      return reply.notFound("La connexion avec Google n'est pas configurée");
    }

    let payload: { sub?: string; email?: string; email_verified?: boolean; name?: string } | undefined;
    try {
      const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: clientId });
      payload = ticket.getPayload();
    } catch (error) {
      fastify.log.warn(error, 'Google ID token rejected');
      return reply.unauthorized('Connexion Google refusée, veuillez réessayer');
    }

    if (!payload?.sub || !payload.email) {
      return reply.unauthorized('Connexion Google refusée, veuillez réessayer');
    }
    // Sans adresse certifiée par Google, un tiers pourrait se faire passer pour le titulaire d'un compte SPOK.
    if (!payload.email_verified) {
      return reply.unauthorized("Google n'a pas certifié cette adresse email : connexion impossible");
    }
    const googleId = payload.sub;
    const email = payload.email.toLowerCase();

    // 1. Compte déjà lié à ce compte Google ; 2. sinon compte de même adresse (rattachement)
    let user = await fastify.prisma.user.findUnique({ where: { googleId } });
    let created = false;
    if (!user) {
      const byEmail = await fastify.prisma.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
      });
      if (byEmail) {
        if (byEmail.googleId && byEmail.googleId !== googleId) {
          return reply.conflict('Ce compte SPOK est déjà lié à un autre compte Google');
        }
        if (byEmail.disabledAt) {
          return reply.unauthorized('Ce compte a été désactivé. Contactez un administrateur.');
        }
        if (byEmail.emailVerified) {
          user = await fastify.prisma.user.update({ where: { id: byEmail.id }, data: { googleId } });
        } else {
          // Adresse jamais vérifiée : le compte a pu être créé par un tiers avec l'adresse d'autrui (pré-détournement).
          // Le titulaire certifié par Google en devient seul maître : mot de passe retiré, sessions ouvertes fermées.
          await fastify.prisma.refreshToken.deleteMany({ where: { userId: byEmail.id } });
          user = await fastify.prisma.user.update({
            where: { id: byEmail.id },
            data: { googleId, emailVerified: true, passwordHash: null },
          });
        }
      }
    }

    // 3. Personne inconnue : compte créé sur le champ
    if (!user) {
      const name = await uniqueUserName(fastify.prisma, payload.name || email.split('@')[0]);
      user = await fastify.prisma.user.create({
        data: { email, name, googleId, emailVerified: true, passwordHash: null },
      });
      created = true;
      await createPersonalSpace(fastify.prisma, user.id);
      notifyAdmins(fastify.prisma, {
        type: 'NEW_USER',
        title: `Nouvelle inscription : ${user.name}`,
        message: `${user.name} (${user.email}) vient de s'inscrire avec Google.`,
        link: '/admin/users',
        metadata: { userId: user.id, userName: user.name, userEmail: user.email },
      }).catch(() => {});
    }

    if (user.disabledAt) {
      return reply.unauthorized('Ce compte a été désactivé. Contactez un administrateur.');
    }

    if (!created) {
      const hasPersonalSpace = await fastify.prisma.spaceMembership.findFirst({
        where: { userId: user.id, space: { type: 'PERSONAL' } },
      });
      if (!hasPersonalSpace) await createPersonalSpace(fastify.prisma, user.id);
    }

    const previousLoginAt = user.lastLoginAt;
    await fastify.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    const tokens = await generateTokens(fastify, user.id, user.email);

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      emailVerified: user.emailVerified,
      name: user.name,
      globalRole: user.globalRole,
      themePreference: user.themePreference as AuthUser['themePreference'],
      avatarUrl: user.avatarUrl ?? undefined,
      lastLoginAt: previousLoginAt?.toISOString(),
      hasPassword: !!user.passwordHash,
    };

    const response: AuthResponse = { user: authUser, tokens };
    return reply.status(created ? 201 : 200).send(response);
  });

  // Refresh token
  fastify.post<{ Body: z.infer<typeof refreshSchema> }>('/refresh', async (request, reply) => {
    const { refreshToken } = refreshSchema.parse(request.body);

    const storedToken = await fastify.prisma.refreshToken.findUnique({
      where: { token: hashRefreshToken(refreshToken) },
    });

    if (!storedToken) {
      return reply.unauthorized('Session expirée, veuillez vous reconnecter');
    }

    if (storedToken.expiresAt < new Date()) {
      await fastify.prisma.refreshToken.delete({
        where: { id: storedToken.id },
      });
      return reply.unauthorized('Refresh token expired');
    }

    const user = await fastify.prisma.user.findUnique({
      where: { id: storedToken.userId },
    });

    if (!user) {
      return reply.unauthorized('User not found');
    }

    // Delete old refresh token
    await fastify.prisma.refreshToken.delete({
      where: { id: storedToken.id },
    });

    // Generate new tokens
    const tokens = await generateTokens(fastify, user.id, user.email);

    return { tokens };
  });

  // Get current user
  fastify.get('/me', { preHandler: [fastify.authenticate] }, async (request) => {
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.userId },
      select: {
        id: true,
        email: true,
        emailVerified: true,
        name: true,
        globalRole: true,
        themePreference: true,
        avatarUrl: true,
        createdAt: true,
        lastLoginAt: true,
        passwordHash: true,
      },
    });
    if (!user) return user;

    // Le hash ne sort jamais : seul hasPassword est exposé (profil : « Définir » ou « Changer » le mot de passe)
    const { passwordHash, ...rest } = user;
    return { ...rest, hasPassword: !!passwordHash };
  });

  // Logout
  fastify.post<{ Body: z.infer<typeof refreshSchema> }>('/logout', async (request, _reply) => {
    const { refreshToken } = refreshSchema.parse(request.body);

    await fastify.prisma.refreshToken.deleteMany({
      where: { token: hashRefreshToken(refreshToken) },
    });

    return { success: true };
  });

  // Forgot password
  fastify.post<{ Body: z.infer<typeof forgotPasswordSchema> }>('/forgot-password', strictRateLimit, async (request, reply) => {
    const { email } = forgotPasswordSchema.parse(request.body);

    const user = await fastify.prisma.user.findUnique({
      where: { email },
    });

    // Always return success to prevent email enumeration
    if (!user) {
      return { success: true, message: 'Si un compte existe avec cet email, un lien de réinitialisation a été envoyé.' };
    }

    // Delete any existing reset tokens for this user
    await fastify.prisma.passwordResetToken.deleteMany({
      where: { userId: user.id },
    });

    // Create reset token
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 1); // 1 hour expiry

    await fastify.prisma.passwordResetToken.create({
      data: {
        token,
        userId: user.id,
        expiresAt,
      },
    });

    // Send email
    const resetUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/reset-password?token=${token}`;
    const from = process.env.EMAIL_FROM || 'SPOK <noreply@resend.dev>';

    try {
      fastify.log.info({ to: email, from }, 'Sending password reset email');
      const { data: emailData, error: emailError } = await resend.emails.send({
        from,
        to: email,
        subject: 'Réinitialisation de votre mot de passe SPOK',
        html: `
          <h1>Réinitialisation de mot de passe</h1>
          <p>Bonjour ${user.name},</p>
          <p>Vous avez demandé la réinitialisation de votre mot de passe.</p>
          <p>Cliquez sur le lien ci-dessous pour définir un nouveau mot de passe :</p>
          <p><a href="${resetUrl}">Réinitialiser mon mot de passe</a></p>
          <p>Ce lien expire dans 1 heure.</p>
          <p>Si vous n'avez pas demandé cette réinitialisation, ignorez cet email.</p>
        `,
      });

      if (emailError) {
        fastify.log.error({ emailError, to: email, from }, 'Resend API error sending password reset email');
        return reply.internalServerError('Erreur lors de l\'envoi de l\'email');
      }

      fastify.log.info({ emailId: emailData?.id, to: email }, 'Password reset email sent successfully');
    } catch (error) {
      fastify.log.error(error, 'Failed to send password reset email');
      return reply.internalServerError('Erreur lors de l\'envoi de l\'email');
    }

    return { success: true, message: 'Si un compte existe avec cet email, un lien de réinitialisation a été envoyé.' };
  });

  // Reset password
  fastify.post<{ Body: z.infer<typeof resetPasswordSchema> }>('/reset-password', strictRateLimit, async (request, reply) => {
    const { token, password } = resetPasswordSchema.parse(request.body);

    const resetToken = await fastify.prisma.passwordResetToken.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!resetToken) {
      return reply.badRequest('Token invalide ou expiré');
    }

    if (resetToken.expiresAt < new Date()) {
      await fastify.prisma.passwordResetToken.delete({
        where: { id: resetToken.id },
      });
      return reply.badRequest('Token invalide ou expiré');
    }

    if (resetToken.used) {
      return reply.badRequest('Ce lien a déjà été utilisé');
    }

    // Update password
    const passwordHash = await hash(password, 10);
    await fastify.prisma.user.update({
      where: { id: resetToken.userId },
      data: { passwordHash },
    });

    // Mark token as used
    await fastify.prisma.passwordResetToken.update({
      where: { id: resetToken.id },
      data: { used: true },
    });

    // Generate tokens to auto-login the user
    const tokens = await generateTokens(fastify, resetToken.user.id, resetToken.user.email);

    return {
      success: true,
      message: 'Mot de passe mis à jour avec succès',
      tokens,
      user: {
        id: resetToken.user.id,
        email: resetToken.user.email,
        name: resetToken.user.name,
        globalRole: resetToken.user.globalRole,
        emailVerified: resetToken.user.emailVerified,
        avatarUrl: resetToken.user.avatarUrl,
      },
    };
  });

  // Verify email
  const verifyEmailSchema = z.object({
    token: z.string(),
  });

  fastify.post<{ Body: z.infer<typeof verifyEmailSchema> }>('/verify-email', async (request, reply) => {
    const { token } = verifyEmailSchema.parse(request.body);

    const verificationToken = await fastify.prisma.emailVerificationToken.findUnique({
      where: { token },
    });

    if (!verificationToken) {
      return reply.badRequest('Token invalide ou expiré');
    }

    if (verificationToken.expiresAt < new Date()) {
      await fastify.prisma.emailVerificationToken.delete({
        where: { id: verificationToken.id },
      });
      return reply.badRequest('Token invalide ou expiré');
    }

    if (verificationToken.used) {
      return reply.badRequest('Ce lien a déjà été utilisé');
    }

    // Mark email as verified
    await fastify.prisma.user.update({
      where: { id: verificationToken.userId },
      data: { emailVerified: true },
    });

    // Mark token as used
    await fastify.prisma.emailVerificationToken.update({
      where: { id: verificationToken.id },
      data: { used: true },
    });

    return { success: true, message: 'Email vérifié avec succès' };
  });

  // Resend verification email
  fastify.post('/resend-verification', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.userId },
    });

    if (!user) {
      return reply.notFound('Utilisateur non trouvé');
    }

    if (user.emailVerified) {
      return reply.badRequest('Votre email est déjà vérifié');
    }

    try {
      await sendVerificationEmail(fastify, user.id, user.email, user.name);
    } catch (error) {
      fastify.log.error(error, 'Failed to send verification email');
      return reply.internalServerError("Erreur lors de l'envoi de l'email");
    }

    return { success: true, message: 'Email de vérification envoyé' };
  });
};

/** Espace personnel d'un utilisateur (même forme qu'à l'inscription). */
async function createPersonalSpace(prisma: any, userId: string): Promise<void> {
  await prisma.space.create({
    data: {
      name: 'Mon espace personnel',
      type: 'PERSONAL',
      memberships: { create: { userId, role: 'OWNER' } },
    },
  });
}

/**
 * Pseudo libre (unicité insensible à la casse, comme /register) : le nom proposé, sinon « nom 2 », « nom 3 »…
 * Modifiable ensuite dans le profil.
 */
export async function uniqueUserName(prisma: any, wanted: string): Promise<string> {
  const base = wanted.trim().slice(0, 60) || 'Utilisateur';
  for (let n = 1; n <= 50; n++) {
    const candidate = n === 1 ? base : `${base} ${n}`;
    const taken = await prisma.user.findFirst({
      where: { name: { equals: candidate, mode: 'insensitive' } },
      select: { id: true },
    });
    if (!taken) return candidate;
  }
  return `${base} ${randomBytes(3).toString('hex')}`;
}

async function notifyAdmins(
  prisma: any,
  input: { type: string; title: string; message: string; link: string; metadata: Record<string, unknown> },
): Promise<void> {
  const admins = await prisma.user.findMany({
    where: { globalRole: 'ADMIN' },
    select: { id: true },
  });
  await Promise.all(
    admins.map((admin: { id: string }) =>
      createNotification(prisma, { userId: admin.id, ...input } as any),
    ),
  );
}

export async function sendVerificationEmail(
  fastify: any,
  userId: string,
  email: string,
  name: string
): Promise<void> {
  // Delete any existing verification tokens for this user
  await fastify.prisma.emailVerificationToken.deleteMany({
    where: { userId },
  });

  // Create verification token (24h expiry)
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date();
  expiresAt.setHours(expiresAt.getHours() + 24);

  await fastify.prisma.emailVerificationToken.create({
    data: {
      token,
      userId,
      expiresAt,
    },
  });

  const verifyUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/verify-email?token=${token}`;
  const from = process.env.EMAIL_FROM || 'SPOK <noreply@resend.dev>';

  fastify.log.info({ to: email, from }, 'Sending verification email');

  const { data, error } = await resend.emails.send({
    from,
    to: email,
    subject: 'Vérifiez votre adresse email - SPOK',
    html: `
      <h1>Bienvenue sur SPOK !</h1>
      <p>Bonjour ${name},</p>
      <p>Merci de vous être inscrit. Veuillez vérifier votre adresse email en cliquant sur le lien ci-dessous :</p>
      <p><a href="${verifyUrl}">Vérifier mon email</a></p>
      <p>Ce lien expire dans 24 heures.</p>
      <p>Si vous n'avez pas créé de compte SPOK, ignorez cet email.</p>
    `,
  });

  if (error) {
    fastify.log.error({ error, to: email, from }, 'Resend API error sending verification email');
    throw new Error(`Resend error: ${error.message}`);
  }

  fastify.log.info({ emailId: data?.id, to: email }, 'Verification email sent successfully');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function generateTokens(
  fastify: any,
  userId: string,
  email: string
): Promise<AuthTokens> {
  const accessToken = fastify.jwt.sign({ userId, email });

  const refreshToken = randomBytes(64).toString('hex');
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7); // 7 days

  // Purge des jetons expirés de l'utilisateur (refresh_tokens n'a ni FK ni purge planifiée)
  await fastify.prisma.refreshToken.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });

  await fastify.prisma.refreshToken.create({
    data: {
      token: hashRefreshToken(refreshToken),
      userId,
      expiresAt,
    },
  });

  return {
    accessToken,
    refreshToken,
  };
}
