/*
 * lockAll — préférence « Tout verrouiller » (demande Thomas 2026-12-06 : tout réserver à la préparation, puis choisir
 * en direct ce qu'on diffuse ; remplace « Réserver les descriptions »). Mémorisée par navigateur (localStorage).
 * Cochée : toute ligne ajoutée à une préparation (« Préparer la séance », « Ajouter à la préparation », menu d'un
 * élément) arrive sans description ni contenu diffusés (API lockAll → shareDescription false, hiddenContentIds ['*']) ;
 * l'œil de la ligne règle encore la diffusion au cas par cas, et l'encadré réservé de la fenêtre en direct publie
 * pièce par pièce. Usage : lockAllOnAdd() dans les appels d'ajout ; useLockAll() pour la case.
 * Ne pas lire la clé localStorage ailleurs.
 */
import { useState } from 'react';

const KEY = 'spok-live-lock-all';

/** Valeur envoyée à l'API (lockAll) pour une ligne ajoutée. */
export const lockAllOnAdd = (): boolean => {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
};

/** Case « Tout verrouiller » : état + enregistrement. */
export function useLockAll(): [boolean, (v: boolean) => void] {
  const [value, setValue] = useState(lockAllOnAdd);
  const set = (v: boolean) => {
    setValue(v);
    try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* stockage indisponible : réglage pour la page seulement */ }
  };
  return [value, set];
}
