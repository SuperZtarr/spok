---
name: spok-dev
description: Cycle de développement SPOK — à invoquer à CHAQUE demande de modification de code (fonctionnalité, correctif, retouche d'interface, refactor, route API, vue, page, modale, bouton), avant de lire ou toucher le code. Distingue micro-correction (sans plan à valider) et changement (spec, plan validé, trois couches de documentation via spok-doc), tests ciblés, liste de contrôle « terminé » ; ne commite jamais — le lot fini est inscrit « PRÊT POUR MEP » pour la session MEP. Impose la centralisation des référentiels (une seule source par liste de valeurs, tout le reste dérivé). Ne pas utiliser pour une simple question sans modification, ni pour le déploiement (spok-deploy).
---

# spok-dev — Cycle de développement SPOK

Une modification n'est **terminée** que lorsque la spec SPOK et la doc technique dans le code sont à jour (décision
Thomas 2026-10-14). L'**aide utilisateur ne bouge que pour une fonction nouvelle** ou un texte devenu faux (décision
Thomas 2026-12-20, filtre : `spok-doc`, couche 3). Cette skill est la seule porte d'entrée du code : elle appelle `spok-doc` avant et après.

> Anti-tunnel : un message de Thomas en cours de route prime — reformuler son impact en une phrase, l'intégrer,
> continuer. Découverte qui élargit le périmètre → signaler avant de traiter.

## 0. Niveau du changement (décision Thomas 2026-10-23)

- **Micro-correction** — moins d'une vingtaine de lignes, aucun nouveau comportement (libellé, placement, bug
  local évident) : pas de plan à valider, dire en une phrase ce qui change puis le faire. Si elle touche un
  composant, **demander à Thomas** si on actualise sa spec SPOK au lieu de dérouler la section 3 d'office. Jamais
  d'aide utilisateur pour une micro-correction, sauf texte devenu faux. En-tête du fichier et tests ciblés restent obligatoires.
- **Changement** — tout le reste (nouveau comportement, plusieurs fichiers, choix d'architecture) : cycle complet
  ci-dessous (spec, plan validé, documentation).
- Doute sur le niveau → c'est un changement.

## 1. Avant de coder

1. **Invoquer `spok-doc`** (`Skill({ skill: "spok-doc" })`) et lire l'item SPOK du composant concerné
   (`mcp__spok__search_items`) — la spec fait foi, pas le code.
   - Item absent → le signaler à Thomas.
   - Code ≠ spec → signaler la divergence, ne pas suivre le code silencieusement.
2. **Skill de domaine** si concernée : `spok-menu` (menus, barres d'outils, vues), `spok-layout` (header, sidebar,
   bandeau), `docs/ARCHITECTURE.md` (vues, stores, hooks, SpacePage).
3. **Plan** : exposer ce qui va être fait et pourquoi, avec une ligne **« Aide : rien »** (cas normal) ou, pour une
   fonction nouvelle, le **texte exact** de l'aide et de l'annonce. Un « ok pour la doc » ne couvre pas l'aide. Puis attendre la validation de Thomas. Pas de code avant.

## 1 bis. Centralisation des référentiels (décision Thomas 2026-11-13)

Constat qui l'a motivée : les modes d'interface étaient décrits par 7 listes dans 5 fichiers, et leurs favoris
étaient recopiés en texte dans les infobulles, `businessRules.ts` et l'aide. Changer un favori obligeait à toucher
7 endroits, et l'interface devenait incompréhensible.

**Règle : toute liste de valeurs a UNE seule source ; tout le reste en est dérivé.**
Vues, catégories, modes, contextes de communauté, types, statuts, menus, icônes, rôles, visibilités…

- **Où vit la source** : un registre dans `packages/shared/src/constants/` (un fichier par référentiel, une entrée
  par valeur portant TOUTES ses propriétés : libellé, description, options, valeurs liées). Exception : ce qui
  dépend de React (icônes Lucide) vit dans UN module web (`apps/web/src/constants/`), jamais recopié par composant.
- **Avant d'ajouter une constante, une union de types ou un `Record` de valeurs** : chercher le registre existant
  (`Grep` sur les valeurs, ex. `'FORUM'`, `'kanban'`). Il existe → l'étendre. Il n'existe pas → le créer dans
  shared et y brancher les usages, pas une liste locale de plus.
- **Dérivés, jamais recopiés** : types TypeScript (`typeof REGISTRY[number]['id']`, `as const satisfies`), schémas
  zod de l'API (`z.enum(LISTE)`), options des formulaires, boutons, libellés, tables de correspondance.
- **Textes qui énumèrent des valeurs** (infobulles, aide, `businessRules.ts`, en-têtes) : générés depuis le registre
  par une fonction, jamais une énumération écrite à la main. Le texte écrit à la main dit le principe, pas la liste.
  Exception : la spec SPOK, qui énonce l'intention (elle peut lister).
- **Enum Prisma** : la base reste la source des valeurs stockées ; le registre shared les reprend, et un test API
  vérifie qu'ils correspondent (pas de dérive silencieuse).
- **Un test de cohérence par registre** : chaque référence d'un registre à un autre existe (ex. favori d'un mode
  → vue du registre des vues, clé de menu masquée → `MENU_REGISTRY`).
