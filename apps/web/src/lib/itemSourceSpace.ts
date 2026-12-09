/*
 * Espace réel d'où partent les éléments à déplacer ou dupliquer (routes bulk-move / bulk-duplicate, qui ne cherchent
 * les éléments QUE dans l'espace de l'URL).
 * Pourquoi : une vue affiche des éléments qui ne sont pas dans l'espace de la page (élément d'un autre espace posé
 * dans un Process, élément d'un sous-espace) ; passer l'espace de la page donnait un 404 « No items found »
 * (bug 2026-12-10, « Dupliquer vers un espace » depuis un Process).
 * Usage : MoveToSpaceModal et DuplicateToSpaceModal, juste avant l'appel. Un seul élément → GET /items/:id/location ;
 * plusieurs (sélection de la vue) → fallback, l'espace courant (une sélection multiple reste dans un même espace).
 */
import { itemsApi } from './api';

export async function resolveSourceSpaceId(itemIds: string[], fallbackSpaceId: string): Promise<string> {
  if (itemIds.length !== 1) return fallbackSpaceId;
  const { spaceId } = await itemsApi.location(itemIds[0]);
  return spaceId;
}
