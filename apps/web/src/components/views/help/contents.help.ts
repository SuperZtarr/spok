/* Aide utilisateur de la vue « Contenus » (contents, ContentsView, 2026-12-20), écrite en éléments d'aide
   (help/elements.ts) : un texte par fonction, repris par le « ? », le tour, le mode Aide et les infobulles.
   hints open-<SORTE> : rappel du bouton d'action de chaque sorte (clés = ids de ITEM_CONTENT_KIND_DEFS, contrôlées par
   ContentsView.test.tsx). Liste des sortes générée depuis le registre. Annonce view-contents sans date, datée à la MEP. */
import { ITEM_CONTENT_KIND_DEFS } from '@spok/shared';
import type { HelpEntry } from '../../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../../help/elements';
import { ITEM_MENU_STEP, SPACE_TOOLBAR_STEPS } from '../../../help/commonTourSteps';

const KINDS = ITEM_CONTENT_KIND_DEFS.map((d) => d.lowerPlural).join(', ');

const elements: HelpElements = {
  sortes: {
    title: 'Sortes affichées',
    short: 'Afficher ou non cette sorte de contenus. Rien n\'est supprimé.',
    text: 'Un interrupteur par sorte de contenus présente dans l\'espace : désactivez celles que vous ne voulez pas voir. Rien n\'est supprimé ; toutes réapparaissent au prochain affichage de la vue.',
    side: 'bottom',
  },
  section: {
    title: 'Une sorte',
    short: 'Tous les contenus d\'une même sorte, avec leur nombre.',
    text: `Les contenus sont rangés par sorte (${KINDS}), avec leur nombre. Une sorte absente de l'espace n'est pas affichée. Les mots de passe et codes n'apparaissent jamais ici : ils se consultent dans la fiche de leur élément.`,
    side: 'top',
    changes: [{ id: 'view-contents', kind: 'new', text: `Nouvelle vue « Contenus », dans « Toutes les vues », catégorie « Par contenu » : tous les contenus de l'espace en vignettes, rangés par sorte (${KINDS}), avec l'élément qui les porte.`, date: '2026-12-20' }],
  },
  carte: {
    title: 'Un contenu',
    short: 'Cliquez pour ouvrir la fiche de l\'élément qui le porte.',
    text: 'Une vignette par contenu : l\'image, la première page du fichier ou l\'icône du site, puis son nom et l\'élément qui le porte. Un élément qui porte trois contenus apparaît trois fois. Cliquez sur la vignette pour ouvrir la fiche de l\'élément ; le menu ⋮ donne ses actions.',
    side: 'right',
  },
  ouvrir: {
    title: 'Ouvrir le contenu',
    short: 'Ouvre le contenu lui-même, sans passer par la fiche.',
    text: 'Le bouton posé sur la vignette agit sur le contenu : voir une image, télécharger un fichier, ouvrir un lien, appeler un numéro, écrire à une adresse e-mail, situer une adresse sur la carte. Il ne modifie rien.',
    target: '[data-tour="contents-open"]',
    noZone: true,
    side: 'left',
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Contenus',
  summary: `Tous les contenus portés par les éléments de l'espace, rangés par sorte : ${KINDS}.`,
  short: 'Vignettes par type de contenu',
  empty: 'Aucun contenu. Ajoutez une image, un fichier, un lien ou une coordonnée à un élément (zone Contenus de sa fiche) pour le retrouver ici.',
  ...derived,
  hints: {
    ...derived.hints,
    allHidden: 'Toutes les sortes sont masquées : réactivez-en une dans la barre de la vue.',
    'open-IMAGE': 'Voir l\'image dans un nouvel onglet',
    'open-FILE': 'Télécharger ou ouvrir le fichier dans un nouvel onglet',
    'open-LINK': 'Ouvrir le lien dans un nouvel onglet',
    'open-DIAGRAM': 'Voir l\'aperçu du schéma dans un nouvel onglet',
    'open-PHONE': 'Appeler ce numéro avec l\'application de votre appareil',
    'open-EMAIL': 'Écrire à cette adresse avec votre messagerie',
    'open-ADDRESS': 'Situer l\'adresse sur la carte (Google Maps, nouvel onglet)',
  },
  tour: [
    {
      popover: {
        title: 'Vue Contenus',
        description: 'Tout ce que portent les éléments de l\'espace, réuni sur une page et rangé par sorte.',
      },
    },
    ...elementTourSteps('contents', elements),
    ...ITEM_MENU_STEP,
    ...SPACE_TOOLBAR_STEPS,
  ],
};
