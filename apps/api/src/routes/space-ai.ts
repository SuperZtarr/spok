/*
 * Route des actions IA sur un espace (décision Thomas 2026-12-02, spec SPOK cmw24ps14) — registre shared aiActions.ts.
 *   POST /spaces/:id/ai  { action } → AiActionResult { action, text (Markdown), itemCount, truncated, remaining }
 *   GET  /spaces/:id/ai/quota → AiQuotaStatus { remaining (null = non limité), limit } : analyses restantes aujourd'hui,
 *        affichées avant de lancer (signalement cmx7ks27o, 2026-12-09) ; mêmes droits, ne consomme rien. La limite
 *        gratuite propre au fournisseur, commune à tous, ne peut pas être connue à l'avance.
 * Droits : connecté + lecture de l'espace (checkSpaceAccess) ; rien n'est écrit (l'enregistrement de la réponse
 * comme élément passe par la création d'élément habituelle, côté web).
 * Ordre des refus : 404 sans accès → 503 IA non configurée (MISTRAL_API_KEY absente) → 429 limite quotidienne de
 * l'utilisateur (utils/aiQuota.ts, mode admin vérifié non limité) → 400 espace vide → appel Mistral : 429 limite gratuite
 * de la clé atteinte, 502 autre échec (messages lisibles de utils/mistral.ts). Seule une réponse réussie est comptée.
 * Fournisseur : Mistral AI depuis le 2026-12-04 (Gemini abandonné : clés Google refusées).
 * Données envoyées au fournisseur : l'espace et ses éléments (utils/aiSpacePrompt.ts) — règle ai-data-sent-to-provider.
 * Enregistré dans index.ts sous le préfixe /spaces.
 */
import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AI_ACTION_IDS, AI_DAILY_LIMIT_PER_USER, type AiActionResult, type AiQuotaStatus } from '@spok/shared';
import { checkSpaceAccess } from './items.js';
import { buildSpaceAiPrompt } from '../utils/aiSpacePrompt.js';
import { AiProviderError, generateWithMistral, isMistralConfigured } from '../utils/mistral.js';
import { aiQuotaRemaining, recordAiUse } from '../utils/aiQuota.js';

const bodySchema = z.object({ action: z.enum(AI_ACTION_IDS) });

export const spaceAiRoutes: FastifyPluginAsync = async (fastify) => {
  /** Mode admin non limité : l'en-tête seul ne suffit pas, le rôle global est vérifié */
  const isUnlimited = async (userId: string, isAdminMode?: boolean) => {
    if (!isAdminMode) return false;
    const user = await fastify.prisma.user.findUnique({ where: { id: userId }, select: { globalRole: true } });
    return user?.globalRole === 'ADMIN';
  };

  // Compteur affiché avant de lancer (signalement cmx7ks27o) : ne consomme rien
  fastify.get<{ Params: { id: string } }>(
    '/:id/ai/quota',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const { userId } = request.user;
      const access = await checkSpaceAccess(fastify.prisma, userId, request.params.id, request.isAdminMode);
      if (!access) return reply.notFound('Space not found');
      const unlimited = await isUnlimited(userId, request.isAdminMode);
      const status: AiQuotaStatus = { remaining: unlimited ? null : aiQuotaRemaining(userId), limit: AI_DAILY_LIMIT_PER_USER };
      return status;
    },
  );

  fastify.post<{ Params: { id: string }; Body: z.infer<typeof bodySchema> }>(
    '/:id/ai',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const parsed = bodySchema.safeParse(request.body);
      if (!parsed.success) return reply.badRequest('Action IA inconnue');
      const { userId } = request.user;
      const spaceId = request.params.id;

      const access = await checkSpaceAccess(fastify.prisma, userId, spaceId, request.isAdminMode);
      if (!access) return reply.notFound('Space not found');
      if (!isMistralConfigured()) return reply.serviceUnavailable('L\'IA n\'est pas configurée sur ce serveur.');

      const unlimited = await isUnlimited(userId, request.isAdminMode);
      if (!unlimited && aiQuotaRemaining(userId) === 0) {
        return reply.tooManyRequests(`Limite de ${AI_DAILY_LIMIT_PER_USER} demandes à l'IA par jour atteinte. Réessayez demain.`);
      }

      const { prompt, itemCount, truncated } = await buildSpaceAiPrompt(fastify.prisma, spaceId, parsed.data.action);
      if (itemCount === 0) return reply.badRequest('L\'espace ne contient aucun élément à analyser.');

      let text: string;
      try {
        text = await generateWithMistral(prompt);
      } catch (e) {
        if (e instanceof AiProviderError) {
          return e.reason === 'quota' ? reply.tooManyRequests(e.message) : reply.badGateway(e.message);
        }
        throw e;
      }
      const remaining = unlimited ? null : recordAiUse(userId);
      const result: AiActionResult = { action: parsed.data.action, text, itemCount, truncated, remaining };
      return result;
    },
  );
};
