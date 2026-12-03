/**
 * Helper centralisé pour les scripts SPOK.
 * Usage: import { ENV, prodPrisma, localPrisma } from './_env';
 * Les secrets (URLs DB, credentials) viennent du .env racine (gitignoré) — AUCUN secret en dur ici :
 * ce fichier est tracké sur un repo public (fuite corrigée le 2026-07-11, credentials rotés).
 * Clés .env requises : PROD_DATABASE_URL, SPOK_EMAIL, SPOK_PASSWORD (+ DATABASE_URL pour le local).
 * Prod : prodPrisma() passe obligatoirement par le tunnel `pnpm prod:tunnel` (127.0.0.1:25499) — l'hôte public de
 * PROD_DATABASE_URL ne répond plus ; seuls ses identifiants servent. Écriture en prod : sur demande de Thomas.
 */
import { PrismaClient } from '@spok/database';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

// Charge le .env racine (parse manuel, pas de dépendance dotenv)
const rootEnvPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env');
if (fs.existsSync(rootEnvPath)) {
  for (const line of fs.readFileSync(rootEnvPath, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=["']?([^"'\r\n]*)["']?/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

function required(key: string): string {
  const v = process.env[key];
  if (!v) throw new Error(`Variable ${key} absente — la définir dans le .env racine`);
  return v;
}

export const ENV = {
  // Local
  LOCAL_DB_URL: process.env.DATABASE_URL || 'postgresql://spok:spok@localhost:25432/spok?schema=public',
  LOCAL_ADMIN_ID: 'cmlup9ug40000n86xjf96ej3f',
  LOCAL_API: 'http://localhost:3001',
  LOCAL_ADMIN_EMAIL: 'admin@spok.app',
  LOCAL_ADMIN_PASSWORD: 'admin1234',

  // Production — secrets lus depuis .env
  get PROD_DB_URL() { return required('PROD_DATABASE_URL'); },
  PROD_ADMIN_ID: 'cml3q8k60000012gz2ev4dz7r',
  PROD_API: 'https://api.spok.space',
  get PROD_ADMIN_EMAIL() { return required('SPOK_EMAIL'); },
  get PROD_ADMIN_PASSWORD() { return required('SPOK_PASSWORD'); },

  // R2 — secrets lus depuis .env
  get R2_ACCOUNT_ID() { return required('R2_ACCOUNT_ID'); },
  get R2_ACCESS_KEY_ID() { return required('R2_ACCESS_KEY_ID'); },
  get R2_SECRET_ACCESS_KEY() { return required('R2_SECRET_ACCESS_KEY'); },
  R2_BUCKET: 'spok-images',
  get R2_PUBLIC_URL() { return required('R2_PUBLIC_URL'); },

  // Communautés connues
  COMMUNITY_DOCUMENTATIONS: 'cmmtheuzn0005f03nqjf8p238',
  SPACE_DOC_INTERFACE: 'cmmthmtjw000if03nkcpdb7mh',
  SPACE_DOC_ARCHI: 'cmmthmtr7000mf03nkqrv7a3z',
  SPACE_DOC_MODALES: 'cmmts8ab200ajwbfkewwrj2b6',
  SPACE_DOC_PROJET: 'cmluq9mwu0003s9m9jv90v0lg',
};

/** Detect si on tourne en prod (via DATABASE_URL ou --prod flag) */
export const isProd = process.env.DATABASE_URL?.includes('railway') || process.argv.includes('--prod');

/** Admin ID selon l'environnement */
export const ADMIN_ID = isProd ? ENV.PROD_ADMIN_ID : ENV.LOCAL_ADMIN_ID;

/** Port local du tunnel Railway ouvert par `pnpm prod:tunnel` (scripts/prod-tunnel.ps1). */
export const PROD_TUNNEL_PORT = Number(process.env.PROD_TUNNEL_PORT || 25499);

/** Vrai si quelque chose écoute sur 127.0.0.1:port (test synchrone, ~100 ms, via un node enfant). */
function isLocalPortOpen(port: number): boolean {
  const probe = `require('net').connect(${port},'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))`;
  return spawnSync(process.execPath, ['-e', probe], { timeout: 3000 }).status === 0;
}

/** URL de la base de prod réécrite vers le tunnel local (mêmes identifiants, hôte:port = 127.0.0.1:tunnel). */
export function prodTunnelUrl(): string {
  const url = new URL(ENV.PROD_DB_URL);
  url.hostname = '127.0.0.1';
  url.port = String(PROD_TUNNEL_PORT);
  return url.toString();
}

/**
 * Crée un PrismaClient pointant vers la prod, TOUJOURS par le tunnel Railway : l'accès public de
 * PROD_DATABASE_URL est fermé (P1001 depuis 2026-11). Tunnel fermé → erreur explicite au lieu d'un P1001.
 */
export function prodPrisma() {
  if (!isLocalPortOpen(PROD_TUNNEL_PORT)) {
    throw new Error(
      `Tunnel prod fermé (127.0.0.1:${PROD_TUNNEL_PORT}) : lancer « pnpm prod:tunnel » en tâche de fond, ` +
      'puis relancer. S\'il répond « Session Railway expirée », Thomas doit faire « railway login ».',
    );
  }
  return new PrismaClient({ datasources: { db: { url: prodTunnelUrl() } } });
}

/** Crée un PrismaClient pointant vers le local */
export function localPrisma() {
  return new PrismaClient({ datasources: { db: { url: ENV.LOCAL_DB_URL } } });
}
