/* Aide utilisateur de la modale de choix avant « Éclater en sous-éléments » / « Absorber les enfants » (ItemPartsPickModal),
   écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris par le « ? » (PageHelpButton), le tour et le
   mode Aide. Éclater (2026-11-27, arbre H1 › H2 › H3 2026-12-02, titres cochés un par un et contenus seuls 2026-12-04) : titres de premier niveau, sous-titres au choix, destination des contenus — zones sous-titres
   et contenus affichées seulement si la description / l'élément en ont. Rappels (`hints`, via pageHint) écrits d'après apps/api/src/routes/items.ts (POST /:id/split) et
   apps/api/src/routes/item-merge.ts (POST /:id/absorb-children) : à revoir si ces routes changent. Registre help/pageHelp.ts. */
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';

const elements: HelpElements = {
  liste: {
    title: 'Parties à traiter',
    short: 'Cochez les parties à éclater ou à absorber.',
    text: 'Une ligne par partie, avec son titre et le début de son texte. Pour « Éclater » : les titres de la description (niveaux 1, 2 et 3, indiqués H1, H2, H3) en arbre. Le premier niveau est le titre le plus haut présent : ses lignes sont cochées à l\'ouverture ; chaque section cochée devient un sous-élément, les autres restent dans la description, titre compris, à leur place. Sous chaque titre, ses sous-titres en retrait, décochés à l\'ouverture : coché, le sous-titre devient un sous-élément de celui de son titre, ou de l\'élément lui-même si son titre reste décoché ; décoché, il reste dans le texte. Chaque titre se coche seul : vous pouvez sortir un seul sous-titre en laissant tout le reste dans la description. Pour « Absorber » : une ligne par sous-élément direct, cochée à l\'ouverture ; chaque sous-élément coché est fondu dans l\'élément, les autres restent ses sous-éléments.',
    side: 'top',
    changes: [{
      id: 'item-parts-pick-modal',
      kind: 'evolution',
      text: '« Éclater en sous-éléments » et « Absorber les enfants » ouvrent maintenant une fenêtre où vous choisissez, une par une, les sections ou les sous-éléments concernés.',
      date: '2026-11-26',
    }, {
      id: 'item-split-h2-h3-contents',
      kind: 'evolution',
      text: '« Éclater en sous-éléments » crée maintenant un sous-élément par titre de niveau 2. Pour chaque titre de niveau 3, vous choisissez s\'il reste dans le texte ou devient un sous-élément, et pour chaque image, fichier, lien ou autre contenu, le sous-élément où le déplacer.',
      date: '2026-11-27',
    }, {
      id: 'item-split-h1-tree',
      kind: 'evolution',
      text: '« Éclater en sous-éléments » prend maintenant en compte les titres de niveau 1, 2 et 3, sur trois niveaux de sous-éléments. Un élément issu de « Absorber les enfants » peut donc de nouveau être éclaté.',
      date: '2026-12-02',
    }, {
      id: 'item-split-each-heading-and-contents',
      kind: 'evolution',
      text: '« Éclater en sous-éléments » : chaque titre se coche maintenant seul, sans devoir cocher son titre parent, et seule sa partie quitte la description. Chaque image, fichier ou lien peut aussi devenir un sous-élément à son nom, même si la description n\'a aucun titre.',
      date: '2026-12-04',
    }],
  },
  tout: {
    title: 'Tout cocher',
    short: 'Coche ou décoche toutes les lignes principales d\'un coup.',
    text: 'Coche toutes les lignes principales (titres de premier niveau pour « Éclater », sous-éléments pour « Absorber »), ou les décoche toutes si elles le sont déjà, pour n\'en garder ensuite que quelques-unes.',
    side: 'bottom',
  },
  'sous-titres': {
    title: 'Sous-titres',
    short: 'Éclate ou garde dans le texte tous les sous-titres d\'un coup.',
    text: '« Éclater » seulement, si la description a des sous-titres. « Éclater tous les sous-titres » coche chaque sous-titre, à tous les niveaux : chacun deviendra un sous-élément de celui de son titre. « Garder les sous-titres dans le texte » les décoche tous : ils restent dans la description de leur titre. Chaque sous-titre se règle aussi un par un dans la liste.',
    side: 'bottom',
  },
  contenus: {
    title: 'Contenus',
    short: 'Choisissez où va chaque image, fichier, lien, schéma ou coordonnée.',
    text: '« Éclater » seulement, si l\'élément a des contenus (proposé même si la description n\'a aucun titre). Une ligne par contenu, avec une liste : « Reste sur l\'élément » (au départ), « Nouveau sous-élément » (créé au nom du contenu) ou l\'un des sous-éléments cochés. Le contenu est déplacé, pas copié. Si vous décochez le sous-élément choisi, le contenu revient sur « Reste sur l\'élément ». Les données sécurisées restent toujours sur l\'élément.',
    side: 'top',
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Éclater ou absorber',
  summary: 'Choisissez, partie par partie, ce qui devient un sous-élément (Éclater) ou ce qui est fondu dans l\'élément (Absorber).',
  ...derived,
  hints: {
    ...derived.hints,
    introSplit: 'Chaque titre coché devient un sous-élément (titre et texte de sa section). Un sous-titre coché devient un sous-élément de celui de son titre (ou de l\'élément si son titre reste décoché) ; décoché, il reste dans le texte. Les sections décochées et le texte placé avant le premier titre restent dans la description.',
    introAbsorb: 'Chaque sous-élément coché est fondu dans cet élément puis supprimé. Les sous-éléments décochés restent tels quels.',
    contentsOnlySplit: 'La description n\'a aucun titre : choisissez ci-dessous les contenus qui deviennent chacun un sous-élément. La description reste telle quelle.',
    emptySplit: 'La description ne contient aucun titre de niveau 1, 2 ou 3 : rien à éclater.',
    subsectionsSplit: 'Coche ou décoche d\'un coup tous les sous-titres. Coché : sous-élément de celui de son titre. Décoché : reste dans son texte.',
    contentsSplit: 'Choisissez où va chaque contenu : « Reste sur l\'élément » le laisse ici, « Nouveau sous-élément » en crée un à son nom, sinon il part dans le sous-élément choisi. Le contenu est déplacé, pas copié.',
    emptyAbsorb: 'Cet élément n\'a pas de sous-élément direct : rien à absorber.',
    confirmSplit: 'Crée un sous-élément par titre coché et par contenu « Nouveau sous-élément » (type Élément, statut de l\'élément), les sous-titres sous celui de leur titre, retire ces sections de la description et déplace les contenus vers le sous-élément choisi ; les autres contenus restent sur l\'élément. Pas d\'annulation depuis cette fenêtre.',
    confirmAbsorb: 'Ajoute à la description le titre et le texte de chaque sous-élément coché, reprend ses contributions, tags, relations, contenus, références externes et données sécurisées (sans doublon), remonte ses propres sous-éléments d\'un niveau, puis le supprime. Pas d\'annulation depuis cette fenêtre.',
  },
  tour: [
    {
      popover: {
        title: 'Éclater ou absorber',
        description: 'Rien n\'est fait sans votre choix : cochez les parties concernées, puis confirmez.',
      },
    },
    ...elementTourSteps('item-parts-pick', elements),
  ],
};
