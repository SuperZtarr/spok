---
name: spok-api
description: Interagir avec l'API SPOK en local ou en prod. Utiliser pour toute opération CRUD sur des items, espaces, communautés via l'API REST SPOK. Déclencher quand on doit créer, lire, modifier ou supprimer des données dans SPOK par script, et AVANT tout accès à la PROD (lire, compter, vérifier des données en prod, base de prod, Railway, tunnel) : la skill dit quel canal prendre et comment l'ouvrir.
---

# spok-api — Interactions avec SPOK

## Priorité : MCP d'abord

Pour les opérations courantes (lecture, création), utiliser les outils MCP directement :

| Opération | Outil MCP |
|-----------|-----------|
| Lister les espaces | `mcp__spok__list_spaces` |
| Lire un espace + items | `mcp__spok__get_space` |
| Rechercher des items | `mcp__spok__search_items` |
| Créer un item | `mcp__spok__create_item` |

Le MCP gère l'auth automatiquement (login + retry 401). Pas de token à gérer.

## Scripts Python — quand le MCP ne suffit pas

Pour les opérations non couvertes par le MCP (PATCH, DELETE, imports en masse, sync prod→dev) :

**Toujours écrire dans un fichier** (`scripts/tmp_spok.py`), jamais inline en bash — les apostrophes du français cassent le quoting shell.

**Règle critique — lire puis agir dans le même script** : ne jamais analyser des IDs dans le contexte Claude pour les utiliser ensuite. Toujours écrire un script qui récupère les données via API, effectue la logique de sélection, puis applique les modifications — tout en une seule passe. Cela évite de brûler des tokens en raisonnement intermédiaire et garantit des IDs exacts.

```python
# Bon exemple : récupère les items, filtre par titre, PATCH en une passe
items = api(token, 'GET', f'/spaces/{space_id}/items?pageSize=200')['data']
for item in items:
    if 'typecheck' in item['title'].lower():
        api(token, 'PATCH', f'/spaces/{space_id}/items/{item["id"]}', {'status': 'done'})
```

```python
import subprocess, json

def api(token, method, path, data=None, base="http://localhost:3001"):
    args = ['curl', '-s', '-X', method,
            '-H', f'Authorization: Bearer {token}',
            '-H', 'Content-Type: application/json',
            f'{base}{path}']
    if data:
        args += ['-d', json.dumps(data)]
    r = subprocess.run(args, capture_output=True, text=True, timeout=30)
    return json.loads(r.stdout)

def login(email='admin@spok.app', password='admin1234', base='http://localhost:3001'):
    r = subprocess.run(
        ['curl', '-s', '-X', 'POST',
         '-H', 'Content-Type: application/json',
         '-d', json.dumps({'email': email, 'password': password}),
         f'{base}/auth/login'],
        capture_output=True, text=True, timeout=30
    )
    return json.loads(r.stdout)['tokens']['accessToken']
```

## Routes REST (pour scripts uniquement)

| Opération | Route |
|-----------|-------|
| Login | `POST /auth/login` |
| Lister espaces | `GET /spaces` |
| Lister items | `GET /spaces/:spaceId/items` → `data['data']` |
| Créer item | `POST /spaces/:spaceId/items` |
| Modifier item | `PATCH /spaces/:spaceId/items/:itemId` |
| Supprimer item | `DELETE /spaces/:spaceId/items/:itemId` |

**Route inexistante** : `PATCH /items/:id` — toujours inclure le spaceId.

## Credentials

**JAMAIS de secret en dur dans un fichier tracké** — ce repo est public (fuite corrigée le 2026-07-11, tout a été roté).

| Env | URL | Où sont les credentials |
|-----|-----|------------------------|
| Local | `http://localhost:3001` | `admin@spok.app` / `admin1234` (compte de dev, non secret) |
| Prod | `https://api.spok.space` | `.env` racine (gitignoré) : `SPOK_EMAIL`, `SPOK_PASSWORD` |

Rappel CLAUDE.md : ne jamais appeler `api.spok.space` directement (curl, fetch, script) — les opérations prod passent par le MCP ou par la base via le tunnel (ci-dessous).

## Accéder à la PROD — deux canaux, rien d'autre (décision Thomas 2026-12-03)

| Besoin | Canal |
|---|---|
| Lire / créer / modifier des éléments, espaces, tags, relations (ce qu'un utilisateur ferait) | **MCP SPOK** (`mcp__spok__*`) — toujours disponible, rien à ouvrir |
| Compter, filtrer par créateur, lire les tables d'administration, volumétrie, migration, backfill | **Base de prod par le tunnel Railway** + `prodPrisma()` |

**Base de prod — procédure (marche à chaque fois) :**
1. Lancer `pnpm prod:tunnel` **en tâche de fond** (`run_in_background: true`). Il vérifie la session Railway puis ouvre
   le tunnel sur `127.0.0.1:25499`. Sa sortie ne montre jamais le mot de passe.
   - « Tunnel déjà ouvert » → continuer.
   - « Session Railway expirée » → **seul Thomas** peut lancer `railway login` ; le lui demander, puis relancer.
2. Lancer le script : `npx tsx apps/api/scripts/mon-script.ts` (depuis la racine). `prodPrisma()` passe d'office par
   le tunnel ; tunnel fermé → erreur explicite (« Tunnel prod fermé… »), jamais un P1001.
3. Arrêter la tâche du tunnel une fois fini.

**Ne jamais** : utiliser `PROD_DATABASE_URL` tel quel (accès public fermé depuis 2026-11 → P1001), demander à Thomas de
rouvrir l'accès public, afficher la sortie de `railway connect` (mot de passe), écrire en prod sans demande explicite.

## Accès Prisma direct (sans serveur)

Helper `apps/api/scripts/_env.ts` (charge le `.env` racine) :

```typescript
// apps/api/scripts/mon-script.ts
import { prodPrisma, localPrisma, ENV } from './_env';

const dev = localPrisma();    // postgresql://spok:spok@localhost:25432/spok
const prod = prodPrisma();    // identifiants de PROD_DATABASE_URL, via le tunnel 127.0.0.1:25499 (pnpm prod:tunnel)

// Exécuter : cd C:/_dev/spok && npx tsx apps/api/scripts/mon-script.ts
```
