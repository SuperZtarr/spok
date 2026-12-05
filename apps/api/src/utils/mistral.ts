/*
 * Appel à Mistral AI (API La Plateforme, offre gratuite « Free mode ») pour les actions IA (registre shared
 * aiActions.ts, route routes/space-ai.ts). Remplace Gemini (2026-12-04, décision Thomas : les clés « AQ. » de Google
 * étaient refusées, 401 ACCESS_TOKEN_TYPE_UNSUPPORTED). Appel REST direct, sans SDK : un seul point d'entrée,
 * generateWithMistral(prompt).
 * Configuration (variables d'environnement de l'API, fichier apps/api/.env en local — jamais côté navigateur) :
 *   MISTRAL_API_KEY : clé de SPOK (console.mistral.ai → API Keys ; absente → isMistralConfigured() = false, la route répond 503) ;
 *   MISTRAL_MODEL   : modèle appelé (défaut MISTRAL_DEFAULT_MODEL).
 * Erreurs : AiProviderError avec reason 'quota' (429 : limite gratuite de la clé atteinte, partagée par tous les
 * utilisateurs) ou 'failed' (autre erreur, délai dépassé, réponse vide). Le message n'expose jamais la clé.
 * Avec l'offre gratuite, le service peut utiliser les données envoyées : l'aide le dit (businessRules ai-data-sent-to-provider).
 */

export const MISTRAL_DEFAULT_MODEL = 'mistral-small-latest';
const MISTRAL_TIMEOUT_MS = 90_000;

export class AiProviderError extends Error {
  constructor(public readonly reason: 'quota' | 'failed', message: string) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export function isMistralConfigured(): boolean {
  return !!process.env.MISTRAL_API_KEY;
}

export async function generateWithMistral(prompt: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const key = process.env.MISTRAL_API_KEY;
  if (!key) throw new AiProviderError('failed', 'IA non configurée');
  let response: Response;
  try {
    response = await fetchImpl('https://api.mistral.ai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.MISTRAL_MODEL || MISTRAL_DEFAULT_MODEL,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
      }),
      signal: AbortSignal.timeout(MISTRAL_TIMEOUT_MS),
    });
  } catch {
    throw new AiProviderError('failed', 'L\'IA n\'a pas répondu à temps. Réessayez dans un moment.');
  }
  if (response.status === 429) {
    throw new AiProviderError('quota', 'La limite gratuite de l\'IA est atteinte pour le moment. Réessayez plus tard.');
  }
  if (!response.ok) {
    throw new AiProviderError('failed', `L'IA a renvoyé une erreur (${response.status}). Réessayez dans un moment.`);
  }
  const body = await response.json().catch(() => null) as
    { choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }> } | null;
  const content = body?.choices?.[0]?.message?.content;
  // content est une chaîne ; certains modèles renvoient une liste de morceaux (texte et raisonnement) : on garde le texte
  const text = (typeof content === 'string'
    ? content
    : (content ?? []).filter((c) => c.type === 'text' || c.type === undefined).map((c) => c.text ?? '').join('')).trim();
  if (!text) throw new AiProviderError('failed', 'L\'IA n\'a renvoyé aucune réponse. Réessayez dans un moment.');
  return text;
}
