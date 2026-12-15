/* Aide utilisateur de la régie d'une séance (/live/:spaceId/regie, LiveRegiePage — 2026-12-13, demande Thomas : piloter
   la séance en plein écran plutôt que dans la fenêtre flottante), écrite en éléments d'aide (help/elements.ts) : un
   texte par fonction, repris par le « ? » (PageHelpButton), le tour et le mode Aide. Registre help/pageHelp.ts.
   Libellés tirés de components/live/liveLabels.ts. Couleurs : orange = séance en direct (LIVE_ACTION_CLASS).
   Annonces sans date : live-regie (élément preparation), live-participant-view (élément participant, déplacé de
   live-window le 2026-12-13 avec son bouton), live-regie-preview (élément apercu : rendu d'une carte et non-diffusé
   estompé, 2026-12-13). 2026-12-15 : images des cartes, non diffusées estompées (élément preparation, annonce
   live-regie-card-images) ; encadré réservé en tête de colonne quel que soit l'onglet (élément reserve). */
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';
import { LIVE_LABELS } from '../../components/live/liveLabels';
import { CONFIDENTIAL_STYLE } from '../../components/live/liveStyles';

const elements: HelpElements = {
  entete: {
    title: 'Barre de la régie',
    short: 'La séance, son état et ses commandes.',
    text: `Nom et état de la séance. La flèche revient à l'espace de la séance (fil, invités, présentateurs, compte-rendu). L'animateur y démarre la séance (« ${LIVE_LABELS.start} ») puis la termine (« ${LIVE_LABELS.end} », avec confirmation).`,
    side: 'bottom',
  },
  suivant: {
    title: 'Suivant',
    short: 'Projeter la prochaine ligne non présentée.',
    text: `« ${LIVE_LABELS.next} » projette la ligne qui suit celle à l'écran et n'a pas encore été présentée (les notes du présentateur sont sautées) ; son titre est dans le bouton. Quand il n'y a plus rien après, il reprend une ligne sautée plus haut ; tout présenté, il est grisé. Séance en direct seulement.`,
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
    text: `Chaque ligne de la préparation est une carte : ses images (en grand la première diffusée ; s'il y en a plusieurs, toutes en miniatures dessous — celles qui ne seront pas diffusées sont estompées en gris), titre (↳ pour un sous-élément), espace d'origine, présentateur, heure de présentation et ce qu'elle diffuse. « Projeter » l'affiche à tous ; la carte à l'écran est cerclée d'orange, celles déjà présentées sont pâlies. L'œil règle ce qui est diffusé, × retire la ligne, la poignée la déplace (l'animateur toutes, un présentateur les siennes). « Ajouter des éléments » complète la préparation.`,
    side: 'right',
    changes: [{
      id: 'live-regie-card-images',
      kind: 'evolution',
      text: 'Régie : chaque carte montre toutes les images de l\'élément ; celles qui ne seront pas diffusées sont estompées en gris.',
      date: '2026-12-15',
    }, {
      id: 'live-regie',
      kind: 'new',
      text: 'Séances : la régie pilote la séance en plein écran — la préparation en grandes cartes, « Suivant » pour projeter la ligne d\'après, et ce que voit la salle à côté. Elle s\'ouvre depuis le bandeau de la séance ou la pastille « En direct ».',
      date: '2026-12-14',
    }],
  },
  apercu: {
    title: 'Aperçu d\'une carte',
    short: 'Le rendu d\'un élément avant de le projeter.',
    text: `Cliquez sur une carte (hors de ses boutons) : l'onglet « ${LIVE_LABELS.preview} » montre son rendu à l'écran tel que la salle le verra avec son réglage de diffusion actuel — titre, description si elle est diffusée, images et contenus diffusés. En dessous, en ${CONFIDENTIAL_STYLE.colorName} et estompé en gris, ce qu'elle ne diffuse pas, pour vous seul. « Régler la diffusion » ouvre l'œil de la ligne et l'aperçu suit aussitôt ; « Projeter » l'affiche à tous. Une note du présentateur n'est jamais projetée : l'aperçu montre ce qu'elle fait voir avec l'élément suivant. Seuls l'auteur de la ligne et l'animateur voient son contenu.`,
    side: 'left',
    changes: [{
      id: 'live-regie-preview',
      kind: 'evolution',
      text: 'Régie : cliquez sur une carte pour voir son rendu à l\'écran avant de la projeter, avec ce qu\'elle ne diffuse pas estompé en gris.',
      date: '2026-12-15',
    }],
  },
  ecran: {
    title: 'À l\'écran',
    short: 'Ce que voit la salle.',
    text: `« ${LIVE_LABELS.onScreen} » montre en petit ce que voient les participants. En direct, l'onglet « ${LIVE_LABELS.search} » projette un élément absent de la préparation.`,
    side: 'left',
  },
  reserve: {
    title: 'Réservé, à diffuser',
    short: 'Publier en direct ce que l\'élément à l\'écran garde pour vous.',
    text: `En tête de la colonne de droite, quel que soit l'onglet, tant qu'un élément est à l'écran : l'encadré « Réservé au présentateur », en ${CONFIDENTIAL_STYLE.colorName} — sa description et chacun de ses contenus non diffusés, chacun avec « Diffuser » pour le montrer aussitôt à tous, et « Tout diffuser » ; les notes du présentateur qui le précèdent. Pour l'animateur, les sous-éléments « À révéler ». Rien de réservé : l'encadré n'apparaît pas.`,
    side: 'left',
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Régie de la séance',
  summary: 'Piloter une séance en plein écran : projeter les éléments de la préparation, passer au suivant, voir ce que voit la salle et ce qui vous est réservé.',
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
