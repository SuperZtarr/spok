/* Aide utilisateur de la page d'administration « Statistiques » (/admin/stats, StatsPage), écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris par le
   « ? » (PageHelpButton), le tour et le mode Aide — registre help/pageHelp.ts.
   Comptage hebdomadaire et « Recompter maintenant » (2026-12-09) : délai tiré du registre @spok/shared adminStats.ts ;
   rappel fonctionnel « recount » (pageHint) = effet réel de POST /admin/stats/recount. */
import { ADMIN_STATS_REFRESH_DAYS } from '@spok/shared';
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';

const elements: HelpElements = {
  comptage: {
    title: 'Comptage',
    short: `Comptés tous les ${ADMIN_STATS_REFRESH_DAYS} jours, ou sur ordre.`,
    text: `Compter parcourt toute la base : SPOK le fait tout seul tous les ${ADMIN_STATS_REFRESH_DAYS} jours, pas à chaque visite de la page. La date du dernier comptage et celle du prochain sont affichées sous le titre. « Recompter maintenant » le refait tout de suite.`,
    target: '[data-tour="admin-stats-recount"]',
    side: 'bottom',
  },
  periode: {
    title: 'Période',
    short: 'La période des tendances et des courbes.',
    text: 'La période couverte par les tendances et les courbes.',
    target: '[data-tour="admin-stats-period"]',
    side: 'left',
  },
  indicateurs: {
    title: 'Indicateurs',
    short: 'Compteurs, tendances et courbes d\'activité.',
    text: 'Les compteurs donnent les totaux ; les tendances et les courbes, l\'activité sur la période choisie.',
    target: '[data-tour="admin-stats-content"]',
    side: 'top',
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Statistiques',
  summary: 'L\'activité de l\'instance : utilisateurs, espaces, communautés et éléments, avec leur évolution.',
  ...derived,
  hints: {
    ...derived.hints,
    recount: 'Recompter maintenant : recompte tous les éléments, contributions, utilisateurs et espaces de l\'instance. Peut prendre quelques secondes. Rien n\'est modifié.',
  },
  tour: [
    {
      popover: {
        title: 'Statistiques',
        description: 'Comment SPOK est utilisé.',
      },
    },
    ...elementTourSteps('admin-stats', elements),
  ],
};
