/* Aide utilisateur de la modale « Déplacer vers un autre espace » (MoveToSpaceModal), écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris
   par le « ? » (PageHelpButton), le tour, le mode Aide et les rappels (pageHint : clés mode, includeChildren, confirm, confirmDuplicate, à ne pas renommer).
   Clés dropMode / dropChildren : rappels de la confirmation au glisser (CrossSpaceDropDialog, 2026-12-09), hors tutoriel (TOUR_KEYS) ; leur repère est le contrôle équivalent de la modale (move-mode, move-children), la boîte de dépôt n'ayant pas de tour.
   Rappels écrits d'après apps/api/src/routes/item-move.ts (bulk-move), item-bulk.ts (bulk-duplicate) et utils/processPlacement.ts :
   à revoir si ces routes changent. Registre help/pageHelp.ts.
   Élément d'un autre espace (Process, sous-espace) : part de son propre espace (lib/itemSourceSpace.ts, texte de cibles, 2026-12-10). */
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';

const elements: HelpElements = {
  mode: {
    title: 'Déplacer ou dupliquer',
    short: 'Déplacer (choix par défaut) : les éléments quittent cet espace. Dupliquer : ils restent ici et une copie est posée dans l\'espace choisi.',
    text: 'Déplacer est coché à chaque ouverture. Dupliquer pose une copie de chaque élément (et de ses enfants si la case est cochée) dans l\'espace choisi : l\'original ne bouge pas. Pour créer plusieurs copies décalées dans le temps, utilisez « Dupliquer » du menu de l\'élément.',
    target: '[data-tour="move-mode"]',
    noZone: true,
    side: 'bottom',
    changes: [{
      id: 'move-or-duplicate',
      kind: 'new',
      text: 'Envoyer un élément vers un autre espace propose désormais aussi de le dupliquer : Déplacer reste le choix par défaut, Dupliquer laisse l\'original ici et pose une copie là-bas — dans la modale comme en le glissant sur un autre espace.',
      date: '2026-12-18',
    }],
  },
  cibles: {
    title: 'Espace d\'arrivée',
    short: 'Choisissez l\'espace d\'arrivée.',
    text: 'Les espaces sont groupés par communauté ; la recherche filtre par nom d\'espace ou de communauté. Seuls les espaces où vous pouvez ajouter des éléments sont utiles (pas ceux où vous êtes lecteur). Aucun espace n\'est coché à l\'ouverture, même juste après un autre déplacement : le choix précédent n\'est pas repris. Un élément d\'un autre espace affiché ici (posé dans un Process, ou d\'un sous-espace) part de son propre espace.',
    target: '[data-tour="move-targets"]',
    side: 'top',
  },
  includeChildren: {
    title: 'Éléments enfants',
    short: 'Coché : enfants et petits-enfants partent avec leur parent. Décoché : ils restent dans cet espace et remontent à la racine.',
    text: 'Coché : toute la descendance part (ou est copiée) aussi. Décoché : les enfants restent ici, à la racine (en Dupliquer : seul l\'élément est copié). Glisser un élément sur un espace de la barre latérale demande Déplacer ou Dupliquer et emporte toujours ses enfants.',
    target: '[data-tour="move-children"]',
    noZone: true,
    side: 'top',
  },
  confirm: {
    title: 'Déplacer',
    short: 'Déplace les éléments dans l\'espace choisi : un élément sans son parent arrive à la racine, les tags sont repris par nom, les relations avec des éléments restés ici sont supprimées, la place dans le process (positions, couloirs) suit. Pas d\'annulation automatique (ni ici ni dans l\'historique) : pour revenir, redéplacez les éléments, les relations supprimées sont perdues.',
    text: 'Lance le déplacement. Un élément dont le parent ne part pas arrive à la racine de l\'espace d\'arrivée. Les tags sont repris par nom (créés s\'ils n\'y existent pas). Les relations avec des éléments qui restent ici sont supprimées ; celles entre éléments déplacés sont gardées. La place dans le process (positions, couloirs) suit les éléments ; un élément parti sans son couloir arrive libre.',
    target: '[data-tour="move-confirm"]',
    noZone: true,
    side: 'top',
  },
  confirmDuplicate: {
    title: 'Dupliquer',
    short: 'Pose une copie dans l\'espace choisi ; l\'original reste ici, inchangé. Tags repris par nom, relations entre éléments copiés recréées, dates inchangées. Pour revenir, supprimez la copie.',
    text: 'Lance la copie (bouton « Dupliquer », quand Dupliquer est choisi). Chaque copie arrive dans l\'espace choisi avec ses contenus et ses tags (repris par nom) ; les relations entre éléments copiés sont recréées, pas celles vers des éléments non copiés. Les dates sont gardées telles quelles.',
    target: '[data-tour="move-confirm"]',
    noZone: true,
    side: 'top',
  },
  dropMode: {
    title: 'Glisser vers un espace',
    short: 'Déplacer (bouton principal, touche Entrée) fait partir l\'élément ; Dupliquer le laisse ici et en pose une copie dans l\'espace d\'arrivée.',
    text: 'Glisser un élément sur un autre espace (barre latérale, colonne d\'un autre espace en Kanban ou Types, carte mentale) demande toujours : Déplacer, le choix par défaut (Entrée), ou Dupliquer. Une copie déposée dans une colonne prend le statut ou le type de cette colonne. Annuler ne change rien.',
    target: '[data-tour="move-mode"]',
    noZone: true,
  },
  dropChildren: {
    title: 'Descendants d\'un élément glissé',
    short: 'Coché : les descendants partent ou sont copiés avec l\'élément. Décoché : seul l\'élément part ou est copié (ses enfants restés ici remontent à la racine).',
    text: 'Affiché quand l\'élément glissé a des enfants, coché à chaque dépôt. Sur la barre latérale, la case n\'apparaît pas : les enfants suivent toujours.',
    target: '[data-tour="move-children"]',
    noZone: true,
  },
};

const TOUR_KEYS = ['mode', 'cibles', 'includeChildren', 'confirm'] as const;

export const help: HelpEntry = {
  title: 'Déplacer vers un autre espace',
  summary: 'Envoie les éléments sélectionnés dans un autre espace : ils quittent celui-ci, avec leurs contributions et leur place dans le process. Ou, au choix, en pose une copie là-bas en les laissant ici.',
  ...helpFromElements(elements),
  tour: [
    {
      popover: {
        title: 'Déplacer vers un autre espace',
        description: 'Les éléments quittent cet espace pour celui que vous choisissez — ou y sont copiés si vous choisissez Dupliquer.',
      },
    },
    // Tutoriel : seulement les repères de la modale (le bouton Dupliquer et la confirmation au glisser n'y sont pas)
    ...elementTourSteps('move-to-space', Object.fromEntries(TOUR_KEYS.map((k) => [k, elements[k]]))),
  ],
};
