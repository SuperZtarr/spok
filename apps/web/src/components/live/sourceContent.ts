/*
 * sourceContent — vignette et libellé d'un contenu d'un élément SOURCE de séance (2026-12-06 : source unique, avant
 * recopiée dans SourceView et AgendaShareDialog ; aussi utilisée par l'encadré réservé PrivateNotes).
 * contentThumb : l'image, l'aperçu d'un schéma, d'un fichier ou d'un lien (adresse filtrée par isSafeUrl), sinon null.
 * contentLabel : nom, valeur (coordonnée), adresse d'un lien, sinon libellé de la sorte (KIND_LABELS).
 * Données réservées à l'animateur / aux présentateurs : ne pas les rendre pour un participant.
 */
import type { LiveAgendaSource } from '@spok/shared';
import { isSafeUrl } from '../../lib/sanitizeHtml';
import { KIND_LABELS } from '../contents/ItemContentsSection';

export type SourceContent = LiveAgendaSource['contents'][number];

export const contentThumb = (c: SourceContent) => {
  const u = c.kind === 'IMAGE' || c.kind === 'DIAGRAM' ? c.url ?? c.previewUrl : c.previewUrl;
  return u && isSafeUrl(u) ? u : null;
};

export const contentLabel = (c: SourceContent) =>
  c.name?.trim() || c.value || (c.kind === 'LINK' ? c.url : null) || KIND_LABELS[c.kind as keyof typeof KIND_LABELS] || c.kind;
