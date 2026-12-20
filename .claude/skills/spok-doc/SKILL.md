---
name: spok-doc
description: Hub central de documentation SPOK. Invoquer pour documenter, consulter ou compléter toute documentation sur SPOK — interfaces, infra, consignes Claude. Point d'entrée unique vers toute la doc.
---

# spok-doc — Hub de documentation SPOK

## Règle absolue — documentation dans le code

**Tout fichier créé ou modifié reçoit un commentaire en tête** (composant, hook, utilitaire, store, route API) :
- Raison d'être : pourquoi ce fichier existe
- Params/props clés et leur rôle
- Règles d'usage : où l'utiliser, ce qu'on ne doit pas faire

Format : bloc `/* ... */` avant les imports. Non négociable, au même titre que le TS check.

## Les trois couches de documentation (décision Thomas 2026-10-14)

| Couche | Pour qui | Contenu | Où |
|---|---|---|---|
| 1. Spec | Thomas | Ce que le composant est censé faire — **fait foi** | Items de doc SPOK (ce skill) |
| 2. Doc technique | Claude | Ce que le code est censé faire | En-têtes de fichiers, commentaires, `apps/web/src/lib/businessRules.ts` |
| 3. Aide utilisateur | Utilisateur final | Comment se servir du composant | **Dans l'interface, textes écrits dans le code** |

**Toute évolution d'un composant met à jour la spec et la doc technique dans le même changement.** L'aide utilisateur ne
bouge que si le changement passe le filtre de la couche 3 (décision Thomas 2026-12-20).

**Point d'entrée** : toute modification de code passe par la skill `spok-dev`, qui appelle ce skill avant (spec) et
après (liste de contrôle des trois couches). Cette skill-ci garde les règles ; `spok-dev` garde le déroulé.

**Composant sans aide** : une page, une modale ou une vue **nouvelle** reçoit sa fiche et son « ? ». Un composant ancien
sans fiche que l'on retouche : le signaler, ne pas créer la fiche d'office.

### Couche 3 — aide utilisateur : seulement ce qui sert à l'utilisateur

**Décision Thomas 2026-12-20, prime sur tout le reste de cette section** (« à chaque virgule déplacée tu mets une aide
qui n'apporte rien ») : l'aide présente les **fonctions nouvelles**, pas les détails. Par défaut, un changement
**n'ajoute rien** à l'aide.

| Changement | Aide |
|---|---|
| Nouvelle vue, page, modale, ou fonction que l'utilisateur ne pouvait pas faire avant et ne devinera pas | élément d'aide + une annonce |
| Action à effet (supprimer, fusionner, publier, changer un rôle…) | rappel au survol : ce qui va se passer |
| Aide existante devenue **fausse** | corriger ou raccourcir la phrase fausse, sans rien ajouter |
| Tout le reste : valeur par défaut, option d'affichage, colonne ou info masquée, taille, couleur, libellé, ordre, bouton déplacé, correctif, confort | **rien** : spec et doc technique seulement |

- **L'aide existante reste à disposition** (« ? », survol, mode Aide, tutoriel lancé par l'utilisateur) : ne pas la supprimer.
  Ce qui pollue, ce sont les **notifications de nouveautés** (`changes`) : 124 retirées sur 153 le 2026-12-20. Une annonce
  est une exception, pour une fonction que l'utilisateur ne pouvait pas faire avant.
- **Contre-exemple** : les colonnes vides du Kanban masquées par défaut → ni élément, ni étape de tutoriel, ni annonce.
- **Test** : « sans cette aide, l'utilisateur raterait-il une fonction ou ferait-il une erreur ? » Non, ou doute → rien.
- **Une nouvelle commande qui se comprend à son libellé n'a pas d'élément d'aide.**
- **L'accord de Thomas sur « la doc » ne couvre jamais l'aide.** Toute aide ajoutée est citée à part dans le plan, avec
  son texte exact ; sinon écrire « Aide : rien ». Ne pas lui demander s'il faut de l'aide pour un détail : ne pas en mettre.

