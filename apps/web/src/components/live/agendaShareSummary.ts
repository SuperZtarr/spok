/*
 * agendaShareSummary — résumé court de ce que diffuse une ligne de préparation (« description · 1 image »), pour
 * distinguer les versions d'un même item (demande Thomas 2026-12-05 : une version par image, une avec la description).
 * Entrée : la ligne (shareDescription, hiddenContentIds, sharedContentKinds fournis par l'API). Libellés des sortes :
 * registre ITEM_CONTENT_KIND_DEFS (@spok/shared) — ne pas recopier de libellés ici.
 * showShareSummary : résumé affiché si la diffusion est partielle ou si l'item a plusieurs lignes ; jamais pour une note.
 * noteShareSummary : pour une note du présentateur, les contenus montrés avec l'élément suivant (sharedContentKinds).
 * contentShare / descriptionShared (2026-12-13, onglet « Contenus » de la régie) : sort d'un contenu ou de la
 * description de l'élément source — diffusé, réservé, ou (note) montré avec l'élément suivant.
 */
import { ITEM_CONTENT_KIND_DEFS, isContentHidden, type LiveAgendaItem } from '@spok/shared';

type Row = Pick<LiveAgendaItem, 'shareDescription' | 'hiddenContentIds' | 'sharedContentKinds' | 'presenterNote' | 'sourceItemId'>;

/** « 2 images · 1 fichier », dans l'ordre du registre ; « aucun contenu » si vide. */
function kindCounts(kinds: string[]): string {
  const counts = new Map<string, number>();
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  const parts = ITEM_CONTENT_KIND_DEFS.filter((def) => counts.get(def.id))
    .map((def) => { const n = counts.get(def.id)!; return `${n} ${n > 1 ? def.lowerPlural : def.lower}`; });
  return parts.length ? parts.join(' · ') : 'aucun contenu';
}

/** « tout diffusé » ou « description · 2 images · 1 fichier » / « sans description · aucun contenu ». */
export function agendaShareSummary(a: Row): string {
  if (a.shareDescription && a.hiddenContentIds.length === 0) return 'tout diffusé';
  return `${a.shareDescription ? 'description' : 'sans description'} · ${kindCounts(a.sharedContentKinds)}`;
}

/** Note du présentateur : « Montré avec l'élément suivant : 1 image », ou null si elle ne montre aucun contenu. */
export function noteShareSummary(a: Pick<LiveAgendaItem, 'presenterNote' | 'sharedContentKinds'>): string | null {
  if (!a.presenterNote || a.sharedContentKinds.length === 0) return null;
  return `Montré avec l'élément suivant : ${kindCounts(a.sharedContentKinds)}`;
}

/** Résumé utile : diffusion partielle, ou plusieurs lignes du même item (versions). */
export const showShareSummary = (a: Row, all: Row[]) =>
  !a.presenterNote && (!a.shareDescription || a.hiddenContentIds.length > 0 || all.filter((b) => b.sourceItemId === a.sourceItemId).length > 1);

type ShareRow = Pick<LiveAgendaItem, 'shareDescription' | 'hiddenContentIds' | 'presenterNote' | 'noteSharedContentIds'>;

/** Sort d'un contenu de l'élément source à l'affichage de la ligne. Note du présentateur : jamais diffusée, ses
 *  contenus cochés sont montrés avec l'élément suivant. */
export function contentShare(a: ShareRow, contentId: string): 'shared' | 'reserved' | 'withNext' {
  if (a.presenterNote) return (a.noteSharedContentIds ?? []).includes(contentId) ? 'withNext' : 'reserved';
  return isContentHidden(a.hiddenContentIds, contentId) ? 'reserved' : 'shared';
}

/** La description de l'élément source est-elle diffusée ? (jamais pour une note) */
export const descriptionShared = (a: ShareRow) => !a.presenterNote && a.shareDescription;
