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
 * CONFIDENTIAL_STYLE (2026-12-05) : rouge clair de ce qui est réservé au présentateur.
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
 * Confidentiel (demande Thomas 2026-12-05, auparavant gris clair) : rouge clair pour ce qui est réservé au
 * présentateur et jamais diffusé — encadré « Réservé au présentateur » (PrivateNotes), cases « Note du présentateur »
 * (AddAgendaItemsDialog, AgendaShareDialog), ligne d'une note dans la préparation (AgendaPanel), bandeau de
 * PresenterNoteDialog. box : encadré ; text : texte d'une note ; row : fond d'une ligne. Ne pas recopier ces classes.
 */
export const CONFIDENTIAL_STYLE = {
  box: 'rounded border border-dashed border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/40',
  text: 'text-red-700 dark:text-red-300',
  row: 'bg-red-50 dark:bg-red-950/30',
  colorName: 'rouge clair',
  /** Image ou aperçu non diffusé (onglet « Contenus » de la régie, 2026-12-13) : estompé en gris */
  media: 'grayscale opacity-40',
} as const;
