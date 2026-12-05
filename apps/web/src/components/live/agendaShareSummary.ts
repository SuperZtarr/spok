/*
 * agendaShareSummary — résumé court de ce que diffuse une ligne de préparation (« description · 1 image »), pour
 * distinguer les versions d'un même item (demande Thomas 2026-12-05 : une version par image, une avec la description).
 * Entrée : la ligne (shareDescription, hiddenContentIds, sharedContentKinds fournis par l'API). Libellés des sortes :
 * registre ITEM_CONTENT_KIND_DEFS (@spok/shared) — ne pas recopier de libellés ici.
 * showShareSummary : résumé affiché si la diffusion est partielle ou si l'item a plusieurs lignes ; jamais pour une note.
 */
import { ITEM_CONTENT_KIND_DEFS, type LiveAgendaItem } from '@spok/shared';

type Row = Pick<LiveAgendaItem, 'shareDescription' | 'hiddenContentIds' | 'sharedContentKinds' | 'presenterNote' | 'sourceItemId'>;

/** « tout diffusé » ou « description · 2 images · 1 fichier » / « sans description · aucun contenu ». */
export function agendaShareSummary(a: Row): string {
  if (a.shareDescription && a.hiddenContentIds.length === 0) return 'tout diffusé';
  const parts = [a.shareDescription ? 'description' : 'sans description'];
  const counts = new Map<string, number>();
  for (const k of a.sharedContentKinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  for (const def of ITEM_CONTENT_KIND_DEFS) {
    const n = counts.get(def.id);
    if (n) parts.push(`${n} ${n > 1 ? def.lowerPlural : def.lower}`);
  }
  if (counts.size === 0) parts.push('aucun contenu');
  return parts.join(' · ');
}

/** Résumé utile : diffusion partielle, ou plusieurs lignes du même item (versions). */
export const showShareSummary = (a: Row, all: Row[]) =>
  !a.presenterNote && (!a.shareDescription || a.hiddenContentIds.length > 0 || all.filter((b) => b.sourceItemId === a.sourceItemId).length > 1);
