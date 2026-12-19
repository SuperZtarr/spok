/* Aide utilisateur de la régie d'une séance (/live/:spaceId/regie, LiveRegiePage — 2026-12-13, demande Thomas : piloter
   la séance en plein écran plutôt que dans la fenêtre flottante), écrite en éléments d'aide (help/elements.ts) : un
   texte par fonction, repris par le « ? » (PageHelpButton), le tour et le mode Aide. Registre help/pageHelp.ts.
   Libellés tirés de components/live/liveLabels.ts. Couleurs : orange = séance en direct (LIVE_ACTION_CLASS).
   Annonces : live-regie (élément preparation), live-participant-view (élément participant). Refonte de la diffusion
   (2026-12-19) : élément mode (annonce sans date live-diffusion-mode), element (contenu de la carte choisie) ; les
   éléments apercu et reserve, et leurs annonces, sont retirés avec ces zones. États et couleurs lus dans PART_STATES,
   LIVE_MODES et liveStyles.ts. Cartes par grappe, filtre et séparation réglable (2026-12-19) : éléments preparation
   (annonce sans date live-regie-groups), filtre, separation. */
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';
import { LIVE_LABELS, LIVE_MODES } from '../../components/live/liveLabels';
import { DIFFUSED_STYLE, ON_SCREEN_STYLE } from '../../components/live/liveStyles';
import { PART_STATES } from '../../components/live/partState';

