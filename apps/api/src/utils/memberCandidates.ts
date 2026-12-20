/*
 * Qui peut être ajouté DIRECTEMENT à un espace ou une communauté (règle member-candidates-scope, 2026-12-19).
 * Pourquoi : tout compte est propriétaire d'au moins un espace ; sans cette limite, n'importe quel inscrit listait les
 * noms et e-mails de tous les comptes, et pouvait les ajouter chez lui.
 * Hors mode admin : seulement les personnes qui partagent déjà une communauté avec l'appelant. Les autres s'invitent
 * par e-mail (POST /:id/invite) et acceptent elles-mêmes.
 * Usage : GET /:id/available-users et POST /:id/members de spaces.ts et communities.ts — la liste et l'ajout doivent
 * garder la même limite. Ne jamais y renvoyer d'e-mail hors mode admin.
 */
import type { PrismaClient } from '@prisma/client';

/** Filtre Prisma (User) : partage au moins une communauté avec `userId`. */
export function sharesCommunityWith(userId: string) {
  return { communityMemberships: { some: { community: { memberships: { some: { userId } } } } } };
}

/**
 * L'appelant peut-il ajouter `targetId` sans invitation ? (le mode admin se vérifie avant l'appel)
 * `communityId` : communauté de l'espace visé — ses membres sont toujours ajoutables, comme dans la liste.
 */
export async function canAddDirectly(prisma: PrismaClient, callerId: string, targetId: string, communityId?: string | null): Promise<boolean> {
  const found = await prisma.user.findFirst({
    where: {
      id: targetId,
      ...(communityId ? { communityMemberships: { some: { communityId } } } : sharesCommunityWith(callerId)),
    },
    select: { id: true },
  });
  return !!found;
}

export const INVITE_INSTEAD_MESSAGE = 'Cette personne ne partage aucune communauté avec vous : invitez-la par e-mail';
