/* Aide utilisateur du bloc « Question » (QuestionPanel : fiche d'un élément Question et fenêtre en direct d'une séance),
   écrite en éléments d'aide (help/elements.ts) — registre help/pageHelp.ts, clé 'question'.
   Étapes numérotées (2026-11-11) : éléments « 1. Réponses possibles », « 2. Votes », « 3. Conclure » (clé issue), comme le bloc.
   Issues (2026-11-21) : Tranchée = réponse du groupe (decide), Arbitrée = décision d'une autorité (arbitrate,
   decideOther) ; meaning_<statut> = sens affiché sous chaque issue (QuestionStatusField) ; doneGroup / doneArbitrated
   = bandeau d'une question close ; concludeLead = phrase sous « Conclure ».
   hints : rappels fonctionnels de chaque action à effet (voter, retenir, noter une issue, rouvrir, retirer une
   réponse, choix multiple, modèle de réponse (template ; templatesLead = intitulé de la ligne), lier / délier un élément, ouvrir l'élément lié — réponses enregistrées au fil de l'eau ; statusDecided = bouton « Tranchée » du champ Statut, QuestionStatusField),
   vérifiés dans apps/api/src/routes/item-question.ts ; fields : phrases à lire avant d'agir (en ligne visible).
   Inviter à répondre (2026-12-09) : élément invite, hints invite / inviteConfirm / inviteDone / inviteNobody / inviteLast ;
   2026-12-18 : case « Envoyer aussi un mail » (inviteEmail) et relance des non-répondants (remind / remindConfirm /
   remindDone / remindNobody) ;
   délai entre deux invitations tiré de @spok/shared (QUESTION_INVITE_COOLDOWN_MINUTES). */
import { QUESTION_INVITE_COOLDOWN_MINUTES } from '@spok/shared';
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';