- **Code existant dupliqué** : toucher un fichier qui recopie une liste → le signaler à Thomas et proposer de le
  brancher sur le registre dans le même lot (ou un lot dédié), au lieu d'ajouter la nouvelle valeur aux copies.
- **Plan** (§ 1.3) : dire quel registre porte chaque nouvelle valeur. Un plan qui ajoute une liste locale n'est
  pas présentable.

## 1 ter. Couleurs standardisées (décision Thomas 2026-12-04)

Une couleur dit une **famille de sens**, la même dans toutes les vues, pages et modales. Toute couleur posée sur un
bouton, une zone, une vignette ou un libellé suit ce tableau et vient de sa source — jamais une classe Tailwind de
couleur recopiée dans un composant (`bg-blue-600`, `bg-violet-600`, `text-red-700`…). Application du § 1 bis aux couleurs.

| Sens | Couleur | Source unique |
|---|---|---|
| Ajouter des éléments (Nouveau, Modèle, Ajouter un enfant, Ajouter…) | bleu | `ACTION_COLOR.add`, `ACTION_BUTTON_CLASS.add`, `ACTION_ICON_COLOR.add` (`constants/actionColors.ts`) ; `family: 'add'` dans `itemActions.ts` / `ItemActionMenu` |
| Réorganiser la disposition, recadrer (Réorganiser, Réordonner, Tout voir) | violet | `ACTION_*.reorganize` ; cadrage = composant `ui/FitViewButton` |
| Ordre d'affichage (Position, A→Z), options oui / non | gris (état actif foncé) | jetons `index.css` ; options = composant `ui/ViewToggle` |
| Réservé à l'administration | rouge | `ADMIN_ONLY_COLOR` |
| Enregistrer / modifié non enregistré | orange | `SAVE_COLOR` (`constants/actionColors.ts`, ex. cadrage de la couverture) ; boutons du pied d'`ItemEditModal` (encore en dur), `CHANGED_ZONE` / `CHANGED_RING` (même fichier) |
| Séance en direct | orange foncé | `LIVE_ACTION_CLASS` (`components/live/liveStyles.ts`) |
| État d'une séance (espace de séance) : préparation / direct / terminée | bleu ○ / orange ● / gris ✓ | `LIVE_STATUS_STYLE` (`components/live/liveStyles.ts`, validé Thomas 2026-12-05) |
| Confidentiel (mode « Confidentiel » de la régie d'une séance ; jamais sur une image) | rouge clair | `CONFIDENTIAL_STYLE` (`components/live/liveStyles.ts`, demande Thomas 2026-12-05, revue 2026-12-19) |
| Déjà diffusé en séance (carte, image, composant : cadre vert et coche) | vert | `DIFFUSED_STYLE` (`components/live/liveStyles.ts`, validé Thomas 2026-12-19) ; à l'écran en ce moment = orange, `ON_SCREEN_STYLE` |
| Filtre ou Aperçu actif | ambre | bloc Filtre de `SpaceToolbar` (skill `spok-menu`) |
| Zone renseignée de la fiche | bleu léger | `filledZone` (`ItemEditModal`) |
| Supprimer, action dangereuse | rouge | variante `danger` / `destructive` (`ItemActionMenu`, `ConfirmModal`) |
| Type d'un élément | teinte du type | `getTypeColor` / `getTypeHex` / `TYPE_HUE_PALETTE` (`constants/ui.ts`, depuis `ITEM_TYPE_REGISTRY`) |
| Statut | teinte du statut | `getStatusHex` + configuration des statuts de la communauté |
| Priorité | rouge / orange / bleu / gris | `PRIORITIES` (`constants/ui.ts`) ; contour + fond des vignettes = `cardFrameClass` (`lib/cardFrame.ts`) |
| Texte, fonds, bordures neutres | jetons | variables HSL de `index.css` (`text-muted-foreground`, `bg-accent`, `border-border`…) — contraste ≥ 4,5:1 |

- **Avant de colorer** : chercher la famille dans ce tableau. Elle existe → utiliser sa source. Aucune ne convient →
  proposer une nouvelle famille à Thomas dans le plan (sens, couleur, source), puis l'ajouter à sa source et ici.
- **Ne jamais réutiliser une couleur de famille pour un autre sens** (ex. du violet pour un bouton qui n'organise
  rien, de l'orange pour autre chose qu'enregistrer / séance) : la couleur perdrait son sens partout.
- **Copie repérée** (classe recopiée au lieu de la source, ex. l'orange d'Enregistrer encore écrit en dur dans
  `ItemEditModal` et `UnsavedChangesGuard`) : la signaler et proposer de la brancher sur la source dans le lot.
- Test qui protège : `constants/actionColors.test.ts` (aucun composant ne recopie le violet) — l'étendre à toute
  famille déplacée dans `actionColors.ts`.
- Couleur = présentation : **pas d'annonce** (§ 3, Nouveauté).

## 2. Pendant

- En-tête `/* ... */` sur tout fichier créé ou modifié (raison d'être, params clés, règles d'usage).
- Référentiels : aucune liste de valeurs ajoutée hors de son registre (§ 1 bis).
- Couleurs : chaque couleur vient de la source de sa famille (§ 1 ter), aucune classe de couleur recopiée.
- Règle de gestion implicite introduite → `apps/web/src/lib/businessRules.ts`.
- Vérifications **ciblées seulement** : test du fichier concerné, typecheck du seul paquet touché
  (`cd apps/web && npx tsc --noEmit -p .`). Tests de l'aide : `pnpm exec vitest run --project web apps/web/src/help`
  depuis la racine. La suite complète et le typecheck des paquets sont réservés à la MEP (`spok-deploy`).
- Points d'étape courts sur les longues séquences (jalon, découverte, prochaine action).

## 3. Avant de rendre la main — liste de contrôle « terminé »

Rappeler `spok-doc` et dérouler, pour chaque composant touché :

| Couche | Contrôle |
|---|---|
| Spec | Item SPOK mis à jour (statut `to_validate`, Markdown) ou signalé absent |
| Doc technique | En-têtes à jour ; `businessRules.ts` si règle de gestion |
| Aide utilisateur | **Rien par défaut.** Seulement : fonction nouvelle (élément, « ? » et repère si nouvelle page ou vue), rappel au survol d'une action à effet, texte existant devenu faux. Filtre : `spok-doc`, couche 3 |
| Nouveauté | Annonce sans date dans `changes` **seulement pour une fonction nouvelle**, texte validé dans le plan. Jamais pour une valeur par défaut, une option d'affichage, une couleur, un style, un libellé, un bouton déplacé ou un confort (Thomas 2026-12-04 : « des notifs à chaque virgule déplacée, t'es pénible » ; redit le 2026-12-20, colonnes vides du Kanban). Dans le doute : pas d'annonce |
| Référentiels | Aucune liste de valeurs recopiée : chaque valeur ajoutée ou modifiée l'est dans son registre, ses usages en dérivent ; textes énumératifs générés ; test de cohérence du registre vert (§ 1 bis) |
| Couleurs | Chaque bouton, zone ou libellé coloré suit sa famille du § 1 ter, depuis sa source ; nouvelle famille validée par Thomas et ajoutée au tableau |
| Contrôle | `apps/web/src/help` vert ; test ciblé vert ; typecheck du paquet |

Puis :
- **Vérification du comportement** : suivre la skill `testing-protocol`.
- `docs/session-journal.md` : une ligne (ce qui a été fait, tests, état « NON COMMITÉ »).
- **Lot terminé → section « PRÊT POUR MEP »** en haut de `docs/session-journal.md` : nom du lot, fichiers exacts
  (pour un fichier partagé avec un autre lot : les lignes / blocs concernés), tests faits, ce qui n'est pas vérifié.
- Rendre compte à Thomas : ce qui change pour l'utilisateur, ce qui a été vérifié, ce qui ne l'a pas été.
- **Jamais de commit ni de push depuis une session de développement** : une seule session (« MEP ») commite et
  pousse, via `spok-deploy` (CLAUDE.md, « Une seule session fait les MEP »). Thomas demande « MEP » ici → répondre
  que le lot est inscrit et que la MEP se fait depuis la session MEP.
- Ne jamais lancer `pnpm dev:start` / `dev:stop` (ni redémarrer Docker) : seule la session « Start » démarre et
  arrête le dev (CLAUDE.md, « Une seule session démarre/arrête le dev »). Dev arrêté ou en panne → le dire à Thomas
  pour qu'il le demande à la session Start.
