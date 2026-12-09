/*
 * Registre des actions IA (décision Thomas 2026-12-02, spec SPOK cmw24ps14 « fonction de résumé d'un espace ») :
 * source unique des actions qu'un utilisateur peut demander à l'IA sur un espace, et de leurs limites.
 * - AI_ACTION_REGISTRY : une entrée par action — libellé (bouton), description (aide), consignes du prompt (API),
 *   titre de l'élément créé quand on enregistre la réponse. Ajouter une action = une entrée ici ; route
 *   (POST /spaces/:id/ai, z.enum(AI_ACTION_IDS)), bouton et aide en dérivent.
 * - AI_PROVIDER : le service appelé (Mistral AI, offre gratuite « Free mode », depuis le 2026-12-04 ; Gemini abandonné,
 *   clés Google refusées) — nommé dans l'aide (données envoyées) ; label et company s'y insèrent, jamais recopiés.
 * - AI_DAILY_LIMIT_PER_USER : demandes réussies par utilisateur et par jour (le quota gratuit est celui de la clé de
 *   SPOK, partagé par tous) ; mode admin non limité.
 * - AI_PROMPT_MAX_CHARS : taille maximale des données de l'espace envoyées ; au-delà, la liste est tronquée et signalée.
 * Ne pas mettre ici la clé ni le modèle (variables d'environnement de l'API : MISTRAL_API_KEY, MISTRAL_MODEL).
 */

export interface AiActionDefinition {
  id: string;
  /** Libellé du bouton et titre de la fenêtre */
  label: string;
  /** Ce que fait l'action, pour l'aide */
  description: string;
  /** Consignes données à l'IA, placées avant les données de l'espace */
  instructions: string;
  /** Début du titre de l'élément créé par « Enregistrer comme élément » (suivi de la date) */
  savedTitle: string;
}

export const AI_PROVIDER = { id: 'mistral', label: 'Mistral AI', company: 'Mistral AI, société française' } as const;

export const AI_DAILY_LIMIT_PER_USER = 10;

export const AI_PROMPT_MAX_CHARS = 120_000;

export const AI_ACTION_REGISTRY = [
  {
    id: 'space-summary',
    label: 'Résumer avec l\'IA',
    description: 'Synthèse de l\'espace (objet, avancement, points d\'attention) et anomalies de contenu ou de planning repérées.',
    instructions: [
      'Tu es un assistant qui analyse un espace de travail de l\'application SPOK (éléments : projets, tâches, réunions, périodes, notes, articles, questions, process).',
      'Réponds en français, en Markdown simple (titres ##, listes à puces, gras), sans tableau ni code.',
      'Structure ta réponse en trois parties :',
      '## Synthèse — en quelques phrases : l\'objet de l\'espace, ce qui est fait, en cours et à venir.',
      '## Points d\'attention — échéances proches ou dépassées, tâches bloquées, éléments sans responsable, questions ouvertes.',
      '## Anomalies — incohérences de contenu ou de planning : dates incohérentes (fin avant début, enfant hors des dates du parent), tâche terminée sous un parent non commencé, doublons apparents, éléments vides ou mal classés. Écris « Aucune anomalie repérée. » s\'il n\'y en a pas.',
      'Cite les éléments par leur titre. N\'invente rien qui ne figure pas dans les données.',
    ].join('\n'),
    savedTitle: 'Synthèse IA',
  },
] as const satisfies readonly AiActionDefinition[];

export type AiActionId = (typeof AI_ACTION_REGISTRY)[number]['id'];

export const AI_ACTION_IDS = AI_ACTION_REGISTRY.map((a) => a.id) as [AiActionId, ...AiActionId[]];

export function getAiAction(id: AiActionId): AiActionDefinition {
  return AI_ACTION_REGISTRY.find((a) => a.id === id)!;
}

/** Réponse de GET /spaces/:id/ai/quota (compteur affiché avant de lancer) */
export interface AiQuotaStatus {
  /** Analyses restantes aujourd'hui pour l'appelant (null : non limité, mode admin) */
  remaining: number | null;
  /** AI_DAILY_LIMIT_PER_USER */
  limit: number;
}

/** Réponse de POST /spaces/:id/ai */
export interface AiActionResult {
  action: AiActionId;
  /** Réponse de l'IA, en Markdown */
  text: string;
  /** Éléments envoyés à l'IA */
  itemCount: number;
  /** true : l'espace dépassait AI_PROMPT_MAX_CHARS, seuls les premiers éléments ont été envoyés */
  truncated: boolean;
  /** Demandes restantes aujourd'hui pour l'appelant (null : non limité, mode admin) */
  remaining: number | null;
}
