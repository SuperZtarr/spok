/*
 * LiveCurrentContent — contenu de l'élément affiché en séance (« En cours ») : « présenté par », description nettoyée
 * (sanitizeHtml — règle user-html-sanitized), contenus de la copie (ItemContentsRead, comme la fiche en mode Afficher),
 * sous-éléments déjà présentés, question (QuestionPanel variant="live"). Le même pour tous : ce qui n'est pas diffusé se
 * voit et se diffuse dans la régie (AgendaRowContents, 2026-12-19).
 * Extrait de LiveWindow (2026-12-13) pour la vue participant (LiveParticipantPage, onglet casté sur une TV) : une seule
 * mise en page de l'élément présenté. Images diffusées sur toute la largeur (ItemContentsRead fill, 2026-12-15).
 * Props : state (déjà ramené au rôle participant pour la vue participant — participantView.ts), size ('window' :
 * fenêtre flottante ; 'screen' : grand écran, texte agrandi), participantPreview (question : pas de boutons d'issue,
 * même pour l'animateur). Rendu vide si rien n'est affiché : l'appelant gère l'attente.
 */
import type { LiveSessionState } from '@spok/shared';
import { QuestionPanel } from '../question/QuestionPanel';
import { sanitizeHtml } from '../../lib/sanitizeHtml';
import { ItemContentsRead } from '../contents/ItemContentsSection';

interface Props {
  state: LiveSessionState;
  size?: 'window' | 'screen';
  participantPreview?: boolean;
}

export function LiveCurrentContent({ state, size = 'window', participantPreview = false }: Props) {
  const current = state.current;
  if (!current) return null;
  const screen = size === 'screen';
  return (
    <>
      {screen
        ? <h1 className="text-4xl font-semibold mb-2">{current.item.title || 'Sans titre'}</h1>
        : null}
      <p className={`${screen ? 'text-lg mb-6' : 'text-xs mb-2'} text-muted-foreground`}>Présenté par {current.entry.user.name}</p>
      {current.item.description && (
        <div
          className={`prose ${screen ? 'prose-xl' : 'prose-sm'} dark:prose-invert max-w-none text-foreground`}
          dangerouslySetInnerHTML={{ __html: sanitizeHtml(current.item.description) }}
        />
      )}
      {/* Contenus de la copie (images, fichiers, liens, schémas, coordonnées) : même affichage que la fiche en mode Afficher */}
      {!!current.item.contents?.length && (
        <div className={`${screen ? 'mt-6' : 'mt-3'} cursor-default`} onClick={(e) => e.stopPropagation()}>
          <ItemContentsRead contents={current.item.contents} fill />
        </div>
      )}
      {current.children.length > 0 && (
        <ul className={`${screen ? 'mt-6 text-2xl space-y-2' : 'mt-3 text-sm space-y-1'} list-disc pl-5`}>
          {current.children.map((c) => <li key={c.id}>{c.title || 'Sans titre'}</li>)}
        </ul>
      )}
      {/* Question affichée : votes de tous, boutons d'issue pour l'animateur (l'API réserve l'issue à l'animateur) */}
      {current.item.type === 'QUESTION' && (
        <div data-help-zone="live-window:question" className={`${screen ? 'mt-6' : 'mt-3'} cursor-default`}>
          <QuestionPanel spaceId={state.session.spaceId} itemId={current.item.id} variant="live" participantPreview={participantPreview} />
        </div>
      )}
    </>
  );
}
