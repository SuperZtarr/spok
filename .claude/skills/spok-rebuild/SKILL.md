---
name: spok-rebuild
description: Rebuilder l'environnement SPOK après un changement de schéma Prisma, de package partagé, ou quand le dev ne démarre plus. Déclencher quand le schéma DB a changé, quand les types partagés ont changé, ou quand le dev ne démarre plus.
---

# spok-rebuild — Rebuild et réinitialisation SPOK

> **Anti-tunnel** : entre chaque étape, si un message de l'utilisateur est arrivé, l'intégrer avant de poursuivre — il prime sur le déroulé de la skill.
>
> **Dev partagé** (CLAUDE.md, « Une seule session démarre/arrête le dev ») : plusieurs sessions utilisent le même dev.
> Seule la session « Start » lance `pnpm dev:start` / `dev:stop`, `pnpm clean` / `pnpm install` ou touche Docker.
> Toute autre session fait les niveaux 1 et 2, puis demande à Thomas de faire redémarrer le dev par la session Start.

## Choisir le bon niveau

| Situation | Niveau |
|-----------|--------|
| Types `@spok/shared` ou `@spok/database` modifiés | **1 — Packages** |
| Schéma Prisma modifié (`schema.prisma`) | **2 — Schema** |
| Dev ne démarre plus, erreurs de module | **3 — Full rebuild** |

---

## Niveau 1 — Packages seulement

```bash
cd C:/_dev/spok
pnpm build:packages
```

Rebuild `@spok/shared` + `@spok/database`. Suffisant quand seuls les types ou constantes partagés ont changé.

---

## Niveau 2 — Schema Prisma

```bash
cd C:/_dev/spok
pnpm db:generate        # regénère le client Prisma
pnpm db:push            # pousse le schéma vers la DB (dev uniquement, sans migration)
pnpm build:packages     # rebuild les packages qui dépendent du client
```

Utiliser `pnpm db:migrate` à la place de `db:push` si on veut garder un historique de migration.

---

## Niveau 3 — Full rebuild (session Start seulement)

```bash
cd C:/_dev/spok
pnpm build:packages     # shared + database
# typecheck du seul paquet en cause (ex. cd apps/web && npx tsc --noEmit -p .) — le typecheck des 5 paquets est réservé à la MEP
```

Si des erreurs de module persistent après ça (arrête le dev de toutes les sessions — session Start seulement) :

```bash
pnpm dev:stop
pnpm clean              # supprime tous les dist/ et node_modules
pnpm install            # réinstalle tout
pnpm build:packages
```

---

## Après un rebuild

- Session Start : `pnpm dev:stop` puis `pnpm dev:start`.
- Autre session : ne rien relancer ; dire à Thomas « le dev doit être redémarré par la session Start » (schéma Prisma,
  dépendances, `.env`). Simple changement TypeScript/React : rien à faire (rechargement à chaud).
