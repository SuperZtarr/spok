/*
 * AgendaShareDialog — « Diffuser » d'une ligne de préparation (demande Thomas 2026-12-05 : réserver la description
 * d'un élément, partager ses images). Choisit ce que la copie reprendra quand la ligne sera affichée : la description
 * (case) et chaque contenu (case avec vignette). Ce qui est décoché N'EST PAS COPIÉ dans l'espace de séance : aucun
 * participant ne peut le lire, ni dans la fenêtre, ni dans la fiche de la copie. La description réservée reste visible
 * de l'animateur et des présentateurs dans la fenêtre en direct (encadré « Réservé au présentateur »).
 * Props : sessionId, row (ligne : réglage actuel shareDescription / hiddenContentIds), onSave (live.setAgendaShare),
 * onClose. Élément source lu par GET …/agenda/:agendaId/source (auteur de la ligne ou animateur).
 * Une ligne déjà présentée : le réglage s'appliquera au prochain affichage (nouvelle copie).
 * Case « Note du présentateur » en tête (2026-12-05) : la ligne n'est jamais affichée ni copiée ; les autres choix
 * sont alors désactivés. Sert aussi à marquer après coup une ligne ajoutée depuis le menu d'un élément.
 * Texte d'aide : hints.agendaShare et addAgendaPresenterNote de live-window.help.ts.
 */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import type { LiveAgendaItem, LiveAgendaSource } from '@spok/shared';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { liveSessionsApi } from '../../lib/api';
import { isSafeUrl, sanitizeHtml } from '../../lib/sanitizeHtml';
import { KIND_LABELS } from '../contents/ItemContentsSection';
import { PAGE_HELP } from '../../help/pageHelp';

interface Props {
  sessionId: string;
  row: LiveAgendaItem;
  onSave: (share: { shareDescription: boolean; hiddenContentIds: string[]; presenterNote: boolean }) => Promise<void>;
  onClose: () => void;
}

type SourceContent = LiveAgendaSource['contents'][number];

/** Vignette d'un contenu source : l'image, l'aperçu d'un schéma, d'un fichier ou d'un lien. */
const thumbOf = (c: SourceContent) => {
  const u = c.kind === 'IMAGE' || c.kind === 'DIAGRAM' ? c.url ?? c.previewUrl : c.previewUrl;
  return u && isSafeUrl(u) ? u : null;
};
const labelOf = (c: SourceContent) => c.name?.trim() || c.value || (c.kind === 'LINK' ? c.url : null) || KIND_LABELS[c.kind as keyof typeof KIND_LABELS] || c.kind;

