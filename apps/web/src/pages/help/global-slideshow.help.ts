/* Aide utilisateur de la page « Diaporama » (/slideshow, clé global-slideshow ; élément SPOK cmxcacdnx00cgoiib8n1vhzj2),
   écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris par le « ? » (PageHelpButton), le tour,
   les infobulles (hints = short) et le mode Aide — registre help/pageHelp.ts.
   Titre lu dans MENU_REGISTRY (menuLabel), jamais recopié. Les commandes du diaporama plein écran (ui/Slideshow) sont
   expliquées dans l'élément « lancer » : l'écran plein n'est pas ouvert pendant le tour. */
import { menuLabel } from '@spok/shared';
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';

const TITLE = menuLabel('global-slideshow');

const elements: HelpElements = {
  espaces: {
    title: 'Espaces à montrer',
    short: 'Cochez les espaces dont vous voulez les images.',
    text: 'Cochez un ou plusieurs espaces, rangés par communauté ; un espace coché apporte aussi les images de ses sous-espaces. Seuls les espaces que vous pouvez lire sont proposés. Votre choix est retenu sur cet appareil.',
    side: 'right',
  },
  reglages: {
    title: 'Rythme et ordre',
    short: 'Durée par image et ordre de passage.',
    text: 'Choisissez combien de secondes chaque image reste affichée, et l\'ordre de passage : de la plus ancienne à la plus récente, ou au hasard.',
    side: 'bottom',
  },
  lancer: {
    title: 'Lancer le diaporama',
    short: 'Plein écran, défilement automatique.',
    text: 'Ouvre les images en plein écran et les fait défiler seules. Flèches ← → ou boutons pour passer d\'une image à l\'autre, Espace pour mettre en pause ou reprendre, Échap pour sortir. Sous chaque image : son nom, l\'élément qui la porte et son espace, avec un lien pour ouvrir l\'élément.',
    side: 'bottom',
    changes: [{ id: 'global-slideshow-new', kind: 'new', text: `Nouvelle page « ${TITLE} » dans « Tout SPOK » : choisissez des espaces et faites défiler leurs images en plein écran.`, date: '2026-12-09' }],
  },
  vignettes: {
    title: 'Les images',
    short: 'Cliquez une image pour démarrer d\'elle.',
    text: 'Toutes les images des espaces cochés, dans l\'ordre choisi. Cliquez une vignette pour démarrer le diaporama à partir d\'elle. Le nombre total d\'images est affiché à côté du titre.',
    side: 'top',
  },
};

export const help: HelpEntry = {
  title: TITLE,
  route: '/slideshow',
  summary: 'Les images des espaces de votre choix, en diaporama plein écran.',
  empty: 'Aucune image dans les espaces cochés : cochez d\'autres espaces, ou ajoutez des images à leurs éléments.',
  ...helpFromElements(elements),
  tour: [
    {
      popover: {
        title: TITLE,
        description: 'Choisissez des espaces et faites défiler leurs images en plein écran.',
      },
    },
    ...elementTourSteps('global-slideshow', elements),
  ],
};
