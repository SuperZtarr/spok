/*
 * PresenterNoteDialog — « Voir » d'une note du présentateur dans la préparation (2026-12-05) : affiche, pour soi seul,
 * l'item d'introduction (description, contenus) lu par GET …/agenda/:agendaId/source (auteur de la ligne ou
 * animateur — l'API refuse les autres). Rien n'est affiché en séance ni copié.
 * Props : sessionId, row (ligne presenterNote), onClose.
 */
import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import type { LiveAgendaItem } from '@spok/shared';
import { Modal } from '../ui/Modal';
import { liveSessionsApi } from '../../lib/api';
import { SourceView } from './SourceView';

export function PresenterNoteDialog({ sessionId, row, onClose }: { sessionId: string; row: LiveAgendaItem; onClose: () => void }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['live-agenda-source', sessionId, row.id],
    queryFn: () => liveSessionsApi.agendaSource(sessionId, row.id),
  });
  return (
    <Modal isOpen onClose={onClose} title={row.title} devName="PresenterNoteDialog">
      <p className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
        <Lock className="h-3 w-3" /> Note du présentateur — vue par vous seul, jamais diffusée
      </p>
      {isLoading && <p className="text-sm text-muted-foreground">Chargement…</p>}
      {error && <p className="text-sm text-red-600">{error instanceof Error ? error.message : 'Note illisible'}</p>}
      {data && <SourceView description={data.description} contents={data.contents} />}
    </Modal>
  );
}
