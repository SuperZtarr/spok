/*
 * AgendaShareDialog — « Diffuser » d'une ligne de préparation (demande Thomas 2026-12-05 : réserver la description
 * d'un élément, partager ses images). Choisit ce que la copie reprendra quand la ligne sera affichée : la description
 * (case) et chaque contenu (case avec vignette). Ce qui est décoché N'EST PAS COPIÉ dans l'espace de séance : aucun
 * participant ne peut le lire, ni dans la fenêtre, ni dans la fiche de la copie. La description réservée reste visible
 * de l'animateur et des présentateurs dans la fenêtre en direct (encadré « Réservé au présentateur »).
 * Props : sessionId, row (ligne : réglage actuel shareDescription / hiddenContentIds), onSave (live.setAgendaShare),
 * onClose. Élément source lu par GET …/agenda/:agendaId/source (auteur de la ligne ou animateur).
 * Une ligne déjà présentée : le réglage s'appliquera au prochain affichage (nouvelle copie).
 * Case « Note du présentateur » en tête (2026-12-05) : la ligne n'est jamais affichée ni copiée ; sa description n'est
 * jamais montrée (case désactivée) et les cases de contenus deviennent « montrés avec l'élément suivant »
 * (noteSharedContentIds, aucun par défaut — demande Thomas : garder le texte, partager une image). Sert aussi à
 * marquer après coup une ligne ajoutée depuis le menu d'un élément.
 * Texte d'aide : hints.agendaShare et addAgendaPresenterNote de live-window.help.ts.
 * Zones confidentielles en rouge clair (CONFIDENTIAL_STYLE, liveStyles.ts — 2026-12-05).
 * Ligne « Tout verrouiller » (2026-12-06) : hiddenContentIds = [ALL_CONTENTS_HIDDEN] — tous les contenus apparaissent
 * réservés ; le marqueur est gardé tant qu'aucun contenu n'est coché (il couvre aussi les contenus ajoutés plus tard),
 * remplacé par la liste explicite dès qu'on en diffuse un.
 * Prop queue (2026-12-13, AgendaShareQueue) : fenêtre ouverte juste après un ajout — « Annuler » devient « Passer »
 * (la ligne garde le réglage de l'ajout), et pour plusieurs lignes le titre porte « n / total » et « Tout passer »
 * arrête la série.
 */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { ALL_CONTENTS_HIDDEN, isContentHidden, type LiveAgendaItem } from '@spok/shared';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { liveSessionsApi } from '../../lib/api';
import { sanitizeHtml } from '../../lib/sanitizeHtml';
import { KIND_LABELS } from '../contents/ItemContentsSection';
import { PAGE_HELP } from '../../help/pageHelp';
import { CONFIDENTIAL_STYLE } from './liveStyles';
import { contentLabel as labelOf, contentThumb as thumbOf } from './sourceContent';

export interface AgendaShare { shareDescription: boolean; hiddenContentIds: string[]; presenterNote: boolean; noteSharedContentIds: string[] }

interface Props {
  sessionId: string;
  row: LiveAgendaItem;
  onSave: (share: AgendaShare) => Promise<void>;
  onClose: () => void;
  /** Ouverte juste après un ajout (AgendaShareQueue) : position dans la série ; onSkipAll si plusieurs lignes */
  queue?: { position: number; total: number; onSkipAll?: () => void };
}

