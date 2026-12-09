/* Aide utilisateur de la fenêtre « Résumer avec l'IA » (AiSummaryButton, barre d'outils de l'espace), écrite en éléments
   d'aide (help/elements.ts) : un texte par fonction, repris par le « ? » (PageHelpButton), le tour, le mode Aide et les
   rappels (pageHint : clés lancer, compteur, enregistrer — à ne pas renommer). Rappels écrits d'après apps/api/src/routes/space-ai.ts
   et utils/aiSpacePrompt.ts (données envoyées, limites) : à revoir si la route change. Service, limite du jour et
   libellés : registre shared aiActions.ts (jamais recopiés ici). Registre help/pageHelp.ts. */
import { AI_ACTION_REGISTRY, AI_DAILY_LIMIT_PER_USER, AI_PROVIDER } from '@spok/shared';
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';

const summary = AI_ACTION_REGISTRY.find((a) => a.id === 'space-summary')!;

const elements: HelpElements = {
  lancer: {
    title: 'Lancer l\'analyse',
    short: `Envoie à ${AI_PROVIDER.label} les éléments de cet espace (titres, types, statuts, dates, assignés, tags, relations, descriptions) et affiche sa réponse. Rien n'est modifié dans l'espace.`,
    text: `${summary.description} Sont envoyés : le nom et la description de l'espace, et pour chaque élément de cet espace (pas ses sous-espaces) son titre, son type, son statut, sa priorité, ses dates, son assigné, ses tags, ses relations et le début de sa description. Jamais les fichiers, images, contributions, adresses e-mail ni données sécurisées. L'IA est celle de ${AI_PROVIDER.company} ; son service gratuit peut utiliser les données reçues pour améliorer ses modèles : n'analysez pas un espace confidentiel. ${AI_DAILY_LIMIT_PER_USER} analyses par jour et par personne ; une analyse qui échoue ne compte pas. Le service gratuit a aussi sa propre limite, commune à tous : si elle est atteinte, réessayez plus tard. Un très gros espace est tronqué, et la réponse le signale.`,
    target: '[data-tour="ai-summary-run"]',
    side: 'top',
  },
  compteur: {
    title: 'Analyses restantes',
    short: `Nombre d'analyses qu'il vous reste aujourd'hui (${AI_DAILY_LIMIT_PER_USER} par jour et par personne). À zéro, le bouton est grisé jusqu'au lendemain.`,
    text: `Chaque personne dispose de ${AI_DAILY_LIMIT_PER_USER} analyses réussies par jour ; une analyse qui échoue ne compte pas, et le compteur repart à ${AI_DAILY_LIMIT_PER_USER} chaque jour. En mode admin, les analyses ne sont pas limitées. Le service gratuit de ${AI_PROVIDER.label} a aussi sa propre limite, commune à tous, qui ne peut pas être connue à l'avance : si elle est atteinte, un message le dit, réessayez plus tard.`,
    changes: [{ id: 'ai-summary-quota-counter', kind: 'evolution', text: 'Résumer avec l\'IA affiche dès l\'ouverture le nombre d\'analyses qu\'il vous reste aujourd\'hui.', date: '2026-12-09' }],
    target: '[data-tour="ai-summary-quota"]',
    side: 'top',
  },
  reponse: {
    title: 'Réponse de l\'IA',
    short: 'La synthèse de l\'espace, les points d\'attention et les anomalies repérées.',
    text: 'Trois parties : une synthèse de l\'espace, les points d\'attention (échéances, blocages, éléments sans responsable, questions ouvertes) et les anomalies de contenu ou de planning (dates incohérentes, doublons…). L\'IA peut se tromper : vérifiez avant d\'agir. « Copier » met la réponse dans le presse-papier ; « Relancer » refait l\'analyse (une demande de plus).',
    target: '[data-tour="ai-summary-result"]',
    side: 'top',
  },
  enregistrer: {
    title: 'Enregistrer comme élément',
    short: `Crée dans cet espace un élément « ${summary.savedTitle} du … » qui contient la réponse. Il se modifie ou se supprime comme les autres.`,
    text: `Garde la réponse dans l'espace : un nouvel élément « ${summary.savedTitle} » daté du jour, dont la description est la réponse mise en forme. Réservé aux personnes qui peuvent écrire dans l'espace.`,
    target: '[data-tour="ai-summary-save"]',
    noZone: true,
    side: 'top',
  },
};

export const help: HelpEntry = {
  title: summary.label,
  summary: `Demande à ${AI_PROVIDER.label} une synthèse de l'espace et la liste des anomalies qu'il repère.`,
  ...helpFromElements(elements),
  tour: [
    {
      popover: {
        title: summary.label,
        description: 'Lancez l\'analyse, lisez la réponse, puis copiez-la ou gardez-la comme élément de l\'espace.',
      },
    },
    ...elementTourSteps('ai-summary', elements),
  ],
};
