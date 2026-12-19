/*
 * AgendaRowContents — onglet « Élément » de la régie (LiveRegiePage) : tout ce que contient la carte choisie, et le choix
 * de ce qui est diffusé, composant par composant (refonte 2026-12-19 : remplace l'aperçu, l'œil et l'encadré réservé).
 * Regarder n'envoie rien à l'écran. Chaque composant (description, puis chaque contenu) montre son état et UN bouton
 * (partState.ts) ; images dans leurs vraies couleurs, jamais estompées (demande Thomas : les reconnaître).
 * « Tout diffuser » : tout ce qui ne l'est pas encore, en une fois. « Projeter » suit le mode (titre seul / tout sauf gardé).
 * En tête (2026-12-19, cartes allégées) : espace d'origine, présentateur, heure de présentation, « Retirer de la
 * préparation » (onRemove ; jamais la copie déjà présentée). Images plus grandes quand la colonne est élargie (RegieSplitter).
 * Données : GET …/agenda/:agendaId/source, réservé à l'auteur de la ligne et à l'animateur — l'appelant ne rend ce
 * composant que pour eux. L'état des composants vient de la ligne (row), tenue à jour par le flux de la séance.
 * Props : sessionId, row, mode, onScreen (la carte est à l'écran), isLive, onDisplay (Projeter), onParts (diffuser /
 * garder des composants ; erreurs traitées par l'appelant), readOnly (séance terminée : consultation).
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Play, X } from 'lucide-react';
import { DESCRIPTION_PART, sourceParts, type LiveAgendaItem, type LiveDiffusionMode } from '@spok/shared';
import { liveSessionsApi } from '../../lib/api';
import { safeHref, sanitizeHtml } from '../../lib/sanitizeHtml';
import { contentLabel, contentThumb } from './sourceContent';
import { PART_STATES, canDiffuse, partAction, partState } from './partState';
import { LIVE_ACTION_CLASS, LIVE_PANEL_CLASS } from './liveStyles';
import { LIVE_LABELS, LIVE_MODES, presentedAtLabel } from './liveLabels';

interface Props {
  sessionId: string;
  row: LiveAgendaItem;
  mode: LiveDiffusionMode;
  onScreen: boolean;
  isLive: boolean;
  readOnly: boolean;
  onDisplay: () => Promise<unknown>;
  onRemove: () => Promise<unknown>;
  onParts: (parts: string[], diffuse: boolean) => Promise<unknown>;
}

export function AgendaRowContents({ sessionId, row, mode, onScreen, isLive, readOnly, onDisplay, onRemove, onParts }: Props) {
  const { data: source, isLoading, error } = useQuery({
    queryKey: ['live-agenda-source', sessionId, row.id],
    queryFn: () => liveSessionsApi.agendaSource(sessionId, row.id),
  });
  // Un envoi à la fois : un double clic ne doit pas diffuser puis retirer
  const [busy, setBusy] = useState(false);
  const send = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  const parts = sourceParts(source ?? {});
  const stateOf = (part: string) => partState(part, row, mode, onScreen);
  const missing = parts.filter((p) => PART_STATES[stateOf(p)].diffuse);
  const diffusable = canDiffuse(mode, onScreen, isLive);
  const notYet = diffusable ? undefined : 'Possible une fois la séance démarrée';

  const footer = (part: string) => {
    const state = stateOf(part);
    const def = PART_STATES[state];
    return (
      <div className="flex items-center gap-2 border-t border-border px-2 py-1.5">
        <span className={`inline-flex flex-1 items-center gap-1 text-xs font-medium ${def.text}`}>
          {row.diffusedParts.includes(part) && <Check className="h-3.5 w-3.5" aria-hidden />}{def.label}
        </span>
        {!readOnly && (
          <button type="button" className={def.diffuse ? LIVE_ACTION_CLASS : LIVE_PANEL_CLASS} disabled={busy || (def.diffuse && !diffusable)}
            title={def.diffuse ? notYet : undefined} onClick={() => send(() => onParts([part], def.diffuse))}>
            {partAction(state, mode)}
          </button>
        )}
      </div>
    );
  };

  return (
    <div data-testid="agenda-row-contents" className="space-y-3">
      <div>
        <p className="font-semibold">{row.title}</p>
        <p className="text-xs text-muted-foreground">
          {row.sourceSpaceName ?? 'Espace indisponible'} · {row.presenter.name}{row.presentedAt && ` · ${presentedAtLabel(row.presentedAt)}`}
        </p>
      </div>
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          {isLive && (
            <button type="button" className={LIVE_ACTION_CLASS} disabled={busy} title={LIVE_MODES[mode].project} onClick={() => send(onDisplay)}>
              <Play className="h-3 w-3" /> {onScreen ? LIVE_LABELS.projectAgain : LIVE_LABELS.project}
            </button>
          )}
          {missing.length > 1 && (
            <button type="button" className={LIVE_PANEL_CLASS} disabled={busy || !diffusable} title={notYet} onClick={() => send(() => onParts(missing, true))}>
              {LIVE_LABELS.diffuseAll}
            </button>
          )}
          <button type="button" className={LIVE_PANEL_CLASS} disabled={busy} onClick={() => send(onRemove)}>
            <X className="h-3 w-3" /> Retirer de la préparation
          </button>
        </div>
      )}
      {isLoading && <p className="text-sm text-muted-foreground">Chargement…</p>}
      {error && <p className="text-sm text-red-600">{error instanceof Error ? error.message : 'Élément source illisible'}</p>}
      {source && parts.length === 0 && <p className="text-sm text-muted-foreground">Ni description ni contenu : seul le titre sera montré.</p>}
      {source?.description && (
        <section data-testid="live-part" className={`overflow-hidden rounded border-2 ${PART_STATES[stateOf(DESCRIPTION_PART)].frame}`}>
          <div className="prose prose-sm dark:prose-invert max-w-none max-h-80 overflow-auto p-2 text-foreground" dangerouslySetInnerHTML={{ __html: sanitizeHtml(source.description) }} />
          {footer(DESCRIPTION_PART)}
        </section>
      )}
      {(source?.contents ?? []).map((c) => {
        const thumb = contentThumb(c);
        const href = safeHref(c.url ?? undefined);
        const label = contentLabel(c);
        const body = (
          <>
            {thumb && <img src={thumb} alt={label ?? ''} loading="lazy" className="max-h-[60vh] w-full object-contain" />}
            {(!thumb || c.name) && <span className="block truncate px-2 py-1 text-xs" title={label ?? ''}>{label}</span>}
          </>
        );
        return (
          <section key={c.id} data-testid="live-part" className={`overflow-hidden rounded border-2 ${PART_STATES[stateOf(c.id)].frame}`}>
            {href ? <a href={href} target="_blank" rel="noopener noreferrer" title="Ouvrir en grand, pour vous seul">{body}</a> : body}
            {footer(c.id)}
          </section>
        );
      })}
    </div>
  );
}
