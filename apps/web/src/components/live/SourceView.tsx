/*
 * SourceView — lecture d'un élément SOURCE réservé au présentateur (2026-12-05) : description nettoyée (sanitizeHtml)
 * et contenus (images en vignettes, schémas et aperçus, autres contenus par leur nom ; clic = ouvrir dans un onglet).
 * Utilisé par l'encadré « Réservé au présentateur » (PrivateNotes : notes du présentateur) et la fenêtre « Voir » d'une
 * note (PresenterNoteDialog). Données fournies par l'API à l'animateur / à l'auteur de la ligne seulement : ne jamais
 * le rendre pour un participant. Adresses filtrées par isSafeUrl.
 */
import type { LiveAgendaSource } from '@spok/shared';
import { isSafeUrl, safeHref, sanitizeHtml } from '../../lib/sanitizeHtml';
import { KIND_LABELS } from '../contents/ItemContentsSection';

type SourceContent = LiveAgendaSource['contents'][number];

const imageOf = (c: SourceContent) => {
  const u = c.kind === 'IMAGE' || c.kind === 'DIAGRAM' ? c.url ?? c.previewUrl : c.previewUrl;
  return u && isSafeUrl(u) ? u : null;
};
const nameOf = (c: SourceContent) => c.name?.trim() || c.value || (c.kind === 'LINK' ? c.url : null) || KIND_LABELS[c.kind as keyof typeof KIND_LABELS] || c.kind;

export function SourceView({ description, contents }: LiveAgendaSource) {
  return (
    <div className="space-y-2">
      {description && (
        <div className="prose prose-sm dark:prose-invert max-w-none text-foreground" dangerouslySetInnerHTML={{ __html: sanitizeHtml(description) }} />
      )}
      {contents.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {contents.map((c) => {
            const img = imageOf(c);
            const href = safeHref(c.url ?? undefined);
            const body = img
              ? <img src={img} alt={nameOf(c) ?? ''} className="h-28 max-w-[14rem] rounded border object-cover" />
              : <span className="inline-block rounded border px-2 py-1 text-xs">{nameOf(c)}</span>;
            return <li key={c.id}>{href ? <a href={href} target="_blank" rel="noopener noreferrer" title={nameOf(c) ?? ''}>{body}</a> : body}</li>;
          })}
        </ul>
      )}
      {!description && contents.length === 0 && <p className="text-xs text-muted-foreground">Ni description ni contenu.</p>}
    </div>
  );
}
