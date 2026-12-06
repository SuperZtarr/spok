/* Aide utilisateur de la vue « Carte mentale » (mindmap), écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris par
   le « ? » (ViewHelpButton), le tour (useViewOnboarding), le mode Aide et les infobulles de l'en-tête (hints, via HelpHint dans
   MindMapView : les clés lues là-bas ne doivent pas changer). Zone fragile : cette fiche ne touche ni aux nœuds ni aux liens.
   sousEspaces (2026-12-03) : bouton qui affiche ou masque les sous-espaces (hints subspacesOn/Off/None).
   Radial unique (2026-12-06) : la carte se dispose seule à chaque changement — plus de « Réorganiser » (élément reset retiré),
   d'épingle ; textes canevas et noeud réécrits, annonce mindmap-radial-unique. Déplacement à la main gardé dans le navigateur
   jusqu'à « Remettre en place » (élément remettre, annonce mindmap-deplacement-manuel ; bouton visible seulement s'il y a un
   déplacement : étape du tour sautée sinon).
   noeud (2026-12-05) : le statut n'est dit que par le fond, son libellé n'est plus écrit dans la vignette.
   noeud (2026-11-15) : dépôt sous un élément d'un autre espace = changement d'espace de la branche (UnderItemMoveModal). */
import type { HelpEntry } from '../../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../../help/elements';
import { SPACE_TOOLBAR_STEPS } from '../../../help/commonTourSteps';

