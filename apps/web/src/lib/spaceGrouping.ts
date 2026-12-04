/**
 * Utility to group spaces by community for display in selects and lists.
 * orderSpacesAsTree (2026-12-04) : espaces d'un groupe dans l'ordre de l'arborescence (parent puis ses sous-espaces,
 * profondeur pour le décalage) — menu « Espace » de l'ajout groupé à une préparation de séance (AddAgendaItemsDialog).
 */

interface SpaceWithCommunity {
  id: string;
  name: string;
  parentId?: string | null;
  communityId?: string | null;
  community?: { id: string; name: string } | null;
  [key: string]: any;
}

/**
 * Espaces dans l'ordre de l'arborescence : chaque espace suivi de ses sous-espaces (ordre d'arrivée conservé entre
 * frères). Un espace dont le parent n'est pas dans la liste (non visible) est traité comme une racine.
 */
export function orderSpacesAsTree<T extends SpaceWithCommunity>(spaces: T[]): Array<{ space: T; depth: number }> {
  const ids = new Set(spaces.map((s) => s.id));
  const children = new Map<string | null, T[]>();
  for (const s of spaces) {
    const key = s.parentId && ids.has(s.parentId) ? s.parentId : null;
    if (!children.has(key)) children.set(key, []);
    children.get(key)!.push(s);
  }
  const out: Array<{ space: T; depth: number }> = [];
  const visit = (parent: string | null, depth: number) => {
    for (const s of children.get(parent) ?? []) {
      out.push({ space: s, depth });
      visit(s.id, depth + 1);
    }
  };
  visit(null, 0);
  return out;
}

export interface SpaceGroup<T extends SpaceWithCommunity = SpaceWithCommunity> {
  label: string;
  communityId: string | null;
  spaces: T[];
}

/**
 * Groups spaces by community. Personal spaces (no community) go first.
 */
export function groupSpacesByCommunity<T extends SpaceWithCommunity>(spaces: T[]): SpaceGroup<T>[] {
  const communityMap = new Map<string, { label: string; spaces: T[] }>();
  const personal: T[] = [];

  for (const space of spaces) {
    if (space.communityId && space.community) {
      if (!communityMap.has(space.communityId)) {
        communityMap.set(space.communityId, { label: space.community.name, spaces: [] });
      }
      communityMap.get(space.communityId)!.spaces.push(space);
    } else if (space.communityId) {
      // Has communityId but no community object loaded — group under ID
      if (!communityMap.has(space.communityId)) {
        communityMap.set(space.communityId, { label: 'Communauté', spaces: [] });
      }
      communityMap.get(space.communityId)!.spaces.push(space);
    } else {
      personal.push(space);
    }
  }

  const groups: SpaceGroup<T>[] = [];
  if (personal.length > 0) {
    groups.push({ label: 'Espaces personnels', communityId: null, spaces: personal });
  }
  for (const [communityId, group] of communityMap) {
    groups.push({ label: group.label, communityId, spaces: group.spaces });
  }
  return groups;
}
