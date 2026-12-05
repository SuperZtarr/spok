/*
 * withLiveSessionStatus — ajoute liveSessionStatus à une liste d'espaces (GET /spaces) : état de la séance dont
 * l'espace est l'espace de séance (PREPARED / LIVE / ENDED), null pour un espace ordinaire. Une seule requête groupée.
 * Sert la barre latérale (demande Thomas 2026-12-05) : chaque espace de séance y prend la couleur de son état
 * (apps/web/src/components/live/liveStyles.ts, LIVE_STATUS_STYLE).
 * Usage : envelopper la liste déjà construite (comme withProcessCounts) ; ne modifie pas les autres champs.
 */
import type { LiveSessionStatus } from '@spok/shared';

export async function withLiveSessionStatus<T extends { id: string }>(prisma: any, spaces: T[]): Promise<(T & { liveSessionStatus: LiveSessionStatus | null })[]> {
  if (spaces.length === 0) return [];
  const sessions: { spaceId: string; status: LiveSessionStatus }[] = (await prisma.liveSession.findMany({
    where: { spaceId: { in: spaces.map((s) => s.id) } },
    select: { spaceId: true, status: true },
  })) ?? [];
  const bySpace = new Map(sessions.map((s) => [s.spaceId, s.status]));
  return spaces.map((s) => ({ ...s, liveSessionStatus: bySpace.get(s.id) ?? null }));
}
