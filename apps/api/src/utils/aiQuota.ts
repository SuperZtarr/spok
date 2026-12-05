/*
 * Limite quotidienne des actions IA par utilisateur (AI_DAILY_LIMIT_PER_USER, registre shared aiActions.ts) :
 * la limite gratuite de l'IA (Mistral) appartient à la clé de SPOK et est partagé par tous ; sans cette limite, un seul
 * utilisateur pourrait le vider pour tout le monde.
 * Compteur en mémoire du processus, par jour UTC : remis à zéro au redémarrage de l'API (acceptable : une seule
 * instance, la limite protège d'un usage excessif, ce n'est pas une facturation).
 * Usage (routes/space-ai.ts) : aiQuotaRemaining avant l'appel, recordAiUse APRÈS une réponse réussie (un échec de
 * l'IA ne consomme rien). Le mode admin n'est pas limité (règle admin-mode-all-access) : la route n'appelle rien.
 */
import { AI_DAILY_LIMIT_PER_USER } from '@spok/shared';

const counts = new Map<string, number>();
let currentDay = '';

function dayKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function roll(now: Date): void {
  const day = dayKey(now);
  if (day !== currentDay) {
    counts.clear();
    currentDay = day;
  }
}

export function aiQuotaRemaining(userId: string, now = new Date()): number {
  roll(now);
  return Math.max(0, AI_DAILY_LIMIT_PER_USER - (counts.get(userId) ?? 0));
}

/** Compte une demande réussie ; renvoie les demandes restantes aujourd'hui */
export function recordAiUse(userId: string, now = new Date()): number {
  roll(now);
  counts.set(userId, (counts.get(userId) ?? 0) + 1);
  return aiQuotaRemaining(userId, now);
}

/** Tests uniquement */
export function resetAiQuota(): void {
  counts.clear();
  currentDay = '';
}
