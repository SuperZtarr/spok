/* Types espace : Space, memberships, rôles, visibilité, préférences. Cadrage de couverture : bornes COVER_ZOOM (constants/cover.ts). */
export type SpaceType = 'PERSONAL' | 'GROUP';
/**
 * Rôle d'accès effectif à un espace. OWNER/MEMBER = rôles stockés (enum Prisma Role) ; VIEWER n'est
 * jamais stocké : rôle implicite calculé par l'API pour un non-membre d'un espace READONLY.
 */
export type Role = 'OWNER' | 'MEMBER' | 'VIEWER';
export type SpaceVisibility = 'OPEN' | 'READONLY' | 'PRIVATE';

export interface Space {
  id: string;
  name: string;
  description?: string | null;
  type: SpaceType;
  communityId?: string | null;
  community?: { id: string; name: string; avatarUrl?: string | null } | null;
  parentId?: string | null;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  coverPosition?: number;
  coverPositionX?: number;
  coverZoom?: number; // bornes : COVER_ZOOM (constants/cover.ts)
  defaultRole?: Role | null;
  visibility?: SpaceVisibility;
  defaultView?: string | null;
  /** Ordre manuel parmi ses frères (PUT /spaces/reorder) ; à égalité, ordre alphabétique */
  position?: number;
  createdAt: string;
  updatedAt: string;
}

export interface SpaceMembership {
  id: string;
  userId: string;
  spaceId: string;
  role: Role;
  joinedAt: string;
}

export interface SpaceWithRole extends Space {
  role: Role;
  memberCount?: number;
  itemCount?: number;
  /** Éléments Process de l'espace (GET /spaces, 2026-11-21) — > 0 : indicateur « process » de la barre latérale. */
  processCount?: number;
  /** Espace de séance : état de sa séance (GET /spaces, 2026-12-05) — couleur dans la barre latérale ; null sinon. */
  liveSessionStatus?: 'PREPARED' | 'LIVE' | 'ENDED' | null;
  isMember?: boolean;
  parent?: { id: string; name: string } | null;
  owner?: { id: string; name: string } | null;
}

export interface CreateSpaceInput {
  name: string;
  description?: string;
  type: SpaceType;
  communityId?: string;
  parentId?: string;
  templateId?: string;
}

export interface UpdateSpaceInput {
  name?: string;
  description?: string | null;
  parentId?: string | null;
  defaultRole?: Role | null;
  visibility?: SpaceVisibility;
}

export interface InviteMemberInput {
  email: string;
  role: Role;
}

export interface SpaceMember {
  id: string;
  userId: string;
  /** Présent seulement pour un OWNER ou l'admin en mode admin (règle members-email-scope) */
  email?: string;
  name: string;
  role: Role;
  joinedAt: string;
}