const elements: HelpElements = {
  options: {
    title: '1. Réponses possibles',
    short: 'Les réponses proposées, préparées à l\'avance.',
    text: 'Le titre de l\'élément est la question ; ses réponses possibles se préparent en premier, dès que le type Question est choisi (la fiche s\'enregistre d\'elle-même). Qui peut modifier la question les ajoute, les corrige ou les réordonne : chaque réponse est enregistrée dès qu\'on quitte son champ (Entrée passe à la suivante), sans bouton. Tant que personne n\'a voté, « Partir d\'un modèle » remplace la liste d\'un clic (Oui / Non / NSP, échelle d\'accord, Go / No-go), à corriger ensuite si besoin. Une réponse corrigée garde ses votes ; en retirer une qui a des votes demande une confirmation. Une réponse peut être liée à un élément existant (bouton lien) : son titre ouvre alors la fiche de l\'élément, pour qui y a accès ; supprimer l\'élément retire le lien, la réponse reste. « Choix multiple » permet à chacun de cocher plusieurs réponses.',
    side: 'top',
    changes: [
      { id: 'question-templates', kind: 'new', text: 'Modèles de réponse : tant que personne n\'a voté, les réponses possibles se remplissent d\'un clic avec Oui / Non / NSP, une échelle d\'accord ou Go / No-go.', date: '2026-11-12' },
      { id: 'question-option-item-ref', kind: 'new', text: 'Une réponse possible peut renvoyer à un élément existant (fournisseur, projet, document…) : son titre ouvre la fiche de l\'élément.', date: '2026-11-11' },
      { id: 'question-type', kind: 'new', text: 'Nouveau type Question : options préparées, votes des membres et issue notée en un clic, y compris en séance.', date: '2026-11-08' },
      { id: 'question-steps', kind: 'evolution', text: 'Question plus simple : la fiche s\'enregistre dès le choix du type, le bloc suit trois étapes (réponses possibles, enregistrées au fil de la saisie, votes, issue), « Retenir » sur chaque réponse, et le statut se choisit aussi dans la fiche. La Question rejoint l\'Article dans le groupe « Compositions ».', date: '2026-11-11' },
    ],
  },
  vote: {
    title: '2. Votes',
    short: 'Chaque membre choisit sa réponse ; le responsable valide celle du groupe ou arbitre.',
    text: 'Chaque membre qui peut contribuer choisit une réponse (ou plusieurs en choix multiple) et la change tant que la question est ouverte. Le décompte est nominatif ; la réponse en tête est mise en avant, avec un badge « Unanimité » si tous les votants (au moins deux) l\'ont choisie. Une autre réponse s\'écrit en commentaire. Un visiteur voit le décompte sans voter. Le responsable de la question conclut sur la ligne d\'une réponse : « Valider la réponse du groupe » (sur la réponse en tête : la question est Tranchée) ou « Arbitrer » (sur n\'importe quelle réponse : il décide lui-même, la question est Arbitrée).',
    side: 'top',
  },
  issue: {
    title: '3. Conclure',
    short: 'Ce qui a été conclu, et par qui.',
    text: 'L\'issue est le statut de la question : Ouverte (on vote encore), Reportée (même question mise en attente, avec une date de reprise possible ; « Rouvrir » pour la reprendre), Tranchée (réponse du groupe : celle en tête des votes), Arbitrée (une autorité — responsable, manager, MJ — décide, même contre les votes ou par une réponse écrite) ou Sans conclusion (close sans réponse). Une ligne de précision est possible. Le même statut se choisit dans le champ Statut de la fiche complète, où le sens de chaque issue est écrit sous son nom.',
    side: 'top',
    changes: [{ id: 'question-conclude', kind: 'evolution', text: 'Question : on conclut clairement. « Valider la réponse du groupe » sur la réponse en tête des votes (Tranchée) ou « Arbitrer » sur n\'importe quelle réponse (nouvelle issue Arbitrée : décision d\'une autorité). « Reporter » garde la même question, avec une date de reprise. Le sens de chaque issue est écrit à l\'écran, et les couleurs suivent celles des tâches.', date: '2026-11-25' }],
  },
  invite: {
    title: 'Inviter à répondre',
    short: 'Prévenir les membres qu\'une réponse est attendue.',
    text: `Tant que la question est ouverte, qui peut la modifier invite les membres à répondre : chacun de ceux qui peuvent voter reçoit une notification. Cochez « Envoyer aussi un mail » pour leur envoyer en plus un mail avec un bouton vers la question — sauf à ceux qui ont choisi de ne pas en recevoir (Profil › Notifications, « Invitations à répondre à une question ») ; décochée, aucun mail ne part. Préparer la question ne prévient personne : rien n'est envoyé avant votre confirmation. Après une première invitation, « Relancer les non-répondants » prévient seulement ceux qui n'ont pas encore voté, avec le même choix du mail. Vous n'êtes pas prévenu vous-même. La dernière invitation (qui, quand) reste affichée ; un nouvel envoi est possible ${QUESTION_INVITE_COOLDOWN_MINUTES} minutes après le précédent. En séance, on invite depuis la question d'origine.`,
    side: 'top',
    changes: [{ id: 'question-invite', kind: 'new', text: 'Question : « Inviter à répondre » prévient les membres par une notification, et par mail si vous le cochez ; « Relancer les non-répondants » rappelle ceux qui n\'ont pas encore voté.', date: '2026-12-18' }],
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Question',
  summary: 'Une question préparée à l\'avance avec ses options de réponse : les membres votent, puis son responsable (en séance, l\'animateur) note l\'issue.',
  ...derived,
  hints: {
    ...derived.hints,
    vote: 'Enregistre votre choix, visible par tous avec votre nom. Vous pouvez le changer tant que la question est ouverte ; il est figé dès qu\'une issue est notée. Il ne tranche pas la question.',
    voteClear: 'Retire votre vote.',
    unanimous: 'Tous les votants (au moins deux) ont choisi cette option. C’est une indication : la question n’est pas tranchée pour autant, l’issue reste à noter.',
    decide: 'Réponse du groupe : note la question « Tranchée » avec cette réponse, en tête des votes. Les votes sont figés. Réversible : « Rouvrir » efface l\'issue.',
    arbitrate: 'Arbitrage : vous décidez de cette réponse, quel que soit le résultat des votes. La question est « Arbitrée » à votre nom, les votes sont figés. Réversible : « Rouvrir » efface l\'issue.',
    statusDecided: 'Tranchée = la réponse du groupe : ce bouton amène aux votes, où « Valider la réponse du groupe » est sur la réponse en tête.',
    statusArbitrated: 'Arbitrée = une autorité décide : ce bouton amène aux votes, où « Arbitrer » est sur chaque réponse (ou arbitrez par une réponse écrite dans « Conclure »).',
    decideOther: 'Arbitrage par une réponse écrite, hors des réponses possibles : la question est « Arbitrée » à votre nom. Les votes sont figés.',
    postpone: 'Met la question en attente (« Reportée ») : c\'est la même question, réponses et votes gardés, votes figés. La date de reprise, si vous en donnez une, devient son échéance. « Rouvrir » la reprend. En séance, elle est reprise dans la préparation de la suite.',
    noConclusion: 'Clôt la question sans réponse (« Sans conclusion ») : une issue normale quand l\'échange n\'aboutit pas. Les votes sont figés ; « Rouvrir » la reprend.',
    doneGroup: 'Réponse du groupe',
    doneArbitrated: 'Arbitrée par {who}',
    resumeLabel: 'Reprise le',
    pickAnswer: 'Choisissez la réponse dans les votes : « Valider la réponse du groupe » ou « Arbitrer ».',
    meaning_question_open: 'on vote encore',
    meaning_question_postponed: 'en attente, à reprendre',
    meaning_question_decided: 'réponse du groupe',
    meaning_question_arbitrated: 'décision d\'une autorité',
    meaning_question_no_conclusion: 'close sans réponse',
    reopen: 'Remet la question « Ouverte » : l\'issue et sa précision sont effacées, les votes redeviennent modifiables.',
    note: 'Enregistre la ligne de précision avec l\'issue actuelle.',
    templatesLead: 'Partir d\'un modèle :',
    template: 'Remplace toutes les réponses possibles par celles du modèle et les enregistre tout de suite, en choix unique ; vous pouvez ensuite les corriger, en ajouter ou en retirer. Proposé tant que personne n\'a voté. Réponses :',
    removeOption: 'Retire cette réponse possible, tout de suite. Si elle a déjà des votes, une confirmation est demandée : ses votes sont perdus.',
    removeVotes: 'Cette réponse a {n} vote(s) : ils seront perdus si vous la retirez.',
    linkItem: 'Lie cette réponse à un élément existant (cet espace, la communauté ou tous vos espaces). Une réponse vide prend son titre. Enregistré tout de suite ; seuls ceux qui ont accès à l\'élément le voient.',
    unlinkItem: 'Retire le lien vers l\'élément, tout de suite. La réponse garde son texte et ses votes.',
    openRef: 'Ouvre la fiche de l\'élément lié à cette réponse.',
    refHidden: 'Élément lié auquel vous n\'avez pas accès',
    multiple: 'Enregistré tout de suite. Choix multiple : chacun peut cocher plusieurs réponses. Repasser en choix unique ne garde que le dernier vote de chacun.',
    liveCopy: 'En séance, l\'issue notée par l\'animateur est aussi reportée sur la question d\'origine s\'il peut la modifier.',
    invite: 'Prévient chaque membre qui peut voter (sauf vous) par une notification ; le mail est en option. Une confirmation est demandée avant l\'envoi.',
    inviteConfirm: 'Envoyer une notification à tous les membres qui peuvent voter ?',
    inviteEmail: 'Coché : un mail part aussi, avec un bouton vers la question (sauf à qui a refusé ces mails dans son profil). Décoché : notification seule, aucun mail.',
    remind: 'Prévient de nouveau, par une notification (mail en option), seulement les membres qui n\'ont pas encore voté. Une confirmation est demandée avant l\'envoi.',
    remindConfirm: 'Relancer les membres qui n\'ont pas encore voté ?',
    remindDone: '{n} membre(s) relancé(s).',
    remindNobody: 'Tous les membres ont déjà répondu : personne n\'a été relancé.',
    inviteDone: '{n} membre(s) invité(s) à répondre.',
    inviteNobody: 'Aucun autre membre ne peut voter dans cet espace : personne n\'a été prévenu.',
    inviteLast: 'Dernière invitation le {when}, par {who}.',
  },
  fields: {
    concludeLead: 'Validez une réponse dans les votes (réponse du groupe ou arbitrage), ou concluez autrement :',
    comment: 'Une réponse qui n\'est pas dans la liste ? Écrivez-la en commentaire de la question.',
    frozen: 'Question close : les votes sont figés.',
    unsaved: 'Enregistrement de la question…',
    noOptions: 'Aucune réponse possible pour le moment.',
    optionsAutosave: 'Chaque réponse est enregistrée dès que vous quittez son champ ; Entrée passe à la réponse suivante.',
  },
  tour: [
    {
      popover: {
        title: 'Question',
        description: 'Une question préparée à l\'avance : on y répond en votant, puis on note ce qui a été conclu.',
      },
    },
    ...elementTourSteps('question', elements),
  ],
};
