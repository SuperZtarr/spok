/*
 * Hook : raccourci Ctrl+S / Cmd+S des formulaires d'édition (fiche, réglages, admin).
 * Params : enabled (quelque chose à enregistrer et aucun enregistrement en cours), onSave (enregistrement),
 * active (formulaire affiché — à passer par un composant monté même fermé, ex. ItemEditModal : isOpen).
 * Règle (2026-12-02) : tant que le formulaire est affiché, le raccourci est TOUJOURS capté (preventDefault) — sinon,
 * sans modification, le navigateur propose d'enregistrer la page web ; onSave n'est appelé que si enabled.
 * Ne monter qu'au plus un formulaire actif à la fois qui l'utilise (écoute sur window).
 */
import { useEffect, useRef } from 'react';

export function useCtrlS(enabled: boolean, onSave: () => void, active = true) {
  // Valeurs lues au moment de la frappe : l'écoute reste posée sans dépendre des rendus
  const latest = useRef({ enabled, onSave });
  latest.current = { enabled, onSave };
  useEffect(() => {
    if (!active) return;
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (latest.current.enabled) latest.current.onSave();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [active]);
}
