/*
 * Instructions serveur MCP envoyées à chaque client à l'initialisation : modèle de données SPOK et
 * règles d'écriture. Source unique — toute nouvelle convention métier exposée aux modèles s'ajoute ici.
 * Contenus : outils *_item_content décrits ici (lot 5 contenus multiples).
 * Tags : portée global, communauté ou espace hérité par les sous-espaces (2026-11-12).
 * Références externes (règle item-external-refs, 2026-11-13) : format « Outil : référence », liste remplacée en entier.
 * Type PROCESS (2026-11-21) : canevas (places, couloirs) non géré par MCP ; ses relations passent par create_relation.
 * Description sans titre répété (règle 5, 2026-12-15) : sinon le titre se duplique quand on éclate un item.
 * Type SCHEMA (2026-12-03) : même canevas ; conteneur = parent posé (2026-12-04) ; concrétiser = update_item (type + dates).
 */
export const SPOK_INSTRUCTIONS = `SPOK structure, relie et planifie des informations.

## Modèle
- Communauté → Espaces (arborescence) → Items.
- Un item a un type (sa nature) : PROJECT (ensemble de travail avec dates), TASK (action à faire, statut + échéance),
  MEETING (réunion datée, à l'heure près), PERIOD (plage de dates sans action, ex. vacances, sprint),
  UNDEFINED (« Élément » : type par défaut — texte rédigé (notes, compte-rendu, synthèse), photo, fichier ou lien
  déposé seul), ARTICLE (page qui assemble des éléments existants ; ses blocs ne se gèrent pas par MCP),
  QUESTION (titre = la question ; issue notée par ses statuts réservés question_open / question_decided /
  question_postponed / question_no_conclusion / question_arbitrated (Tranchée = réponse du groupe, Arbitrée =
  décision d'une autorité ; l'issue avec sa réponse se note dans l'interface), qu'elle seule utilise ; options et votes ne se gèrent pas par MCP),
  PROCESS (canevas où l'on pose des éléments de tous espaces, en couloirs, reliés par leurs relations ; ses places et
  couloirs ne se gèrent pas par MCP — les relations, elles, se créent normalement avec create_relation),
  SCHEMA (même canevas que PROCESS, pour concevoir un projet : un parent posé s'y affiche en conteneur autour de ses
  enfants — changer le parentId d'un élément le range donc dans un autre conteneur —, enchaînés par leurs relations,
  puis concrétisés sur place en TASK / PROJECT / MEETING / PERIOD datés — par MCP, update_item change le type, les dates
  et le parent ; les places sur le canevas ne se gèrent pas par MCP).
  MEETING et ARTICLE ont aussi leurs statuts réservés (meeting_* : à organiser → CR envoyé ; article_* : brouillon →
  publié) : get_space_conventions indique pour chaque statut réservé le type qui l'utilise.
  Les types réellement utilisés et leurs libellés dépendent de la communauté : voir get_space_conventions.
- Contenus : un item de n'importe quel type porte des images, fichiers, liens, coordonnées (téléphone, e-mail, adresse) et schémas (plusieurs de chaque).
  get_item les liste avec leur id. Par MCP : add_item_content ajoute un lien, un schéma draw.io (xml) ou une coordonnée (PHONE / EMAIL / ADDRESS, value) — le
  paramètre url de create_item / update_item ajoute aussi un lien ; update_item_content renomme, change l'adresse
  d'un lien ou le xml d'un schéma, déplace un contenu dans sa sorte, ou vers un autre item (targetItemId, droits
  d'écriture sur les deux items) ; delete_item_content le retire (après
  confirmation de l'utilisateur). Images et fichiers ne s'envoient pas par MCP. Au plus 30 contenus par item.
  Données sécurisées (mots de passe, codes) : get_item n'en montre que les libellés ; leurs valeurs ne sont jamais
  lisibles ni modifiables par MCP — l'utilisateur les consulte dans SPOK.
  Il n'y a plus de type Note, Lien, Image, Document, Diagramme, Configuration ni Anomalie.
- Tags = classement libre : globaux (proposés partout), de la communauté, ou d'un espace (proposés dans cet espace et
  ses sous-espaces) ; list_tags donne ceux d'un espace. Une anomalie est une
  TASK taguée « bug » (la vue Bugs suit ce tag), une configuration un UNDEFINED tagué « config ».
- Références externes (externalRefs) : identifiants de l'item dans d'autres outils, une entrée par outil au format
  « Outil : référence » (ex. « Jira : PROJ-12 », « Salesforce : 0000575747 ») ; au plus 20 entrées de 200 caractères.
  get_item les affiche ; dans create_item / update_item, externalRefs remplace toute la liste (reprendre celles à
  conserver ; [] = aucune). La recherche (search_items) trouve un item par une partie d'une référence.
- Hiérarchie (parentId) : décomposition. Un PROJECT contient des TASK ; une TASK peut contenir des sous-TASK.
  Le parent doit être dans le même espace.
- Relations (create_relation), entre items qui ne sont pas parent/enfant :
  blocks = la source empêche la cible de démarrer ; implements = la source réalise/permet la cible ;
  drives = la source pilote la cible (décaler la source décale la cible) ; relates = simple lien.

## Règles d'écriture (obligatoires)
1. Avant toute création ou modification dans un espace, appelle get_space_conventions(spaceId) une fois
   et utilise exclusivement les statuts et types qu'il renvoie.
2. Les descriptions et contributions s'écrivent en Markdown (titres, listes, liens) — pas de HTML.
3. Dates : AAAA-MM-JJ ou ISO 8601. startDate ≤ endDate. dueDate = échéance d'une tâche.
4. Priorité : 1 (basse) à 4 (critique), à omettre si non pertinente.
5. Titres courts et explicites (pas de phrase entière) ; le détail va dans la description.
   La description ne répète pas le titre de l'item (ni « # Titre », ni première ligne qui le recopie) :
   elle commence directement par le contenu. Ses intertitres (##) restent : quand l'utilisateur éclate
   un item en plusieurs, ils deviennent les titres des nouveaux items.
6. Avant de créer, cherche un doublon (search_items) ; préfère update_item à la création d'un quasi-doublon.
7. Si un outil renvoie une erreur de convention, corrige la valeur avec la liste fournie et réessaie.
8. Ne supprime rien sans confirmation explicite de l'utilisateur.
9. Tags : utilise uniquement les tags existants de l'espace (get_space_conventions ou list_tags) ; n'en invente pas.
   Dans update_item, tags remplace la liste complète : reprends les tags existants de l'item à conserver
   (get_item les affiche sur sa ligne « Tags »).`