export function AgendaShareDialog({ sessionId, row, onSave, onClose, queue }: Props) {
  const { data: source, isLoading, error } = useQuery({
    queryKey: ['live-agenda-source', sessionId, row.id],
    queryFn: () => liveSessionsApi.agendaSource(sessionId, row.id),
  });
  const [shareDescription, setShareDescription] = useState(row.shareDescription);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(row.hiddenContentIds));
  // Note du présentateur : rien n'est diffusé, les autres choix sont désactivés
  const [presenterNote, setPresenterNote] = useState(row.presenterNote);
  // Note : contenus montrés avec l'élément suivant (aucun par défaut)
  const [noteShown, setNoteShown] = useState<Set<string>>(() => new Set(row.noteSharedContentIds ?? []));
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => {
    setShareDescription(row.shareDescription); setHidden(new Set(row.hiddenContentIds)); setPresenterNote(row.presenterNote);
    setNoteShown(new Set(row.noteSharedContentIds ?? []));
  }, [row.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const contents = source?.contents ?? [];
  // Une case de contenu = « diffusé » (ligne normale) ou « montré avec l'élément suivant » (note)
  const isShared = (id: string) => (presenterNote ? noteShown.has(id) : !isContentHidden([...hidden], id));
  const toggle = (id: string, shared: boolean) => {
    if (presenterNote) {
      setNoteShown((prev) => { const next = new Set(prev); if (shared) next.add(id); else next.delete(id); return next; });
    } else {
      setHidden((prev) => {
        // « * » (tout verrouillé) : diffuser un contenu = liste explicite de tous les autres
        const next = prev.has(ALL_CONTENTS_HIDDEN) ? new Set(contents.map((c) => c.id)) : new Set(prev);
        if (shared) next.delete(id); else next.add(id);
        return next;
      });
    }
  };
  const setAll = (shared: boolean) => {
    const all = new Set(contents.map((c) => c.id));
    if (presenterNote) setNoteShown(shared ? all : new Set());
    else setHidden(shared ? new Set() : new Set([ALL_CONTENTS_HIDDEN]));
  };
  const sharedCount = contents.filter((c) => isShared(c.id)).length;
  const save = async () => {
    setBusy(true);
    setSaveError(null);
    try {
      // Ne garder que les contenus qui existent encore dans la source
      const existing = new Set(contents.map((c) => c.id));
      await onSave({
        shareDescription, presenterNote,
        hiddenContentIds: hidden.has(ALL_CONTENTS_HIDDEN) ? [ALL_CONTENTS_HIDDEN] : [...hidden].filter((id) => existing.has(id)),
        noteSharedContentIds: [...noteShown].filter((id) => existing.has(id)),
      });
      onClose();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Enregistrement impossible');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Diffuser « ${row.title} »${queue && queue.total > 1 ? ` (${queue.position} / ${queue.total})` : ''}`} size="default" devName="AgendaShareDialog">
      <p className="text-xs text-muted-foreground mb-3">{PAGE_HELP['live-window'].hints?.agendaShare}</p>
      {isLoading && <p className="text-sm text-muted-foreground">Chargement…</p>}
      {error && <p className="text-sm text-red-600">{error instanceof Error ? error.message : 'Élément source illisible'}</p>}
      <label className={`mb-3 flex items-start gap-2 p-2 text-sm ${CONFIDENTIAL_STYLE.box}`}>
        <input type="checkbox" className="mt-0.5" checked={presenterNote} onChange={(e) => setPresenterNote(e.target.checked)} aria-label="Note du présentateur" />
        <span>
          <span className="inline-flex items-center gap-1 font-medium"><Lock className="h-3.5 w-3.5" /> Note du présentateur</span>
          <span className="block text-xs text-muted-foreground">{PAGE_HELP['live-window'].hints?.addAgendaPresenterNote}</span>
        </span>
      </label>
      {source && (
        <div className="space-y-4">
          <label className={`flex items-start gap-2 text-sm ${presenterNote ? 'opacity-60' : ''}`}>
            <input type="checkbox" className="mt-1" checked={!presenterNote && shareDescription} disabled={presenterNote || !source.description}
              onChange={(e) => setShareDescription(e.target.checked)} aria-label="Diffuser la description" />
            <span className="min-w-0 flex-1">
              <span className="font-medium">Description</span>
              {!source.description && <span className="text-muted-foreground"> — aucune</span>}
              {source.description && presenterNote && <span className="ml-1 text-xs text-muted-foreground">(note : jamais montrée, pour vous seul)</span>}
              {source.description && !presenterNote && !shareDescription && <span className="ml-1 text-xs text-muted-foreground">(réservée au présentateur)</span>}
              {source.description && (
                <span className="mt-1 block max-h-24 overflow-hidden rounded border bg-muted/30 p-2 text-xs prose prose-xs dark:prose-invert max-w-none"
                  dangerouslySetInnerHTML={{ __html: sanitizeHtml(source.description) }} />
              )}
            </span>
          </label>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">
              {presenterNote ? 'Contenus montrés avec l\'élément suivant' : 'Contenus'}
              {contents.length > 0 && <span className="text-muted-foreground font-normal"> ({sharedCount}/{contents.length} {presenterNote ? 'montrés' : 'diffusés'})</span>}
            </p>
            {presenterNote && contents.length > 0 && <p className="text-xs text-muted-foreground">{PAGE_HELP['live-window'].hints?.noteSharedContents}</p>}
            {contents.length === 0 && <p className="text-xs text-muted-foreground">Aucun contenu.</p>}
            {contents.length > 1 && (
              <div className="flex gap-3 text-xs">
                <button type="button" className="text-primary hover:underline" onClick={() => setAll(true)}>{presenterNote ? 'Tout montrer' : 'Tout diffuser'}</button>
                <button type="button" className="text-primary hover:underline" onClick={() => setAll(false)}>{presenterNote ? 'Ne rien montrer' : 'Ne rien diffuser'}</button>
              </div>
            )}
            <ul className="flex flex-wrap gap-2">
              {contents.map((c) => {
                const thumb = thumbOf(c);
                const shared = isShared(c.id);
                return (
                  <li key={c.id}>
                    <label className={`flex w-28 cursor-pointer flex-col overflow-hidden rounded border text-xs ${shared ? 'border-primary' : 'opacity-50'}`}>
                      <span className="flex h-20 items-center justify-center bg-muted/40">
                        {thumb ? <img src={thumb} alt="" className="h-full w-full object-cover" /> : <span className="text-muted-foreground">{KIND_LABELS[c.kind as keyof typeof KIND_LABELS] ?? c.kind}</span>}
                      </span>
                      <span className="flex items-center gap-1 px-1.5 py-1">
                        <input type="checkbox" checked={shared} onChange={(e) => toggle(c.id, e.target.checked)} aria-label={`${presenterNote ? 'Montrer' : 'Diffuser'} ${labelOf(c)}`} />
                        <span className="truncate" title={labelOf(c) ?? ''}>{labelOf(c)}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
      {saveError && <p className="mt-2 text-xs text-red-600">{saveError}</p>}
      <div className="mt-4 flex justify-end gap-2">
        {queue?.onSkipAll && <Button type="button" variant="bordered" className="mr-auto" onClick={queue.onSkipAll}>Tout passer</Button>}
        <Button type="button" variant="bordered" onClick={onClose}>{queue ? 'Passer' : 'Annuler'}</Button>
        <Button type="button" disabled={busy || !source} onClick={save}>Enregistrer</Button>
      </div>
    </Modal>
  );
}
