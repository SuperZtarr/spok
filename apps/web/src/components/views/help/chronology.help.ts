/* Aide utilisateur de la vue « Frise » (chronology, ChronologyView), écrite en éléments d'aide (help/elements.ts) : un texte
   par fonction, repris par le « ? » (ViewHelpButton), le tour (useViewOnboarding), le mode Aide et les infobulles de la
   barre de la vue (hints). Nouvelle vue du 2026-12-18 (évolution cmxls0txg01297jqtbzywll4m) : annoncée dans `changes`. */
import type { HelpEntry } from '../../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../../help/elements';
import { ITEM_MENU_STEP, SPACE_TOOLBAR_STEPS } from '../../../help/commonTourSteps';

const elements: HelpElements = {
  frise: {
    title: 'La frise',
    short: 'Les éléments datés dans l\'ordre du temps.',
    text: 'Chaque élément daté est placé sur l\'axe du temps, au-dessus ou au-dessous en alternance : un point pour une date seule, un trait pour une période (début → fin, ou début → échéance). Les éléments proches s\'empilent sans se recouvrir. La couleur est celle du type. Faites défiler horizontalement pour remonter ou avancer dans le temps. Pour changer les dates, ouvrez la fiche ou passez par le Gantt.',
    side: 'top',
    changes: [{ id: 'view-chronology', kind: 'new', text: 'Nouvelle vue « Frise » (Planification) : tous les éléments datés de l\'espace sur un axe du temps horizontal, pour lire l\'histoire d\'un projet d\'un coup d\'œil.', date: '2026-12-18' }],
  },
  carte: {
    title: 'Un élément',
    short: 'Survolez pour ses dates, cliquez pour ouvrir sa fiche.',
    text: 'Survolez une carte pour voir son type, ses dates, son statut et son espace ; cliquez pour ouvrir sa fiche. Son menu (⋮) donne les actions habituelles.',
    side: 'bottom',
  },
  axe: {
    title: 'Axe du temps',
    short: 'Les graduations et le repère d\'aujourd\'hui.',
    text: 'Les graduations suivent le zoom (jours, semaines, mois ou années) ; le trait vertical marque aujourd\'hui.',
    side: 'top',
  },
  zoom: {
    title: 'Zoom',
    short: 'Changer l\'échelle : jour, semaine, mois ou année.',
    text: 'Jour pour le détail, Année pour l\'ensemble d\'un long projet. Le zoom ne change que l\'échelle, jamais les dates.',
    target: '[data-tour="chronology-zoom"]',
    noZone: true,
    side: 'bottom',
  },
  aujourdhui: {
    title: 'Aujourd\'hui',
    short: 'Ramener la frise sur la date du jour.',
    text: 'Fait défiler la frise jusqu\'au repère d\'aujourd\'hui, au centre.',
    target: '[data-tour="chronology-today"]',
    noZone: true,
    side: 'bottom',
  },
  'tout-voir': {
    title: 'Tout voir',
    short: 'Choisir le zoom qui fait tenir toute la frise dans la largeur.',
    text: 'Choisit le zoom le plus détaillé qui montre toute la frise d\'un coup, et revient au début. Rien n\'est modifié.',
    target: '[data-tour="chronology-fit"]',
    noZone: true,
    side: 'bottom',
  },
  'sans-date': {
    title: 'Sans date',
    short: 'Nombre d\'éléments non placés faute de date.',
    text: 'Les éléments sans date de début, de fin ni échéance ne peuvent pas être placés sur la frise : leur nombre est indiqué ici. Donnez-leur une date pour les voir apparaître.',
    target: '[data-tour="chronology-undated"]',
    noZone: true,
    side: 'bottom',
  },
};

export const help: HelpEntry = {
  title: 'Frise',
  summary: 'Les éléments datés de l\'espace sur un axe du temps horizontal, pour lire l\'histoire d\'un projet.',
  short: 'Frise chronologique',
  empty: 'Aucun élément daté. Donnez une date de début, de fin ou une échéance à vos éléments pour les placer sur la frise.',
  ...helpFromElements(elements),
  tour: [
    {
      popover: {
        title: 'Vue Frise',
        description: 'Pour lire l\'histoire d\'un projet : ce qui s\'est passé, ce qui vient, dans l\'ordre du temps.',
      },
    },
    ...elementTourSteps('chronology', elements),
    ...ITEM_MENU_STEP,
    ...SPACE_TOOLBAR_STEPS,
  ],
};