const elements: HelpElements = {
  entete: {
    title: 'Barre de la régie',
    short: 'La séance, son état et ses commandes.',
    text: `Nom et état de la séance. La flèche revient à l'espace de la séance (fil, invités, présentateurs, compte-rendu). L'animateur y démarre la séance (« ${LIVE_LABELS.start} ») puis la termine (« ${LIVE_LABELS.end} », avec confirmation).`,
    side: 'bottom',
  },
  mode: {
    title: `${LIVE_MODES.CONFIDENTIAL.label} ou ${LIVE_MODES.OPEN.label}`,
    short: 'Le choix qui décide de ce que la salle voit quand vous projetez.',
    text: `« ${LIVE_MODES.CONFIDENTIAL.label} » (au départ de chaque séance) : ${LIVE_LABELS.project.toLowerCase()} met le titre seul à l'écran, puis vous cliquez « Diffuser » sur la description, une image, un fichier… pour les montrer un par un ; « ${LIVE_LABELS.next} » choisit la carte suivante sans rien montrer. « ${LIVE_MODES.OPEN.label} » : ${LIVE_LABELS.project.toLowerCase()} montre tout l'élément, sauf ce que vous gardez avec « Ne pas diffuser » ; « ${LIVE_LABELS.next} » projette la carte suivante. Le mode vaut pour toute la séance et se change à tout moment : ce qui est déjà à l'écran n'en est pas modifié. Seul l'animateur le change. « ${LIVE_LABELS.search} » et « Présenter » depuis un élément suivent aussi le mode.`,
    side: 'bottom',
    changes: [{
      id: 'live-diffusion-mode',
      kind: 'evolution',
      text: 'Séances : la régie a deux modes. En Confidentiel, rien ne s\'affiche sans que vous le diffusiez ; en Ouvert, tout s\'affiche sauf ce que vous gardez. Ce choix remplace l\'œil, « Tout verrouiller », les versions et les notes du présentateur. Ce qui a déjà été diffusé est en vert.',
      date: '2026-12-19',
    }],
  },
  suivant: {
    title: LIVE_LABELS.next,
    short: 'Passer à la prochaine carte non présentée.',
    text: `En mode « ${LIVE_MODES.OPEN.label} », « ${LIVE_LABELS.next} » projette la carte qui suit celle à l'écran et n'a pas encore été présentée. En mode « ${LIVE_MODES.CONFIDENTIAL.label} », il la choisit seulement : vous voyez son contenu, la salle ne voit rien de plus. Son titre est dans le bouton. Quand il n'y a plus rien après, il reprend une carte sautée plus haut. Séance en direct seulement.`,
    side: 'bottom',
  },
  participant: {
    title: 'Vue participant',
    short: 'Ce que voit la salle, dans un autre onglet à caster.',
    text: `« ${LIVE_LABELS.participantView} » ouvre un nouvel onglet qui montre la séance comme un simple participant la voit : l'élément présenté en grand, sans ce qui vous est réservé, et une question sans les boutons d'issue. Castez cet onglet sur une TV ou un projecteur et pilotez depuis la régie : chaque projection y arrive aussitôt. « ${LIVE_LABELS.agendaPreview} » y montre la préparation telle qu'un participant la voit, et un bouton passe en plein écran. C'est un aperçu : votre compte garde ses droits (un vote reste le vôtre).`,
    side: 'bottom',
    changes: [{
      id: 'live-participant-view',
      kind: 'new',
      text: 'Séances : « Vue participant » ouvre dans un nouvel onglet ce que voit la salle, à caster sur une TV pendant que vous animez.',
      date: '2026-12-14',
    }],
  },
  preparation: {
    title: 'La préparation en cartes',
    short: 'Chaque élément à projeter, en grand.',
    text: `Les cartes sont rangées par grappe, dans l'ordre de la préparation : un élément sert de titre à ses sous-éléments, avec le nombre déjà présentés ; la flèche replie la grappe. Les autres sont sous « Éléments seuls ». Une grappe « (suite) » reprend après un élément projeté au milieu. Sur une carte : l'image entière, le titre, et le nombre d'images diffusées (2/6) s'il y en a plusieurs. En ${DIFFUSED_STYLE.colorName} avec une coche : déjà diffusé ; en ${ON_SCREEN_STYLE.colorName} : à l'écran en ce moment. Cliquer sur une carte ou sur le titre d'une grappe montre son contenu à droite, sans rien envoyer à l'écran. « ${LIVE_LABELS.project} » la met à l'écran selon le mode. La poignée ⋮⋮ déplace une carte dans sa grappe (un présentateur : les siennes), ou toute la grappe depuis son titre (animateur). « Ajouter des éléments » complète la préparation.`,
    side: 'right',
    changes: [{
      id: 'live-regie-groups',
      kind: 'evolution',
      text: 'Régie d\'une séance : les cartes sont rangées par grappe, que l\'on replie ou déplace en bloc ; « À présenter » ne montre que ce qui reste ; la séparation avec le panneau de droite se règle à la souris.',
      date: '2026-12-19',
    }, {
      id: 'live-regie',
      kind: 'new',
      text: 'Séances : la régie pilote la séance en plein écran — la préparation en grandes cartes, « Suivant » pour projeter la ligne d\'après, et ce que voit la salle à côté. Elle s\'ouvre depuis le bandeau de la séance ou la pastille « En direct ».',
      date: '2026-12-14',
    }],
  },
  filtre: {
    title: 'Tout ou À présenter',
    short: 'N\'afficher que ce qui reste à présenter.',
    text: `« À présenter » masque les cartes déjà présentées, sauf celle à l'écran. L'ordre et « ${LIVE_LABELS.next} » ne changent pas ; « Tout » les remontre.`,
    side: 'bottom',
  },
  separation: {
    title: 'Séparation réglable',
    short: 'Plus de place aux cartes, ou au contenu à diffuser.',
    text: 'Glissez la barre entre les cartes et le panneau de droite (ou flèches gauche et droite au clavier) ; les images du panneau grandissent avec lui. Double-clic : largeur d\'origine. Votre réglage est mémorisé dans ce navigateur. Sur un petit écran, le panneau est sous les cartes.',
    side: 'left',
  },
  element: {
    title: 'Contenu de la carte',
    short: 'Tout ce qu\'elle contient, et ce qui en est diffusé.',
    text: `« ${LIVE_LABELS.element} » montre la description et tous les contenus de la carte choisie, pour vous seul, avec son espace d'origine, son présentateur et son heure de présentation ; « Retirer de la préparation » l'enlève de la liste. Sous chacun, son état et un bouton. « ${PART_STATES.onScreen.label} » (${ON_SCREEN_STYLE.colorName}) et « ${PART_STATES.diffused.label} » (${DIFFUSED_STYLE.colorName}) : la salle l'a vu ; le bouton le retire de l'écran et de l'espace de la séance. « ${PART_STATES.hidden.label} » : « Diffuser » le montre aussitôt à tous, et met l'élément à l'écran s'il n'y est pas. En mode « ${LIVE_MODES.OPEN.label} », « ${PART_STATES.planned.label} » : partira avec l'élément ; « ${PART_STATES.withheld.label} » : ne partira pas. Quand vous en diffusez plusieurs l'un après l'autre, le dernier s'affiche au-dessus. « ${LIVE_LABELS.diffuseAll} » envoie tout ce qui reste. Seuls l'auteur de la ligne et l'animateur voient ce contenu.`,
    side: 'left',
  },
  ecran: {
    title: 'À l\'écran',
    short: 'Ce que voit la salle.',
    text: `« ${LIVE_LABELS.onScreen} » montre en petit ce que voient les participants. En direct, l'onglet « ${LIVE_LABELS.search} » projette un élément absent de la préparation : il y est ajouté, et le mode s'applique.`,
    side: 'left',
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Régie de la séance',
  summary: 'Piloter une séance en plein écran : projeter les éléments de la préparation, choisir ce qui est diffusé (mode Confidentiel ou Ouvert), passer au suivant, voir ce que voit la salle.',
  ...derived,
  tour: [
    {
      popover: {
        title: 'Régie de la séance',
        description: 'Tout le pilotage de la séance sur un écran ; castez la vue participant sur la TV.',
      },
    },
    ...elementTourSteps('live-regie', elements),
  ],
};
