/* Hook : Escape ne ferme que la couche ouverte en dernier (modale, visionneuse d'image, diaporama, formulaire en ligne…).
 * Raison d'être : chaque modale écoutait Escape sur tout le document — une image ouverte depuis la fiche d'un élément,
 * ou une modale empilée sur une autre, faisait fermer aussi la fiche dessous.
 * Fonctionnement : une pile commune à toute l'appli et un seul écouteur sur document ; Escape appelle la couche du
 * sommet, et elle seule. Une couche s'empile quand `active` passe à vrai (ou au montage), se retire à l'inverse.
 * Params : onEscape (fermer / annuler la couche), active (la couche est ouverte).
 * Règles : à utiliser pour tout ce qui s'ouvre par-dessus autre chose et se ferme par Escape. Ne pas ajouter un
 * écouteur keydown Escape sur document/window à côté : il fermerait la couche dessous en même temps.
 * Les composants qui arrêtent eux-mêmes la propagation d'Escape (menus, champs en cours de saisie) restent prioritaires.
 * Règle de gestion : escape-layer (lib/businessRules.ts). */
import { useEffect, useRef } from 'react';

type Layer = { current: () => void };
const stack: Layer[] = [];

function onKeyDown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || stack.length === 0) return;
  e.preventDefault();
  stack[stack.length - 1].current();
}

export function useEscapeLayer(onEscape: () => void, active = true) {
  const layer = useRef<() => void>(onEscape);
  layer.current = onEscape;

  useEffect(() => {
    if (!active) return;
    if (stack.length === 0) document.addEventListener('keydown', onKeyDown);
    stack.push(layer);
    return () => {
      const i = stack.lastIndexOf(layer);
      if (i >= 0) stack.splice(i, 1);
      if (stack.length === 0) document.removeEventListener('keydown', onKeyDown);
    };
  }, [active]);
}
