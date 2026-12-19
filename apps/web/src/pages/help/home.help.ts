/* Aide utilisateur de la page « Accueil » (/), écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris par le « ? »
   (PageHelpButton), le tour et le mode Aide — registre help/pageHelp.ts. Rappels news* : section Nouveautés et zone allumée. */
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';

const elements: HelpElements = {
  accueil: {
    title: 'Accueil',
    short: 'Tout ce qui vous concerne.',
    text: 'Tout ce qui vous concerne, d\'un coup d\'œil.',
    target: '[data-tour="home-welcome"]',
    side: 'bottom',
  },
  nouveautes: {
    title: 'Nouveautés',
    short: 'Ce qui a changé dans SPOK.',
    text: 'Les changements de SPOK que vous n\'avez pas encore traités. Montrer vous emmène à l\'écran concerné ; une carte disparaît quand vous répondez « C\'est noté » ou quand vous avez lu son explication.',
    target: '[data-tour="home-news"]',
    side: 'bottom',
  },
  raccourcis: {
    title: 'Raccourcis',
    short: 'Les pages les plus utiles.',
    text: 'Accès direct aux pages les plus utiles.',
    target: '[data-tour="home-shortcuts"]',
    side: 'bottom',
  },
  apercus: {
    title: 'Aperçus',
    short: 'Priorités, échéances, retards, tâches et non-lus.',
    text: 'Éléments les plus prioritaires, échéances proches, retards, tâches qui vous sont assignées, notifications non lues. Sous chaque titre, une ligne dit ce que la carte retient ; le nombre compte tous les éléments concernés, la carte en montre les premiers, par échéance (par priorité pour la carte « Priorités », même sans échéance). Cliquez sur une ligne pour ouvrir l\'élément dans son espace ; une notification est alors marquée comme lue et ouvre la page concernée. « Voir tout » ouvre la page complète (pour les non lus : la cloche des notifications).',
    target: '[data-tour="home-previews"]',
    side: 'bottom',
    changes: [{ id: 'home-preview-criteria', kind: 'evolution', text: 'Les aperçus de l\'accueil disent sous leur titre ce qu\'ils retiennent, et comptent désormais tous vos éléments concernés (avant, les plus anciens pouvaient manquer ; « TODO assignés » ne garde que les tâches assignées à votre compte).', date: '2026-11-19' },
      { id: 'home-preview-links', kind: 'evolution', text: 'Cliquez sur une ligne des aperçus de l\'accueil pour ouvrir directement l\'élément ou la notification.', date: '2026-12-19' },
      { id: 'home-preview-priorities', kind: 'new', text: 'Une carte « Priorités » montre sur l\'accueil vos éléments non terminés les plus prioritaires, même sans échéance.', date: '2026-12-19' }],
  },
  activite: {
    title: 'Activité récente',
    short: 'Ce que les autres ont modifié.',
    text: 'Les éléments modifiés par d\'autres depuis votre dernier passage.',
    target: '[data-tour="home-activity"]',
    side: 'bottom',
  },
  communautes: {
    title: 'Vos communautés',
    short: 'Cliquez sur une carte pour y entrer.',
    text: 'Vos communautés avec leur activité récente ; cliquez sur une carte pour y entrer.',
    target: '[data-tour="home-communities"]',
    side: 'top',
  },
  favoris: {
    title: 'Espaces favoris',
    short: 'Les espaces marqués d\'une étoile.',
    text: 'Les espaces marqués d\'une étoile : ajoutez-en un aux favoris pour le retrouver ici.',
    target: '[data-tour="home-favorites"]',
    side: 'top',
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Accueil',
  summary: 'Votre point de départ : raccourcis, aperçus du tableau de bord, activité récente, communautés et espaces favoris.',
  ...derived,
  hints: {
    ...derived.hints,
    newsIntro: 'Ce qui a changé dans SPOK depuis votre dernière lecture. Montrer vous emmène à l\'écran concerné.',
    newsIgnore: 'Vous avez pris en compte ce changement : il n\'est plus annoncé sur votre compte et reste dans « Toutes les nouveautés ». Rien d\'autre n\'est modifié.',
    newsShow: 'Ouvre l\'écran concerné et y allume la zone (une vue s\'ouvre dans votre dernier espace visité). Le changement reste annoncé tant que vous n\'avez pas répondu.',
  },
  tour: elementTourSteps('home', elements),
};