const elements: HelpElements = {
  canevas: {
    title: 'Carte',
    short: 'L\'espace au centre, ses éléments en branches.',
    text: 'L\'espace au centre, puis un cercle par niveau : ses éléments, puis ses sous-espaces avec leurs propres éléments, en partant du haut dans le sens des aiguilles d\'une montre. Chaque branche occupe une part du cercle selon sa taille. La carte se dispose seule : après un ajout, une suppression, un déplacement ou un repli, les éléments glissent vers leur nouvelle place. Un élément que vous avez posé ailleurs à la main garde son écart, jusqu\'à « Remettre en place ». Glissez le fond pour vous déplacer, molette pour zoomer.',
    changes: [{ id: 'mindmap-radial-unique', kind: 'evolution', text: 'Carte mentale : la carte se dispose seule, toujours de la même façon ; après chaque modification, les éléments glissent vers leur nouvelle place.', date: '2026-12-05' }],
    side: 'top',
  },
  noeud: {
    title: 'Un nœud',
    short: 'Cliquez pour ouvrir sa fiche, glissez pour le déplacer.',
    text: 'Un élément, avec le même aspect que dans les autres vues : miniature (première image ou premier schéma, sinon l\'icône du type), titre, l\'essentiel de son type et des pastilles qui comptent ses autres contenus ; le fond suit son statut (son nom n\'est pas écrit : la légende rappelle les couleurs), la bordure sa priorité. Cliquez pour ouvrir sa fiche ; double-cliquez sur un projet pour ne voir que lui. Déposez-le sur un autre nœud pour le ranger dessous ; lâché ailleurs, il reste où vous le posez avec sa branche, pour mettre des éléments à part le temps de réfléchir, jusqu\'à « Remettre en place » (gardé dans ce navigateur). Si ce nœud appartient à un autre espace, l\'élément y part avec ses sous-éléments et ses tags ; ses relations avec des éléments restés dans l\'espace d\'origine sont supprimées, et une confirmation le signale avant. La flèche le replie ou le déplie.',
    changes: [{ id: 'mindmap-drop-other-space', kind: 'evolution', text: 'Carte mentale : déposer un élément sous un élément d\'un autre espace l\'y déplace avec ses sous-éléments.', date: '2026-11-15' }],
    target: '[data-tour="mindmap-node"]',
    side: 'right',
  },
  tout: {
    title: 'Réduire / Étendre',
    short: 'Replie ou déplie toutes les branches.',
    text: 'Replie toutes les branches pour ne garder que le premier niveau, ou les déplie toutes.',
    target: '[data-tour="collapse-toggle"]',
    noZone: true,
    side: 'bottom',
  },
  remettre: {
    title: 'Remettre en place',
    short: 'Remettre en place : oublie les déplacements faits à la main, la carte reprend sa disposition. Aucune donnée n\'est modifiée.',
    text: 'Apparaît dès qu\'un élément a été déplacé à la main. Oublie tous ces déplacements : chaque élément reprend la place que lui donne la carte. Les éléments eux-mêmes ne changent pas.',
    changes: [{ id: 'mindmap-deplacement-manuel', kind: 'new', text: 'Carte mentale : un élément lâché ailleurs y reste avec sa branche, le temps de réfléchir ; « Remettre en place » rend la carte d\'origine.', date: '2026-12-06' }],
    target: '[data-tour="mindmap-remettre"]',
    noZone: true,
    side: 'bottom',
  },
  fit: {
    title: 'Tout voir',
    short: 'Tout voir : recadre pour faire tenir toute la carte à l\'écran. Aucune donnée n\'est modifiée.',
    text: 'Ajuste le zoom pour faire tenir toute la carte à l\'écran ; rien ne bouge.',
    target: '[data-tour="mindmap-fit"]',
    noZone: true,
    side: 'bottom',
  },
  relations: {
    title: 'Relations',
    short: 'Affiche ou masque les liens entre éléments.',
    text: 'Affiche ou masque les liens entre éléments (Bloque, Permet, Entraîne, Lié à). Tirez d\'un nœud à un autre pour en créer un.',
    target: '[data-tour="mindmap-relations"]',
    noZone: true,
    side: 'bottom',
  },
  sousEspaces: {
    title: 'Sous-espaces',
    short: 'Affiche ou masque les sous-espaces et leurs éléments.',
    text: 'Affiche ou masque les sous-espaces autour de l\'espace, avec leurs éléments, pour ne garder que l\'espace courant. Le choix est retenu pour cet espace dans ce navigateur ; les positions ne sont pas perdues. Grisé quand l\'espace n\'a pas de sous-espace.',
    changes: [{ id: 'mindmap-subspaces-toggle', kind: 'evolution', text: 'Carte mentale : le bouton « Sous-espaces » affiche ou masque les sous-espaces et leurs éléments.', date: '2026-12-03' }],
    target: '[data-tour="mindmap-subspaces"]',
    noZone: true,
    side: 'bottom',
  },
  legende: {
    title: 'Légende',
    short: 'Couleurs des statuts et types de liens.',
    text: 'Rappelle la signification des couleurs (statuts) et des types de liens.',
    target: '[data-tour="mindmap-legend"]',
    noZone: true,
    side: 'bottom',
  },
  zoom: {
    title: 'Zoom',
    short: 'Zoomer, dézoomer, recentrer.',
    text: 'Zoomer, dézoomer, recentrer — ou la molette de la souris.',
    // React Flow ne transmet pas data-tour à <Controls> : on vise sa classe
    target: '.react-flow__controls',
    noZone: true,
    side: 'top',
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Carte mentale',
  summary: 'L\'espace en carte : l\'espace au centre, ses éléments en branches, ses sous-espaces en périphérie.',
  short: 'Carte mentale interactive',
  ...derived,
  hints: {
    ...derived.hints,
    relationsOn: 'Masquer les relations entre éléments',
    relationsOff: 'Afficher les relations entre éléments (Bloque, Permet, Entraîne, Lié à)',
    subspacesOn: 'Masquer les sous-espaces et leurs éléments',
    subspacesOff: 'Afficher les sous-espaces et leurs éléments',
    subspacesNone: 'Cet espace n\'a pas de sous-espace',
    legendOn: 'Masquer la légende',
    legendOff: 'Afficher la légende : couleurs des statuts et types de liens',
  },
  tour: [
    ...elementTourSteps('mindmap', elements),
    ...SPACE_TOOLBAR_STEPS,
  ],
};
