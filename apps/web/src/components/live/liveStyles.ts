/*
 * Style des boutons de séance (décision Thomas 2026-10-28) : orange plein, pour les distinguer des actions d'espace
 * (bleues). Utilisé par « Séances » (ParentSessionsButton) et les boutons du bandeau (LiveSessionBar : Préparation,
 * Fil, Présenter, Présentateurs, Invités, Démarrer la séance, Terminer, Créer la suite) et le bouton des séances en
 * direct de l'en-tête (LiveSessionsButton).
 * Les boutons qui ouvrent un panneau (préparation, historique, Rechercher, présentateurs, invités) sont en gris neutre
 * (LIVE_PANEL_*, 2026-12-04), les actions (Séances, Démarrer, Terminer, Préparer la suite) en orange vif. *_ACTIVE : panneau ouvert.
 * Ne pas recopier ces classes ailleurs. Orange vif = orange-600 depuis le 2026-12-04 (blanc sur orange-500 : 2,8:1,
 * illisible ; orange-600 : 3,6:1 en gras).
 * LIVE_STATUS_STYLE (2026-12-05) : couleur d'un espace de séance par état, dans la barre latérale (Layout.tsx).
 * CONFIDENTIAL_STYLE (2026-12-05) : rouge clair du confidentiel. DIFFUSED_STYLE / ON_SCREEN_STYLE (2026-12-19) : vert de
 * ce qui est déjà diffusé, orange de ce qui est à l'écran. LIVE_MODE_STYLE : mode actif de la régie.
 */
import type { LiveDiffusionMode } from '@spok/shared';

export const LIVE_ACTION_CLASS =
  'inline-flex items-center gap-1 h-7 px-2.5 rounded text-xs font-semibold bg-orange-600 text-white shadow-sm hover:bg-orange-700 transition-colors flex-shrink-0 disabled:opacity-50 disabled:cursor-not-allowed';
export const LIVE_ACTION_ACTIVE = 'ring-2 ring-orange-300 bg-orange-700';
/**
 * Boutons qui ouvrent un panneau du bandeau (préparation, historique, Rechercher, présentateurs, invités, compte-rendu) :
 * gris neutre depuis le 2026-12-04 (demande Thomas : seules les actions critiques restent orange ; avant : orange clair).
 */
export const LIVE_PANEL_CLASS =
  'inline-flex items-center gap-1 h-7 px-2.5 rounded text-xs font-semibold bg-muted text-foreground border border-border hover:bg-accent transition-colors flex-shrink-0 disabled:opacity-50 disabled:cursor-not-allowed';
export const LIVE_PANEL_ACTIVE = 'ring-2 ring-ring bg-accent';

/**
 * Couleur d'un espace de séance selon l'état de sa séance (barre latérale, demande Thomas 2026-12-05) — source unique :
 * en préparation = bleu (même sens que la pastille « Mode préparation » du bandeau), en direct = orange (famille
 * « séance en direct »), terminée = gris. text : classes du nom ; mark : signe après le nom ; label : infobulle et
 * nom accessible. Ne pas recopier ces classes : lire LIVE_STATUS_STYLE[status].
 */
export const LIVE_STATUS_STYLE = {
  PREPARED: { text: 'text-blue-700 dark:text-blue-300 font-medium', mark: '○', markClass: 'text-blue-600 dark:text-blue-400', label: 'Séance en préparation', colorName: 'bleu' },
  LIVE: { text: 'text-orange-600 dark:text-orange-400 font-medium', mark: '●', markClass: 'text-orange-500', label: 'Séance en direct', colorName: 'orange' },
  ENDED: { text: 'text-muted-foreground', mark: '✓', markClass: 'text-muted-foreground', label: 'Séance terminée', colorName: 'gris' },
} as const satisfies Record<'PREPARED' | 'LIVE' | 'ENDED', { text: string; mark: string; markClass: string; label: string; colorName: string }>;

/**
 * Confidentiel (demande Thomas 2026-12-05, auparavant gris clair) : rouge clair. Depuis la refonte du 2026-12-19, c'est
 * la couleur du mode « Confidentiel » de la régie (LIVE_MODE_STYLE) — jamais posée sur une image (plus rien n'est
 * estompé). Ne pas recopier ces classes.
 */
export const CONFIDENTIAL_STYLE = {
  active: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200',
  colorName: 'rouge clair',
} as const;

/**
 * Déjà diffusé (demande Thomas 2026-12-19 : « des vignettes vertes si déjà diffusées ») : carte, image ou composant que
 * la salle a déjà vu. frame : cadre ; badge : pastille et coche ; text : état écrit.
 */
export const DIFFUSED_STYLE = {
  frame: 'border-green-600', badge: 'bg-green-700 text-white', text: 'text-green-700 dark:text-green-400', colorName: 'vert', label: 'Déjà diffusé',
} as const;

/** À l'écran en ce moment : orange de la séance en direct (même famille que LIVE_ACTION_CLASS). */
export const ON_SCREEN_STYLE = {
  frame: 'border-orange-500', badge: 'bg-orange-600 text-white', text: 'text-orange-700 dark:text-orange-400', colorName: 'orange', label: 'À l\'écran',
} as const;

/** Mode actif de la régie (DiffusionModeSwitch) : Confidentiel en rouge clair, Ouvert en orange (la salle voit tout). */
export const LIVE_MODE_STYLE: Record<LiveDiffusionMode, string> = {
  CONFIDENTIAL: CONFIDENTIAL_STYLE.active,
  OPEN: ON_SCREEN_STYLE.badge,
};
