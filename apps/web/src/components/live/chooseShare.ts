/*
 * chooseShare — préférence « Choisir ce qui est diffusé à chaque ajout » (demande Thomas 2026-12-13 : en direct, les
 * éléments ajoutés depuis le menu d'un élément ou par l'arbre à cocher n'ouvraient pas la fenêtre Diffuser ; seule la
 * recherche le faisait). Mémorisée par navigateur (localStorage), cochée par défaut, même modèle que lockAll.ts.
 * Cochée : après tout ajout à la préparation (recherche, arbre à cocher, menu ou fiche d'un élément, avec ou sans
 * sous-éléments), la fenêtre Diffuser (AgendaShareDialog) s'ouvre sur chaque ligne créée, l'une après l'autre
 * (AgendaShareQueue). Les notes du présentateur sont exclues (jamais diffusées).
 * Usage : useChooseShare() pour la case ; queueShareOfNewRows(sessionId, avant, après) après un ajout hors de la
 * fenêtre d'ajout — pose la file dans useActiveLiveSessionStore, rendue par LiveSessionHost.
 * Ne pas lire la clé localStorage ailleurs.
 */
import { useState } from 'react';
import type { LiveAgendaItem } from '@spok/shared';
import { useActiveLiveSessionStore } from '../../stores/activeLiveSession';

const KEY = 'spok-live-choose-share';

/** La fenêtre Diffuser doit-elle s'ouvrir après un ajout ? (défaut : oui) */
export const chooseShareOnAdd = (): boolean => {
  try { return localStorage.getItem(KEY) !== '0'; } catch { return true; }
};

/** Case « Choisir ce qui est diffusé » : état + enregistrement. */
export function useChooseShare(): [boolean, (v: boolean) => void] {
  const [value, setValue] = useState(chooseShareOnAdd);
  const set = (v: boolean) => {
    setValue(v);
    try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* stockage indisponible : réglage pour la page seulement */ }
  };
  return [value, set];
}

/** Lignes créées par un ajout, dans l'ordre de la préparation, hors notes du présentateur. */
export function newAgendaRowIds(before: readonly LiveAgendaItem[], after: readonly LiveAgendaItem[]): string[] {
  const known = new Set(before.map((a) => a.id));
  return after.filter((a) => !known.has(a.id) && !a.presenterNote).map((a) => a.id);
}

/** Après un ajout : ouvre la fenêtre Diffuser sur les lignes créées, si la préférence le demande. */
export function queueShareOfNewRows(sessionId: string, before: readonly LiveAgendaItem[], after: readonly LiveAgendaItem[]) {
  if (!chooseShareOnAdd()) return;
  const rowIds = newAgendaRowIds(before, after);
  if (rowIds.length) useActiveLiveSessionStore.getState().setShareQueue({ sessionId, rowIds });
}