export function AgendaShareDialog({ sessionId, row, onSave, onClose }: Props) {
  const { data: source, isLoading, error } = useQuery({
    queryKey: ['live-agenda-source', sessionId, row.id],
    queryFn: () => liveSessionsApi.agendaSource(sessionId, row.id),
  });
  const [shareDescription, setShareDescription] = useState(row.shareDescription);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(row.hiddenContentIds));
  // Note du présentateur : rien n'est diffusé, les autres choix sont désactivés
  const [presenterNote, setPresenterNote] = useState(row.presenterNote);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => { setShareDescription(row.shareDescription); setHidden(new Set(row.hiddenContentIds)); setPresenterNote(row.presenterNote); }, [row.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string, shared: boolean) => setHidden((prev) => {
    const next = new Set(prev);
    if (shared) next.delete(id); else next.add(id);
    return next;
  });
  const contents = source?.contents ?? [];
  const save = async () => {
    setBusy(true);
    setSaveError(null);
    try {
      // Ne garder que les contenus qui existent encore dans la source
      const existing = new Set(contents.map((c) => c.id));
      await onSave({ shareDescription, hiddenContentIds: [...hidden].filter((id) => existing.has(id)), presenterNote });
      onClose();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Enregistrement impossible');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Diffuser « ${row.title} »`} size="default" devName="AgendaShareDialog">
      <p className="text-xs text-muted-foreground mb-3">{PAGE_HELP['live-window'].hints?.agendaShare}</p>
      {isLoading && <p className="text-sm text-muted-foreground">Chargement…</p>}
      {error && <p className="text-sm text-red-600">{error instanceof Error ? error.message : 'Élément source illisible'}</p>}
      <label className="mb-3 flex items-start gap-2 rounded border border-dashed border-border bg-muted/40 p-2 text-sm">
        <input type="checkbox" className="mt-0.5" checked={presenterNote} onChange={(e) => setPresenterNote(e.target.checked)} aria-label="Note du présentateur" />
        <span>
          <span className="inline-flex items-center gap-1 font-medium"><Lock className="h-3.5 w-3.5" /> Note du présentateur</span>
          <span className="block text-xs text-muted-foreground">{PAGE_HELP['live-window'].hints?.addAgendaPresenterNote}</span>
        </span>
      </label>
      {source && (
        <fieldset disabled={presenterNote} className={`space-y-4 ${presenterNote ? 'opacity-50' : ''}`}>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={shareDescription} disabled={!source.description}
              onChange={(e) => setShareDescription(e.target.checked)} aria-label="Diffuser la description" />
            <span className="min-w-0 flex-1">
              <span className="font-medium">Description</span>
              {!source.description && <span className="text-muted-foreground"> — aucune</span>}
              {source.description && !shareDescription && <span className="ml-1 text-xs text-muted-foreground">(réservée au présentateur)</span>}
              {source.description && (
                <span className="mt-1 block max-h-24 overflow-hidden rounded border bg-muted/30 p-2 text-xs prose prose-xs dark:prose-invert max-w-none"
                  dangerouslySetInnerHTML={{ __html: sanitizeHtml(source.description) }} />
              )}
            </span>
          </label>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Contenus {contents.length > 0 && <span className="text-muted-foreground font-normal">({contents.length - contents.filter((c) => hidden.has(c.id)).length}/{contents.length} diffusés)</span>}</p>
            {contents.length === 0 && <p className="text-xs text-muted-foreground">Aucun contenu.</p>}
            {contents.length > 1 && (
              <div className="flex gap-3 text-xs">
                <button type="button" className="text-primary hover:underline" onClick={() => setHidden(new Set())}>Tout diffuser</button>
                <button type="button" className="text-primary hover:underline" onClick={() => setHidden(new Set(contents.map((c) => c.id)))}>Ne rien diffuser</button>
              </div>
            )}
            <ul className="flex flex-wrap gap-2">
              {contents.map((c) => {
                const thumb = thumbOf(c);
                const shared = !hidden.has(c.id);
                return (
                  <li key={c.id}>
                    <label className={`flex w-28 cursor-pointer flex-col overflow-hidden rounded border text-xs ${shared ? 'border-primary' : 'opacity-50'}`}>
                      <span className="flex h-20 items-center justify-center bg-muted/40">
                        {thumb ? <img src={thumb} alt="" className="h-full w-full object-cover" /> : <span className="text-muted-foreground">{KIND_LABELS[c.kind as keyof typeof KIND_LABELS] ?? c.kind}</span>}
                      </span>
                      <span className="flex items-center gap-1 px-1.5 py-1">
                        <input type="checkbox" checked={shared} onChange={(e) => toggle(c.id, e.target.checked)} aria-label={`Diffuser ${labelOf(c)}`} />
                        <span className="truncate" title={labelOf(c) ?? ''}>{labelOf(c)}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        </fieldset>
      )}
      {saveError && <p className="mt-2 text-xs text-red-600">{saveError}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="bordered" onClick={onClose}>Annuler</Button>
        <Button type="button" disabled={busy || !source} onClick={save}>Enregistrer</Button>
      </div>
    </Modal>
  );
}
