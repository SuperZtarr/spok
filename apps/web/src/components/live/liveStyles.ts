/*
 * Style des boutons de séance (décision Thomas 2026-10-28) : orange plein, pour les distinguer des actions d'espace
 * (bleues). Utilisé par « Séances » (ParentSessionsButton) et les boutons du bandeau (LiveSessionBar : Préparation,
 * Fil, Présenter, Présentateurs, Invités, Démarrer la séance, Terminer, Créer la suite) et le bouton des séances en
 * direct de l'en-tête (LiveSessionsButton).
 * Les boutons qui ouvrent un panneau (préparation, historique, Rechercher, présentateurs, invités) sont en gris neutre
 * (LIVE_PANEL_*, 2026-12-04), les actions (Séances, Démarrer, Terminer, Préparer la suite) en orange vif. *_ACTIVE : panneau ouvert.
 * Ne pas recopier ces classes ailleurs. Orange vif = orange-600 depuis le 2026-12-04 (blanc sur orange-500 : 2,8:1,
 * illisible ; orange-600 : 3,6:1 en gras).
 */
export const LIVE_ACTION_CLASS =
  'inline-flex items-center gap-1 h-7 px-2.5 rounded text-xs font-semibold bg-orange-600 text-white shadow-sm hover:bg-orange-700 transition-colors flex-shrink-0';
export const LIVE_ACTION_ACTIVE = 'ring-2 ring-orange-300 bg-orange-700';
/**
 * Boutons qui ouvrent un panneau du bandeau (préparation, historique, Rechercher, présentateurs, invités, compte-rendu) :
 * gris neutre depuis le 2026-12-04 (demande Thomas : seules les actions critiques restent orange ; avant : orange clair).
 */
export const LIVE_PANEL_CLASS =
  'inline-flex items-center gap-1 h-7 px-2.5 rounded text-xs font-semibold bg-muted text-foreground border border-border hover:bg-accent transition-colors flex-shrink-0';
export const LIVE_PANEL_ACTIVE = 'ring-2 ring-ring bg-accent';
