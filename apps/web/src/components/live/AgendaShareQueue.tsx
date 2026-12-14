/*
 * AgendaShareQueue — fenêtre Diffuser enchaînée sur plusieurs lignes de préparation qui viennent d'être ajoutées
 * (demande Thomas 2026-12-13, préférence chooseShare.ts). Montre AgendaShareDialog pour chaque ligne, l'une après
 * l'autre, avec « n / total » ; « Passer » garde le réglage de la ligne (celui de l'ajout), « Tout passer » arrête la série.
 * Props : sessionId, agenda (préparation à jour, pour relire chaque ligne), rowIds (lignes à régler, dans l'ordre),
 * onSave(rowId, réglage) (live.setAgendaShare), onDone (file terminée ou abandonnée).
 * Rendu par LiveSessionHost (ajout depuis le menu ou la fiche d'un élément, ajout par l'arbre à cocher) et par
 * AddAgendaItemsDialog (ajout par la recherche, la fenêtre d'ajout restant ouverte). Une ligne retirée entre-temps
 * est sautée.
 */
import { useEffect, useState } from 'react';
import type { LiveAgendaItem } from '@spok/shared';
import { AgendaShareDialog, type AgendaShare } from './AgendaShareDialog';

interface Props {
  sessionId: string;
  agenda: readonly LiveAgendaItem[];
  rowIds: readonly string[];
  onSave: (rowId: string, share: AgendaShare) => Promise<void>;
  onDone: () => void;
}

export function AgendaShareQueue({ sessionId, agenda, rowIds, onSave, onDone }: Props) {
  const [index, setIndex] = useState(0);
  // Nouvelle file : on repart de la première ligne
  useEffect(() => { setIndex(0); }, [rowIds]);
  const rowId = rowIds[index];
  const row = agenda.find((a) => a.id === rowId);
  useEffect(() => {
    if (index >= rowIds.length) onDone();
    else if (!row) setIndex((i) => i + 1); // ligne retirée entre-temps
  }, [index, rowIds.length, row, onDone]);
  if (!row) return null;

  return (
    <AgendaShareDialog
      sessionId={sessionId}
      row={row}
      onSave={(share) => onSave(row.id, share)}
      onClose={() => setIndex((i) => i + 1)}
      queue={rowIds.length > 1 ? { position: index + 1, total: rowIds.length, onSkipAll: onDone } : { position: 1, total: 1 }}
    />
  );
}
