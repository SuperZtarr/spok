/*
 * Périmètre d'espaces des pages « Tout SPOK » (Tous les liens, Diaporama) : arborescence des espaces lisibles rangée
 * par communauté, et extension d'un espace à ses sous-espaces. Sorti de GlobalLinksPage le 2026-12-09 (Diaporama,
 * élément SPOK cmxcacdnx00cgoiib8n1vhzj2) pour n'avoir qu'une seule logique.
 * - groupSpacesByCommunity(spaces) : groupes triés par libellé (« Espaces personnels », nom de communauté,
 *   « Sans communauté »), espaces en ordre d'arbre avec leur profondeur ; un espace dont le parent n'est pas lisible
 *   devient racine.
 * - withDescendants(spaces, id) : l'espace et tous ses sous-espaces (règle : choisir un espace inclut ses sous-espaces).
 */
import type { SpaceWithRole } from '@spok/shared';

export interface SpaceScopeGroup {
  label: string;
  /** null pour les espaces personnels ou sans communauté. */
  communityId: string | null;
  spaces: { space: SpaceWithRole; depth: number }[];
}

export function groupSpacesByCommunity(spaces: SpaceWithRole[]): SpaceScopeGroup[] {
  const byParent = new Map<string | null, SpaceWithRole[]>();
  for (const s of spaces) {
    const key = s.parentId && spaces.some(p => p.id === s.parentId) ? s.parentId : null;
    byParent.set(key, [...(byParent.get(key) || []), s]);
  }
  const groups = new Map<string, SpaceScopeGroup>();
  const visit = (s: SpaceWithRole, depth: number) => {
    const gKey = s.type === 'PERSONAL' ? 'personal' : s.communityId || 'none';
    if (!groups.has(gKey)) {
      groups.set(gKey, {
        label: s.type === 'PERSONAL' ? 'Espaces personnels' : s.community?.name || 'Sans communauté',
        communityId: s.type === 'PERSONAL' ? null : s.communityId ?? null,
        spaces: [],
      });
    }
    groups.get(gKey)!.spaces.push({ space: s, depth });
    for (const c of (byParent.get(s.id) || []).sort((a, b) => a.name.localeCompare(b.name))) visit(c, depth + 1);
  };
  for (const s of (byParent.get(null) || []).sort((a, b) => a.name.localeCompare(b.name))) visit(s, 0);
  return Array.from(groups.values()).sort((a, b) => a.label.localeCompare(b.label));
}

/** Id de l'espace et de tous ses sous-espaces. */
export function withDescendants(spaces: SpaceWithRole[], rootId: string): string[] {
  const ids = [rootId];
  for (let i = 0; i < ids.length; i++) {
    for (const s of spaces) if (s.parentId === ids[i] && !ids.includes(s.id)) ids.push(s.id);
  }
  return ids;
}
