/*
 * Verrou des copies de séance live : un item avec lockedAt est la trace fidèle de ce qui a été présenté.
 * Seule l'organisation reste libre (parentId, tagIds via PATCH ; move/reorder/relations/commentaires
 * dans leurs routes). Toute route qui écrit le contenu d'un item DOIT appeler isLocked() — y compris
 * les opérations indirectes (propagation de statut, décalage de dates, split, merge, convert, upload).
 * Mode admin (demande Thomas 2026-12-15 : « au moins en mode admin ») : un admin global en mode admin modifie une
 * copie comme tout élément — adminLockBypass(), à appeler seulement si l'item est verrouillé (une requête en base).
 * L'en-tête X-Admin-Mode seul ne suffit pas : le rôle global ADMIN est relu en base. Un jeton personnel n'est jamais
 * en mode admin (plugins/jwt.ts).
 */
export const LOCKED_EDITABLE_FIELDS = new Set(['parentId', 'tagIds', 'updatedAt']);

export const LOCKED_MESSAGE = 'Élément de séance verrouillé : son contenu ne peut pas être modifié';

export function isLocked(item: { lockedAt?: Date | string | null } | null | undefined): boolean {
  return !!item?.lockedAt;
}

/** Champs du body interdits sur un item verrouillé (vide = modification autorisée). */
export function lockedFieldViolations(body: Record<string, unknown>): string[] {
  return Object.keys(body).filter((k) => body[k] !== undefined && !LOCKED_EDITABLE_FIELDS.has(k));
}

/** Vrai si la requête vient d'un admin global en mode admin : le verrou des copies de séance ne s'applique pas. */
export async function adminLockBypass(
  prisma: { user: { findUnique: (args: any) => Promise<{ globalRole?: string | null } | null> } },
  request: { isAdminMode?: boolean; user?: { userId?: string } },
): Promise<boolean> {
  if (!request.isAdminMode || !request.user?.userId) return false;
  const user = await prisma.user.findUnique({ where: { id: request.user.userId }, select: { globalRole: true } });
  return user?.globalRole === 'ADMIN';
}
