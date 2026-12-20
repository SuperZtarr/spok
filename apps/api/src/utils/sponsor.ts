/*
 * Parrain d'un compte (User.sponsoredById, règle user-trust-sponsor, 2026-12-19) : la première personne qui l'a ajouté à
 * une communauté ou un espace, ou dont il a accepté l'invitation. Sert à l'admin pour savoir d'où vient un inscrit.
 * Seul point d'écriture automatique : à appeler après CHAQUE ajout d'un membre par quelqu'un d'autre (routes d'ajout
 * direct, routes admin, acceptation d'invitation). Ne pas l'appeler quand la personne rejoint seule (/join).
 * Jamais d'écrasement : la condition est dans la requête (sponsoredById null), et on n'est pas son propre parrain.
 * Un admin corrige le parrain par PATCH /admin/users/:id/trust.
 */
import type { PrismaClient } from '@prisma/client';

export async function recordSponsor(
  prisma: Pick<PrismaClient, 'user'>,
  userId: string,
  sponsorId: string,
): Promise<void> {
  if (userId === sponsorId) return;
  await prisma.user.updateMany({ where: { id: userId, sponsoredById: null }, data: { sponsoredById: sponsorId } });
}
