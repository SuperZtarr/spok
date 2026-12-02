/*
 * Appel à Gemini (API Google AI Studio, offre gratuite) pour les actions IA (registre shared aiActions.ts,
 * route routes/space-ai.ts). Appel REST direct, sans SDK : un seul point d'entrée, generateWithGemini(prompt).
 * Configuration (variables d'environnement de l'API, jamais côté navigateur) :
 *   GEMINI_API_KEY : clé de SPOK (absente → isGeminiConfigured() = false, la route répond 503) ;
 *   GEMINI_MODEL   : modèle appelé (défaut GEMINI_DEFAULT_MODEL) — à changer ici sans code quand Google retire un modèle.
 * Erreurs : AiProviderError avec reason 'quota' (429 : quota gratuit de la clé épuisé, partagé par tous les
 * utilisateurs) ou 'failed' (autre erreur, délai dépassé, réponse vide ou bloquée). Le message n'expose jamais la clé.
 * Avec l'offre gratuite, Google peut utiliser les données envoyées : l'aide le dit (businessRules ai-data-sent-to-google).
 */

export const GEMINI_DEFAULT_MODEL = 'gemini-2.5-flash';
const GEMINI_TIMEOUT_MS = 90_000;

export class AiProviderError extends Error {
  constructor(public readonly reason: 'quota' | 'failed', message: string) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export function isGeminiConfigured(): boolean {
  return !!process.env.GEMINI_API_KEY;
}

export async function generateWithGemini(prompt: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiProviderError('failed', 'IA non configurée');
  const model = process.env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL;
  let response: Response;
  try {
    response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3 },
      }),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    });
  } catch {
    throw new AiProviderError('failed', 'L\'IA n\'a pas répondu à temps. Réessayez dans un moment.');
  }
  if (response.status === 429) {
    throw new AiProviderError('quota', 'Le quota gratuit de l\'IA est atteint pour le moment. Réessayez plus tard (il se renouvelle chaque jour).');
  }
  if (!response.ok) {
    throw new AiProviderError('failed', `L'IA a renvoyé une erreur (${response.status}). Réessayez dans un moment.`);
  }
  const body = await response.json().catch(() => null) as
    { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> } | null;
  const text = (body?.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
  if (!text) throw new AiProviderError('failed', 'L\'IA n\'a renvoyé aucune réponse. Réessayez dans un moment.');
  return text;
}