Les règles ci-dessous disent **comment** écrire une aide qui passe ce filtre, jamais qu'il en faut une.


- **Une fiche `HelpEntry` par composant** (`apps/web/src/help/types.ts`), à côté du composant :
  - vues : `components/views/help/<vue>.help.ts`, registre `VIEW_HELP` (`components/views/help/index.ts`)
  - pages et modales : `pages/help/<page>.help.ts` ou `components/help/<modale>.help.ts`, registre `PAGE_HELP` (`help/pageHelp.ts`)
- **Un élément d'aide par fonction qui passe le filtre** (décision Thomas 2026-11-07, `help/elements.ts`) : la fiche déclare ses `elements`, et chaque fonction n'est écrite qu'une fois. `helpFromElements` en dérive `tips`, `zones` et `hints` ; `elementTourSteps` en dérive les étapes du tour. Ne jamais écrire `tips` ni `zones` à la main (`coverage.test.ts` échoue).
  - Élément : clé = zone (`data-help-zone="<fiche>:<clé>"`, minuscules), `title` (≤ 4 mots), `short` (survol), `text` (explication : comportement actuel), `side`, `target` (repère existant si l'étape vise autre chose que la zone), `noZone` (commande expliquée en mode Aide par son infobulle : bouton partagé, onglet…), `changes` (annonces).
  - Autres champs de la fiche : `title`, `summary`, `short` (accroche des cartes), `route` (page à adresse fixe : destination de « Montrer »), `empty` (état vide), `fields` (aide sous les champs), `hints` en plus des dérivés pour les détails propres au survol (options d'un menu, rappels fonctionnels), `tour` : `[intro éventuelle, ...elementTourSteps('<fiche>', elements), ...ITEM_MENU_STEP, ...SPACE_TOOLBAR_STEPS]`.
  - Barre commune d'un espace : `help/spaceToolbar.elements.ts` ; un texte corrigé l'est dans toutes les vues. Tutoriel d'accueil et fenêtre de bienvenue : `help/onboarding.elements.ts`. Les actions de chaque ligne restent au survol : le tour présente les fonctions visibles de l'écran.
- **Nouveautés et évolutions** (décision Thomas 2026-11-07) : `changes: [{ id, kind: 'new' | 'evolution', text }]` sur l'élément concerné, sans date : la session MEP date (`scripts/stamp-help-dates.mjs`). Ce seul champ alimente la carte d'accueil, la zone allumée, l'étape du tutoriel et la page `/news`.
  - **Par défaut, pas d'annonce.** Seulement une fonction nouvelle (filtre ci-dessus) ; `evolution` est réservé à un geste
    habituel qui ne marche plus pareil et surprendrait l'utilisateur.
  - Une annonce par évolution, pas par commit. `text` dit seulement ce qui vient de changer, et `text` de l'élément décrit déjà le nouveau comportement. `id` stable et unique : il est conservé par compte (`User.helpAnnouncementsHandled`).
- **Les textes ne s'écrivent jamais en dur dans un composant** : les affichages lisent la fiche.
  - `?` : `ViewHelpButton` (vue) / `PageHelpButton` (page, modale) — jamais de bouton d'aide maison
  - infobulles : `HelpHint` ; états vides : `EmptyHelp` ; aide sous un champ : `FieldHelp`
- **Rappels fonctionnels** (demande Thomas 2026-10-21 : « je ne sais plus ce que je valide ») — l'interface doit
  dire ce que fait chaque fonction, pas seulement comment s'en servir :
  - **toute action à effet** (approuver, rejeter, supprimer, changer un rôle, fusionner, publier, inviter,
    restaurer…) porte une infobulle `HelpHint` qui dit **ce qui va se passer** : quelles données changent, pour qui,
    si c'est réversible. Texte dans `hints` de la fiche, vérifié dans le code de l'API (ne rien affirmer de faux) ;
  - **tout bloc qui demande une décision** (file d'attente, demande en attente, alerte, conflit) porte une phrase
    d'explication sous son titre (texte dans la fiche) : d'où vient la demande, ce que chaque choix entraîne ;
  - pages d'administration comprises : elles ont une fiche et un « ? » comme les autres.
- **Sur écran tactile** (décision Thomas 2026-11-06) : `HelpHint` suffit pour un rappel, il se lit par appui long ou en
  mode Aide (toucher), sans déclencher l'action. Ces gestes sont annoncés par `TouchHelpCard` (première visite) et
  l'encart « ? » ; textes dans `help/touch.ts`. **Un texte à lire avant d'agir** (condition, avertissement, choix qui
  change le résultat) va **en ligne visible** (`FieldHelp` ou phrase sous le titre), pas seulement dans `hints`.
- **Guider, jamais laisser découvrir par hasard** (consigne Thomas 2026-11-06) : toute fonction ou tout geste ajouté dit
  comment l'utilisateur l'apprend. Un geste invisible (appui long, clic droit, survol) n'est jamais le seul accès à une
  fonction, et un clic droit qui modifie des données est ignoré sur écran tactile (`isTouchDevice`), où l'appui long le
  déclenche.
- **Modifier un comportement d'interface** : fonction retirée ou renommée → retirer ou corriger son élément et son repère ;
  texte devenu faux → le corriger ; nouvelle vue/page → fiche + registre. Rien d'autre.
- Une étape dont la cible est absente est sautée (`runTour`) : acceptable pour une section conditionnelle (favoris, enfants…), pas pour une commande toujours présente — vérifier les repères à l'écran.
- La dernière étape « Besoin d'aide ? » est ajoutée automatiquement sur le `?` qui a lancé le tour (`TOUR_ANCHOR_ATTR`) : ne pas l'écrire dans les fiches.
- **Mode Aide** (Maj+? ou bouton « Mode Aide » du `?`, lecture seule, survol = zone encadrée + explication) : les zones sont marquées SANS wrapper —
  - cadre et barre d'espace : `data-devzone="<nom>"` (vocabulaire de `DevZoneInspector`), texte dans `help/shellZones.ts` ;
  - vues, pages et modales : `data-help-zone="<fiche>:<zone>"` sur un élément existant, texte dérivé de l'élément d'aide de même clé.
  - Barre d'espace et champs de la fiche d'élément : `help/shellZones.ts` reprend leurs éléments ; seules les zones qui regroupent plusieurs fonctions y gardent un texte propre.
  - Composants : `help/HelpModeOverlay.tsx` (monté dans Layout), `help/helpZones.ts` (résolution), `stores/helpMode.ts`.
  - Une zone renommée/ajoutée/supprimée = son texte dans le même changement.
- Contrôle : `apps/web/src/help/coverage.test.ts` (fiche de chaque vue/page, tours complets, repères existants, `EmptyHelp`/`FieldHelp` branchés, pas de `title` natif dans les en-têtes, zones du cadre ⇔ textes, ≥ 2 zones par vue et aucun texte de zone orphelin, toute fiche écrite en éléments et son tour passant par chacun, cibles du guide de démarrage existantes). Le test vérifie qu'un repère existe dans le code, pas qu'il est visible à l'écran.

---

Ce skill remplit trois rôles :
1. **Consulter** — orienter vers la bonne documentation existante
2. **Documenter** — conventions et format pour créer un item de doc
3. **Compléter** — séquence pour ajouter ce qui manque

Lire en entier avant toute action.

---

## Quand invoquer ce skill

**Avant de coder** (obligatoire) :
- Toute demande d'implémentation, modification ou correction sur un composant SPOK
- Toute question sur un comportement ("est-ce un bug ou c'est voulu ?")
- Avant de lire le code source — la doc prime sur le code

**Séquence obligatoire avant de toucher du code :**
1. `mcp__spok__search_items` avec le nom du composant/page concerné
2. Lire l'item trouvé — c'est la spec d'intention
3. Si item absent → signaler à l'utilisateur avant de coder
4. Coder en respectant la spec
5. Si le code existant diverge de la doc → signaler la divergence, ne pas la suivre silencieusement

**Après avoir codé** — liste de contrôle « terminé » (déroulée par `spok-dev`) :
- **Spec** : comportement d'un composant documenté changé → item SPOK mis à jour (status `to_validate`) ; item absent → signalé
- **Doc technique** : en-têtes des fichiers touchés ; `businessRules.ts` si règle de gestion
- **Aide utilisateur** : « rien » par défaut ; sinon ce que le filtre de la couche 3 autorise, validé dans le plan
- **Contrôle** : `pnpm exec vitest run --project web apps/web/src/help` vert

---

## Plan de la documentation

Communauté : **Mes Projets Claude** `cmlnwrtg80001mjpp4dc1fnxq`
Espace racine SPOK : **Projet SPOK** `cmmtjoiih00gdf03n9hscbkeq`

### Fonctionnement structurel

> Infra, architecture technique, MCP, modèle de données — sous Projet SPOK

| Espace | ID | Contenu |
|--------|----|---------|
| Système | `cmmthmtr7000mf03nkqrv7a3z` | Hébergement Railway, Docker, domaine, env vars, ports |
| Modèle de données | `cmnq9c4x8000o5yz2xrlcel81` | 1 item par table Prisma (fonctionnelles + techniques) |
| Autres fonctionnalités | `cmnq9c4aq000k5yz2w1n6e70d` | Templates, AppConfig, Permissions & accès |
| Contexte | `cmnq9c6st00105yz2eoky7uvt` | Vision, objectifs, problème résolu, utilisateurs cibles |

### Interfaces

> Composants visuels, pages, vues, modales — sous Projet SPOK

| Espace | ID | Contenu |
|--------|----|---------|
| Structure | `cmnq9c5jr000s5yz2vthye9ws` | Header, Sidebar, Zone principale, Sécurité & Accès |
| Modales & Overlays | `cmmts8ab200ajwbfkewwrj2b6` | Modale d'édition, création espace/communauté, autres modales |
| Pages publiques | `cmnxnu81f01h8n856xt1fj4bo` | Landing, Auth (login/register/reset), Invitation, Sitemap |
| Pages utilisateur | `cmnxohuia01mln856b8bu9luo` | Accueil, Dashboard, Recherche, Graphe, Sunburst, MindMap, Tâches |
| Communautés | `cmnq9c2fa00085yz2u2961kvx` | CommunityPage, CommunitiesListPage, Settings |
| Espaces | `cmnq9c31s000c5yz2co7rpg8m` | SpacePage (vues), SpaceOverview, Settings, History, Toolbar |
| Items | `cmnssg2zf00dnx6kktkjmqfq4` | Items et leurs comportements |
| Administration | `cmnq9c3oa000g5yz26hkk5adh` | Pages /admin/* (Users, Spaces, Communities, Stats, AuditLogs…) |

### Consignes & configuration Claude

> Sous l'espace CLAUDE `cmmtsblm400gmwbfky28czun6` (niveau communauté)

| Espace | ID | Contenu |
|--------|----|---------|
| Claude — Global | `cmofn4cma003bu1pvwzxj4hs1` | Consignes universelles, skills et plugins tous projets |
| Claude — SPOK | `cmofml3lf0022u1pvkbdb5xlm` | Liste des skills SPOK, une ligne chacune (item « Skills SPOK ») — les consignes ne s'y recopient plus |
| CLAUDE Documentations | `cmmtsblm400gmwbfky28czun6` | Compte et abonnements Claude |

---

## Comment consulter

**Question sur l'infra ou le déploiement ?** → Système
**Question sur la base de données ?** → Modèle de données
**Question sur un composant visuel (header, sidebar) ?** → Structure
**Question sur une page (login, accueil, admin) ?** → Pages publiques / Pages utilisateur / Administration
**Question sur les espaces ou les vues ?** → Espaces
**Question sur les modales ?** → Modales & Overlays
**Question sur les consignes ou comportements de Claude ?** → les fichiers eux-mêmes, seule source (décision Thomas
2026-12-03) : `~/.claude/CLAUDE.md` (universel), `CLAUDE.md` du projet (SPOK), `.claude/skills/*/SKILL.md`
(procédures). Les espaces « Claude — SPOK / Global » n'en gardent qu'une liste, jamais une copie.

Séquence :
1. Identifier la branche (structurel / interfaces / consignes)
2. `mcp__spok__get_space` sur l'espace concerné
3. Si non trouvé : `mcp__spok__search_items` avec des mots-clés

---

## Comment documenter

### Principe fondamental

La documentation est la **spec convenue** : ce que Thomas et Claude ont décidé ensemble. Ni description du code tel qu'il est, ni vision idéale — la référence de ce qui a été acté.

### Statuts

| Statut | Signification |
|--------|--------------|
| *(aucun)* | Idée envisagée — pas encore spécifiée ni décidée |
| `todo` | Spécifié — décidé, pas encore implémenté |
| `in_progress` | Partiellement implémenté |
| `to_validate` | Rédigé par Claude — Thomas doit confirmer |
| `done` | Spec validée par Thomas — c'est la référence |
| `cancelled` | Abandonné / doublon |

**Règle** : Claude rédige → Thomas valide (`to_validate` → `done`). Jamais d'auto-validation.

### Types d'items enfants sur un composant

- `TASK` taguée « Bugs Anomalies » → anomalie identifiée (les types BUG et NOTE n'existent plus)
- `TASK` → évolution planifiée, décidée (statut `todo`)
- `UNDEFINED` (Élément) → idée envisagée, pas encore décidée (statut vide)

### Format des items

- Titre : `Nom fonctionnel [NomTechnique]`
- Ex : `Barre latérale [Sidebar]`, `Modale d'édition d'item [ItemEditModal]`
- 1 item parent = 1 page ou composant identifiable
- Items enfants = bugs, évolutions, idées rattachés au composant

### Corps d'un item

```
## Intention
Pourquoi ce composant existe, quel problème il résout.

## Décisions de design
Choix structurants et pourquoi — ce qui ne doit pas changer sans discussion.

## Comportements attendus
Ce que le système doit faire dans chaque cas — référence pour distinguer bug vs attendu.

## Contraintes
Invariants, dépendances critiques, ce qu'on ne touche pas.

## Fichiers
apps/web/src/... ou apps/api/src/...
```

---

## Comment compléter

1. `mcp__spok__search_items` — vérifier que ça n'existe pas déjà
2. Identifier le bon espace dans le plan ci-dessus
3. `mcp__spok__create_item` (spaceId, parentId si sous-composant, statut `to_validate`)
4. Mettre ce skill à jour si la structure change

### Outils MCP disponibles

| Opération | Outil |
|-----------|-------|
| Lister les espaces | `mcp__spok__list_spaces` |
| Lire un espace + ses items | `mcp__spok__get_space` |
| Chercher un item | `mcp__spok__search_items` |
| Créer un item | `mcp__spok__create_item` |

---

## Annuaire (fichier voisin)

**Pour trouver l'item SPOK d'un composant, d'une page ou d'une route** (identifiants des items de chaque espace de doc,
lexique route → composant) : lire `espaces-et-routes.md` dans ce dossier. Introuvable → `mcp__spok__search_items`.

