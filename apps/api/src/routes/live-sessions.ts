/*
 * Routes /live-sessions : séances de présentation en direct (étapes 1 « Socle » et 2 « Préparation »).
 * - Cycle : PREPARED (création) → LIVE (/:id/start, animateur) → ENDED (/:id/end). Afficher/révéler : LIVE seulement.
 * - Création : OWNER de la communauté de l'espace parent (ou admin en mode admin) → sous-espace PRIVATE daté + rôle HOST ;
 *   les actions d'animation sont réservées à l'animateur (hostId).
 * - Mode admin (admin global + X-Admin-Mode, isAdminModeActive de routes/communities) : TOUS les droits sur TOUTES les
 *   séances (décision Thomas 2026-11-20, remplace « animation réservée à l'animateur, y compris pour un admin ») :
 *   chaque garde animateur / présentateur / membre passe (canHost, hasRoleOrAdmin, isParentMember et resolveSource
 *   reçoivent isAdminMode), l'état renvoie myRole 'HOST' et la préparation complète (aussi dans le flux : abonné
 *   asHost). L'admin agit SANS devenir animateur : hostId ne change pas, une suite lancée par l'admin garde l'animateur
 *   d'origine. Admin hors mode admin = utilisateur ordinaire. Ne jamais ajouter de garde sans ce contournement ;
 *   autant de séances en cours (préparées ou en direct) que voulu par espace parent (règle « une seule séance en
 *   cours » retirée, décision Thomas 2026-12-04) ; nom unique « Séance date (n) ».
 *   Préparation initiale facultative (agenda: [{ sourceItemId, includeChildren }]) : éléments de l'espace parent
 *   uniquement (400 sinon, rien n'est créé) ; includeChildren = toute la descendance juste après l'élément.
 * - Suite (/:id/suite, animateur, séance ENDED, une seule suite directe) : nouvelle séance PREPARED liée
 *   (previousSessionId) qui reprend les présentateurs, la préparation NON présentée et recopie les éléments présentés.
 *   Les questions Reportées de la séance sont ajoutées à la préparation (lien vers la question d'origine, 2026-11-08) ;
 *   une question de la séance (votes, issue) diffuse { type: 'question' } via routes/item-question.ts.
 *   Le nom (« Séance » + date locale) est envoyé par le client ; à défaut, « Séance » + date UTC du serveur (defaultSessionName).
 * - Invités (champ invitees à la création, /invite-candidates, /:id/invitees GET/POST/DELETE) : membres de la
 *   communauté SANS accès à l'espace parent, membres de l'espace de séance seulement (utils/liveInvites) ;
 *   animateur seul ; ajout tant que la séance n'est pas terminée, retrait à tout moment ; repris dans la suite.
 *   Un flux SSE déjà ouvert n'est pas coupé au retrait (contrôle d'accès à la connexion).
 * - /ongoing : séances EN DIRECT auxquelles l'utilisateur est convié — membre de l'espace parent ou de l'espace de
 *   séance — pour le bouton de l'en-tête ; une séance seulement préparée n'y figure jamais (décision 2026-10-15).
 * - Préparation (/:id/agenda) : liens vers des items sources (pas de copie), ajout par HOST/PRESENTER avec accès
 *   à la source ; includeChildren ajoute aussi TOUTE la descendance (tous niveaux, ordre de l'arbre — 2026-12-04,
 *   auparavant les enfants directs seulement : descendantsInOrder) juste après (/:id/source-children la compte) ;
 *   la liste à cocher du client envoie, elle, chaque élément coché sans includeChildren (au plus 2000 lignes) ;
 *   ordre : l'animateur permute tout, un présentateur seulement ses lignes (les autres restent en place).
 *   /:id/agenda/bulk : ajout groupé d'éléments d'un espace en fin de préparation (mêmes règles que la
 *   préparation initiale, resolveParentRows), séance non terminée, HOST/PRESENTER. Espace parent par défaut ;
 *   sourceSpaceId (2026-12-04) : tout autre espace que l'utilisateur peut lire, sauf l'espace de séance.
 * - Révélation progressive : l'affichage ne copie pas les sous-items ; /:id/pending-children (ANIMATEUR seul) liste
 *   les sous-items restants, /:id/reveal en copie un sous la copie courante.
 * - Accès : membres (OWNER/MEMBER effectif) de l'espace parent ; join = membership MEMBER dans l'espace de séance.
 * - Affichage libre : HOST/PRESENTER, le dernier affichage l'emporte (currentEntryId) ; la copie est vérifiée
 *   avec les droits du présentateur sur l'espace source (copyItemToSession, verrouillée).
 * - Flux SSE /:id/stream : état poussé via liveHub (une instance API). Le client refetch l'état complet
 *   (by-space) à chaque (re)connexion — le flux ne rejoue pas l'historique.
 * - /by-space/:spaceId : 200 null si l'espace n'est pas une séance (appelé sur chaque espace), 403 si non membre.
 * - Compte-rendu (utils/liveReport) : Note générée à la clôture (/end — un échec n'empêche pas la clôture) ;
 *   /:id/report (animateur, séance ENDED) le crée ou le régénère en gardant la section « Décisions ».
 * Élément affiché (état et événements display / reveal) : copie AVEC ses contenus (LIVE_ITEM_INCLUDE, 2026-12-04) —
 * fichiers dupliqués de la copie, jamais ceux de la source.
 * Diffusion d'une ligne (2026-12-05, demande Thomas : réserver la description, partager les images) :
 *   /:id/agenda/:agendaId/source (élément source : description et contenus) et PUT …/share (shareDescription,
 *   hiddenContentIds) — auteur de la ligne ou animateur. L'affichage d'une ligne ne copie que ce qui est diffusé
 *   (copyItemToSession share) ; la suite reprend le réglage. /:id/private-notes : description réservée de l'élément
 *   affiché (source), à l'animateur / aux présentateurs qui lisent l'espace source. Vignette = contenus diffusés seuls.
 * Note du présentateur (2026-12-05, presenterNote) : item d'introduction ajouté à la préparation (ajout unitaire, groupé,
 *   ou PUT …/share) mais JAMAIS affiché (/display → 409) ni copié. /private-notes renvoie aussi `notes` : les notes
 *   consécutives juste avant la ligne de l'élément affiché, à l'animateur (toutes) et à leur auteur (les siennes).
 *   La suite reprend le marquage ; les participants ne voient pas ces lignes (jamais présentées).
 *   Contenus montrés avec l'élément suivant (noteSharedContentIds, PUT …/share, aucun par défaut) : à l'affichage de
 *   la ligne qui suit des notes consécutives, ces contenus sont copiés dans sa copie (noteContentsBefore,
 *   share.extraContents) ; le texte de la note, lui, n'est jamais copié.
 * Indentation (2026-12-05) : depth de chaque ligne = ancêtres présents dans la préparation (depthIn).
 * Versions d'un item (2026-12-05, demande Thomas : même item, une image par version) : POST /:id/agenda d'un item déjà
 *   présent insère la ligne juste après sa dernière version (suivantes décalées) ; chaque ligne garde son propre réglage
 *   de diffusion. sharedContentKinds = sortes des contenus diffusés (résumé de la ligne), même visibilité que la vignette.
 * « Tout verrouiller » puis diffuser en direct (demande Thomas 2026-12-06) : lockAll sur la création, l'ajout unitaire
 *   et groupé → lignes sans description ni contenus diffusés (lockFields, marqueur ALL_CONTENTS_HIDDEN). En direct,
 *   /private-notes renvoie aussi les contenus réservés de l'élément affiché, et POST /:id/publish { description?,
 *   contentIds? } publie les pièces choisies dans la copie affichée (publishReserved), met la ligne de préparation à
 *   jour (ce qui est publié l'est aussi aux affichages suivants) et réémet l'événement display.
 * Ne jamais envoyer de données d'espace source dans un événement : uniquement des copies. Exception maîtrisée :
 * la préparation (titres/espaces sources) n'est envoyée en entier qu'à l'animateur et aux présentateurs ;
 * les participants ne reçoivent que les lignes déjà présentées (visibleAgenda, broadcastEach), sans vignette.
 * Vignette (thumbnailUrl = fichier de l'item source) : l'animateur les voit toutes, un présentateur seulement celles
 * de ses lignes (l'espace source d'un autre présentateur peut lui être fermé) — y compris dans les réponses HTTP.
 */
import { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ALL_CONTENTS_HIDDEN, QUESTION_STATUS, isContentHidden } from '@spok/shared';
import type { LiveAgendaItem, LiveAgendaSource, LivePresenterNote, LiveEvent, LiveSessionEntry, LiveSessionOngoing, LiveSessionState, LiveUser } from '@spok/shared';
import { checkSpaceAccess } from './items.js';
import { isAdminModeActive } from './communities.js';
import { liveHub } from '../utils/liveHub.js';
import { cloneSessionCopies, copyItemToSession, publishReserved, revealChildInSession, SessionCopyError, LIVE_ITEM_INCLUDE } from '../utils/sessionCopy.js';
import { addInvitees, assertInvitable, listInviteCandidates, listInvitees, removeInvitee } from '../utils/liveInvites.js';
import { generateLiveReport } from '../utils/liveReport.js';

const createSchema = z.object({
  parentSpaceId: z.string(),
  name: z.string().trim().min(1).max(120).optional(),
  // Préparation initiale : éléments de l'espace parent, dans l'ordre voulu (fenêtre « Préparer la séance »)
  agenda: z.array(z.object({ sourceItemId: z.string(), includeChildren: z.boolean().optional() })).max(2000).optional(),
  // Invités : membres de la communauté sans accès à l'espace parent (utils/liveInvites)
  invitees: z.array(z.string()).max(200).optional(),
  // « Tout verrouiller » (2026-12-06) : lignes créées sans description ni contenus diffusés
  lockAll: z.boolean().optional(),
});
const presentersSchema = z.object({ userIds: z.array(z.string()) });
const displaySchema = z.union([
  z.object({ agendaItemId: z.string() }),
  z.object({ sourceItemId: z.string(), sourceSpaceId: z.string().optional() }),
]);
// presenterNote (2026-12-05) : lignes ajoutées comme « Note du présentateur » (jamais affichées)
const agendaAddSchema = z.object({ sourceItemId: z.string(), sourceSpaceId: z.string().optional(), includeChildren: z.boolean().optional(), presenterNote: z.boolean().optional(),
  // « Tout verrouiller » (2026-12-06) : ligne ajoutée sans description ni contenus diffusés
  lockAll: z.boolean().optional() });
const agendaBulkSchema = z.object({
  // 2000 (était 500) : la liste à cocher envoie désormais tous les niveaux d'un espace, une ligne par élément (2026-12-04)
  items: z.array(z.object({ sourceItemId: z.string(), includeChildren: z.boolean().optional() })).min(1).max(2000),
  // Espace des éléments cochés (2026-12-04) ; absent = espace parent
  sourceSpaceId: z.string().optional(),
  // Tous les éléments cochés ajoutés comme « Note du présentateur » (2026-12-05)
  presenterNote: z.boolean().optional(),
  // « Tout verrouiller » (2026-12-06)
  lockAll: z.boolean().optional(),
});
const agendaOrderSchema = z.object({ ids: z.array(z.string()) });
// Diffuser en direct ce qui était réservé (2026-12-06)
const publishSchema = z.object({ description: z.boolean().optional(), contentIds: z.array(z.string()).max(200).optional() });
const agendaShareSchema = z.object({
  shareDescription: z.boolean(), hiddenContentIds: z.array(z.string()).max(200), presenterNote: z.boolean().optional(),
  noteSharedContentIds: z.array(z.string()).max(200).optional(),
});
const revealSchema = z.object({ sourceItemId: z.string() });
const suiteSchema = z.object({ name: z.string().trim().min(1).max(120).optional() });
const inviteesSchema = z.object({ userIds: z.array(z.string()).min(1).max(200) });

const USER_SELECT = { id: true, name: true, avatarUrl: true } as const;
// Élément source vu par l'animateur / l'auteur d'une ligne (Diffuser, note du présentateur) : description + contenus
const SOURCE_VIEW_SELECT = {
  description: true,
  contents: { select: { id: true, kind: true, name: true, url: true, previewUrl: true, value: true }, orderBy: [{ kind: 'asc' as const }, { position: 'asc' as const }] },
};
// Copie affichée et sous-éléments révélés : avec leurs contenus (sessionCopy.LIVE_ITEM_INCLUDE, 2026-12-04)
const TAGS_INCLUDE = LIVE_ITEM_INCLUDE;
const HEARTBEAT_MS = 25_000;

const toEntry = (e: any): LiveSessionEntry => ({
  id: e.id, kind: e.kind, createdAt: new Date(e.createdAt).toISOString(),
  user: e.user, itemId: e.itemId ?? null, itemTitle: e.itemTitle ?? null,
});

const flattenTags = (item: any) => ({ ...item, tags: (item.tags ?? []).map((t: any) => t.tag ?? t) });

/** Membre effectif de l'espace parent ; isAdminMode = request.isAdminMode de l'APPELANT (jamais pour un tiers :
 *  présentateur désigné, présentateur repris dans une suite). */
async function isParentMember(prisma: any, userId: string, parentSpaceId: string, isAdminMode = false) {
  const access = await checkSpaceAccess(prisma, userId, parentSpaceId, isAdminMode);
  return !!access && ['OWNER', 'MEMBER', 'ADMIN'].includes(access.role);
}

/** Résout l'espace d'un item source et vérifie l'accès de l'utilisateur ; null = introuvable/inaccessible. */
async function resolveSource(prisma: any, userId: string, sourceItemId: string, sourceSpaceId?: string, isAdminMode = false) {
  const item = await prisma.item.findUnique({ where: { id: sourceItemId }, select: { id: true, spaceId: true, title: true } });
  if (!item || (sourceSpaceId && item.spaceId !== sourceSpaceId)) return null;
  const access = await checkSpaceAccess(prisma, userId, item.spaceId, isAdminMode);
  return access ? item : null;
}

// sourceItemId facultatif dans le type seulement : c'est ce que l'inférence zod de ce paquet produit (z.string()
// est pourtant requis à l'exécution — createSchema / agendaBulkSchema)
type AgendaWish = { sourceItemId?: string; includeChildren?: boolean };
type ParentRows = { rows: Array<{ id: string; title: string | null }> } | { forbidden: string } | { badRequest: string };

type SourceRow = { id: string; title: string | null };

/** Toute la descendance (tous niveaux) de chaque élément de rootIds dans spaceId, dans l'ordre de l'arbre (parent
 *  puis ses enfants, par position). Lecture niveau par niveau ; un élément déjà vu n'est pas repris (garde-fou cycle). */
async function descendantsInOrder(prisma: any, rootIds: string[], spaceId: string): Promise<Map<string, SourceRow[]>> {
  const childrenOf = new Map<string, SourceRow[]>();
  const seen = new Set(rootIds);
  let frontier = rootIds;
  while (frontier.length) {
    const level = ((await prisma.item.findMany({
      where: { parentId: { in: frontier }, spaceId }, orderBy: { position: 'asc' },
      select: { id: true, title: true, parentId: true },
    })) ?? []) as Array<SourceRow & { parentId: string }>;
    frontier = [];
    for (const c of level) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      childrenOf.set(c.parentId, [...(childrenOf.get(c.parentId) ?? []), { id: c.id, title: c.title }]);
      frontier.push(c.id);
    }
  }
  const walk = (id: string, acc: SourceRow[]) => {
    for (const c of childrenOf.get(id) ?? []) { acc.push(c); walk(c.id, acc); }
    return acc;
  };
  return new Map(rootIds.map((id) => [id, walk(id, [])]));
}

/** Lignes de préparation tirées d'UN espace (création de séance, ajout groupé) : tout est vérifié avant
 *  écriture. Seuls des éléments de cet espace ; includeChildren = toute la descendance juste après l'élément.
 *  Espace parent (access 'member') : un OWNER de communauté peut créer une séance dans un espace privé dont il n'est
 *  pas membre : il ne doit pas pouvoir en recopier les éléments (titres) — même exigence que l'ajout depuis le menu.
 *  Autre espace (access 'read', ajout groupé depuis un autre espace, 2026-12-04) : droit de lecture, même règle que
 *  l'ajout à l'unité (resolveSource / checkSpaceAccess). */
async function resolveParentRows(prisma: any, userId: string, parentSpaceId: string, wanted: AgendaWish[], isAdminMode = false, access: 'member' | 'read' = 'member'): Promise<ParentRows> {
  const allowed = access === 'member'
    ? await isParentMember(prisma, userId, parentSpaceId, isAdminMode)
    : !!(await checkSpaceAccess(prisma, userId, parentSpaceId, isAdminMode));
  if (!allowed) return { forbidden: 'Accès à l\'espace requis pour préparer la séance à partir de ses éléments' };
  const ids = wanted.map((w) => w.sourceItemId as string);
  const found = (await prisma.item.findMany({ where: { id: { in: ids }, spaceId: parentSpaceId }, select: { id: true, title: true } })) ?? [];
  const byId = new Map<string, { id: string; title: string | null }>(found.map((i: any) => [i.id, i]));
  if (ids.some((id) => !byId.has(id))) return { badRequest: 'Seuls des éléments de cet espace peuvent être ajoutés à la préparation' };
  const withChildren = wanted.filter((w) => w.includeChildren).map((w) => w.sourceItemId as string);
  const below = withChildren.length ? await descendantsInOrder(prisma, withChildren, parentSpaceId) : new Map<string, SourceRow[]>();
  const rows: SourceRow[] = [];
  for (const w of wanted) {
    rows.push(byId.get(w.sourceItemId as string)!);
    if (w.includeChildren) rows.push(...(below.get(w.sourceItemId as string) ?? []));
  }
  return { rows };
}

/** Qui regarde la préparation : animateur, présentateur (rôle sans être l'animateur) ou participant. */
type AgendaViewer = { userId: string; isHost: boolean; hasRole: boolean };

/** Préparation visible : toutes les lignes pour l'animateur/les présentateurs ; pour les participants, celles déjà
 *  présentées et celles qu'ils ont ajoutées (demande Thomas 2026-11-04). Vignette (URL d'un fichier de l'espace source,
 *  que les autres n'ont pas forcément le droit de voir) : animateur = toutes ; présentateur = celles de SES lignes ;
 *  participant = aucune. */
const visibleAgenda = (agenda: LiveAgendaItem[], viewer: AgendaViewer) => {
  if (viewer.isHost) return agenda;
  if (viewer.hasRole) return agenda.map((a) => (a.presenter?.id === viewer.userId ? a : { ...a, thumbnailUrl: null, sharedContentKinds: [] }));
  return agenda.filter((a) => a.presentedAt || a.presenter?.id === viewer.userId).map((a) => ({ ...a, thumbnailUrl: null, sharedContentKinds: [] }));
};

type SourceThumb = { contents: { id?: string; kind: string; url: string | null }[] };

/** Vignette d'un item source : sa première image, sinon l'aperçu PNG de son premier schéma (contenus, lot 4). */
const thumbnailOf = (src: SourceThumb | undefined) =>
  src?.contents.find((c) => c.kind === 'IMAGE' && c.url)?.url ?? src?.contents.find((c) => c.kind === 'DIAGRAM' && c.url)?.url ?? null;

/** Préparation ordonnée avec nom d'espace source (null si l'espace n'existe plus) et vignette de l'item source. */
async function loadAgenda(prisma: any, sessionId: string): Promise<LiveAgendaItem[]> {
  const rows = (await prisma.liveSessionAgendaItem.findMany({
    where: { sessionId }, orderBy: { position: 'asc' }, include: { presenter: { select: USER_SELECT } },
  })) ?? [];
  const spaceIds = [...new Set(rows.map((r: any) => r.sourceSpaceId))];
  const itemIds = [...new Set(rows.map((r: any) => r.sourceItemId))];
  const [spaces, sources] = await Promise.all([
    spaceIds.length ? prisma.space.findMany({ where: { id: { in: spaceIds } }, select: { id: true, name: true } }) : [],
    itemIds.length ? prisma.item.findMany({ where: { id: { in: itemIds } }, select: { id: true, parentId: true, contents: { select: { id: true, kind: true, url: true }, orderBy: { position: 'asc' } } } }) : [],
  ]);
  const names = new Map<string, string>((spaces ?? []).map((sp: any) => [sp.id, sp.name]));
  const sourceById = new Map<string, SourceThumb & { parentId?: string | null }>((sources ?? []).map((it: any) => [it.id, it]));
  return rows.map((r: any) => {
    const hidden: string[] = r.hiddenContentIds ?? [];
    const source = sourceById.get(r.sourceItemId);
    const noteShown: string[] = r.noteSharedContentIds ?? [];
    // Note du présentateur : seuls comptent les contenus montrés avec l'élément suivant
    const shared = r.presenterNote
      ? (source && { ...source, contents: source.contents.filter((c) => c.id && noteShown.includes(c.id)) })
      : withoutHidden(source, hidden);
    return {
      id: r.id, presenter: r.presenter, sourceItemId: r.sourceItemId, sourceSpaceId: r.sourceSpaceId,
      sourceSpaceName: names.get(r.sourceSpaceId) ?? null, title: r.title, position: r.position,
      presentedAt: r.presentedAt ? new Date(r.presentedAt).toISOString() : null,
      // Vignette parmi les contenus DIFFUSÉS seulement (une image réservée ne s'affiche pas en vignette)
      thumbnailUrl: thumbnailOf(shared),
      depth: depthIn(r.sourceItemId, sourceById),
      shareDescription: r.shareDescription ?? true,
      hiddenContentIds: hidden,
      presenterNote: r.presenterNote ?? false,
      noteSharedContentIds: noteShown,
      // Résumé de diffusion (versions d'un item, 2026-12-05)
      sharedContentKinds: (shared?.contents ?? []).map((c) => c.kind),
    };
  });
}

/** « Tout verrouiller » (2026-12-06) : ligne sans description ni contenus diffusés (tous réservés, même ajoutés plus tard). */
const lockFields = (lockAll?: boolean) => (lockAll ? { shareDescription: false, hiddenContentIds: [ALL_CONTENTS_HIDDEN] } : {});

const withoutHidden =(src: (SourceThumb & { contents: Array<{ id?: string; kind: string; url: string | null }> }) | undefined, hidden: string[]) =>
  src && hidden.length ? { ...src, contents: src.contents.filter((c) => !c.id || !isContentHidden(hidden, c.id)) } : src;

/** Indentation (2026-12-05) : nombre d'ancêtres de l'élément qui sont eux-mêmes dans la préparation, en remontant
 *  tant que le parent y figure (garde-fou contre un cycle). */
function depthIn(itemId: string, byId: Map<string, { parentId?: string | null }>): number {
  let depth = 0;
  const seen = new Set([itemId]);
  let parent = byId.get(itemId)?.parentId ?? null;
  while (parent && byId.has(parent) && !seen.has(parent)) {
    depth++;
    seen.add(parent);
    parent = byId.get(parent)?.parentId ?? null;
  }
  return depth;
}

export const liveSessionsRoutes: FastifyPluginAsync = async (fastify) => {
  const prisma = fastify.prisma as any;

  /** État complet vu par userId ; asHost = admin en mode admin : vu comme l'animateur (myRole HOST, préparation complète). */
  async function loadState(sessionId: string, userId: string, asHost = false): Promise<LiveSessionState | null> {
    const s = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      include: {
        space: { select: { name: true } },
        previousSession: { select: { id: true, spaceId: true, space: { select: { name: true } } } },
        nextSession: { select: { id: true, spaceId: true, space: { select: { name: true } } } },
        roles: { include: { user: { select: USER_SELECT } } },
        entries: { include: { user: { select: USER_SELECT } }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!s) return null;
    const entries = (s.entries ?? []).map(toEntry);
    const currentEntry = entries.find((e: LiveSessionEntry) => e.id === s.currentEntryId) ?? null;
    let current: LiveSessionState['current'] = null;
    if (currentEntry?.itemId) {
      const item = await prisma.item.findFirst({ where: { id: currentEntry.itemId, spaceId: s.spaceId }, include: TAGS_INCLUDE });
      if (item) {
        const children = await prisma.item.findMany({ where: { parentId: item.id, spaceId: s.spaceId }, include: TAGS_INCLUDE, orderBy: { position: 'asc' } });
        current = { entry: currentEntry, item: flattenTags(item), children: children.map(flattenTags) };
      }
    }
    const roles = (s.roles ?? []).map((r: any) => ({ userId: r.userId, role: r.role, user: r.user }));
    const mine = roles.find((r: any) => r.userId === userId);
    const link = (x: any) => (x ? { id: x.id, spaceId: x.spaceId, spaceName: x.space?.name ?? '' } : null);
    return {
      session: {
        id: s.id, spaceId: s.spaceId, parentSpaceId: s.parentSpaceId, hostId: s.hostId, status: s.status,
        controllerId: s.controllerId ?? null, currentEntryId: s.currentEntryId ?? null,
        startedAt: new Date(s.startedAt).toISOString(), liveAt: s.liveAt ? new Date(s.liveAt).toISOString() : null,
        endedAt: s.endedAt ? new Date(s.endedAt).toISOString() : null,
        previousSession: link(s.previousSession), nextSession: link(s.nextSession),
        reportItemId: s.reportItemId ?? null,
      },
      spaceName: s.space?.name ?? '',
      roles,
      myRole: asHost ? 'HOST' : mine?.role ?? 'PARTICIPANT',
      entries,
      agenda: visibleAgenda(await loadAgenda(prisma, s.id), { userId, isHost: asHost || s.hostId === userId, hasRole: asHost || !!mine }),
      current,
      presence: liveHub.presence(s.id),
    };
  }

  /** Séance dont l'utilisateur est membre de l'espace (ou admin en mode admin) ; sinon répond 404/403 et retourne null. */
  async function sessionForMember(reply: FastifyReply, where: { id: string } | { spaceId: string }, request: FastifyRequest) {
    const userId = request.user.userId;
    const s = await prisma.liveSession.findUnique({ where });
    if (!s) { reply.notFound('Séance introuvable'); return null; }
    const m = await prisma.spaceMembership.findUnique({ where: { userId_spaceId: { userId, spaceId: s.spaceId } } });
    if (!m && !(await adminOn(request))) { reply.forbidden('Rejoignez la séance depuis son espace parent'); return null; }
    return s;
  }

  /** Nom unique parmi les séances de l'espace : « Séance 2026-10-10 », puis « Séance 2026-10-10 (2) »… */
  /** Nom par défaut si le client n'en envoie pas : « Séance » + date UTC (le web envoie la date locale). */
  const defaultSessionName = () => `Séance ${new Date().toISOString().slice(0, 10)}`;

  async function uniqueName(parentSpaceId: string, baseName: string) {
    const siblings = await prisma.liveSession.findMany({ where: { parentSpaceId }, select: { space: { select: { name: true } } } });
    const taken = new Set((siblings ?? []).map((x: any) => x.space?.name));
    let name = baseName;
    for (let n = 2; taken.has(name); n++) name = `${baseName} (${n})`;
    return name;
  }


  const roleOf = (sessionId: string, userId: string) =>
    prisma.liveSessionRole.findUnique({ where: { sessionId_userId: { sessionId, userId } } });

  /** Peut ajouter à la préparation : animateur, présentateur, ou tout membre de l'espace de séance (invité, participant
   *  qui a rejoint — demande Thomas 2026-11-04). L'accès à l'élément ajouté reste vérifié par resolveSource. */
  const canAddToAgenda = async (s: { id: string; spaceId: string }, request: FastifyRequest) => {
    const userId = request.user.userId;
    return !!(await roleOf(s.id, userId))
      || !!(await prisma.spaceMembership.findUnique({ where: { userId_spaceId: { userId, spaceId: s.spaceId } } }))
      || adminOn(request);
  };

  /** Animateur, présentateur, ou admin en mode admin. */
  const hasRoleOrAdmin = async (s: { id: string }, request: FastifyRequest) =>
    !!(await roleOf(s.id, request.user.userId)) || adminOn(request);

  /** Copie de l'élément actuellement affiché (null si rien d'affiché ou copie supprimée). */
  async function currentCopy(s: any) {
    if (!s.currentEntryId) return null;
    const entry = await prisma.liveSessionEntry.findUnique({ where: { id: s.currentEntryId } });
    if (!entry?.itemId) return null;
    return prisma.item.findFirst({ where: { id: entry.itemId, spaceId: s.spaceId } });
  }

  /** Diffuse la préparation à chacun selon son rôle (visibleAgenda) ; renvoie la vue de l'appelant (réponse HTTP). */
  /** asHost : abonné admin en mode admin (liveHub) ou appelant admin — vue animateur. */
  async function broadcastAgenda(s: { id: string; hostId: string }, request: FastifyRequest) {
    const callerId = request.user.userId;
    const agenda = await loadAgenda(prisma, s.id);
    const roleHolders = new Set(((await prisma.liveSessionRole.findMany({ where: { sessionId: s.id }, select: { userId: true } })) ?? []).map((r: any) => r.userId));
    const viewOf = (userId: string, asHost: boolean) =>
      visibleAgenda(agenda, { userId, isHost: asHost || s.hostId === userId, hasRole: asHost || roleHolders.has(userId) });
    liveHub.broadcastEach(s.id, (user, asHost) => ({ type: 'agenda', agenda: viewOf(user.id, asHost) }));
    return viewOf(callerId, await adminOn(request));
  }

  /** Admin global avec le mode admin activé (rôle relu en base) : tous les droits sur les séances. */
  const adminOn = (request: FastifyRequest) => isAdminModeActive(prisma, request.user.userId, request.isAdminMode);

  /** Animateur de la séance, ou admin en mode admin. */
  const canHost = async (s: { hostId: string }, request: FastifyRequest) =>
    s.hostId === request.user.userId || adminOn(request);

  // Créer une séance (OWNER de la communauté, ou admin en mode admin)
  fastify.post('/', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const body = createSchema.parse(request.body);
    const parent = await prisma.space.findUnique({ where: { id: body.parentSpaceId } });
    if (!parent) return reply.notFound('Espace introuvable');
    if (parent.type !== 'GROUP' || !parent.communityId) return reply.badRequest('Une séance se crée dans un espace de communauté');
    const cm = await prisma.communityMembership.findUnique({ where: { userId_communityId: { userId, communityId: parent.communityId } } });
    if (cm?.role !== 'OWNER' && !(await adminOn(request))) return reply.forbidden('Seul un propriétaire de la communauté peut créer une séance');

    // Plus de limite au nombre de séances en cours par espace (règle « une seule » retirée, décision Thomas 2026-12-04)

    // Préparation initiale : tout est vérifié AVANT la moindre écriture (un élément refusé ne crée rien).
    const wanted = body.agenda ?? [];
    let initialRows: Array<{ id: string; title: string | null }> = [];
    if (wanted.length > 0) {
      const resolved = await resolveParentRows(prisma, userId, parent.id, wanted, request.isAdminMode);
      if ('forbidden' in resolved) return reply.forbidden(resolved.forbidden);
      if ('badRequest' in resolved) return reply.badRequest(resolved.badRequest);
      initialRows = resolved.rows;
    }

    const inviteeIds = [...new Set(body.invitees ?? [])].filter((id) => id !== userId);
    if (inviteeIds.length > 0) {
      const invalid = await assertInvitable(prisma, parent.id, inviteeIds);
      if (invalid) return reply.badRequest(invalid);
    }

    const name = await uniqueName(parent.id, body.name ?? defaultSessionName());

    const space = await prisma.space.create({
      data: {
        name, type: 'GROUP', communityId: parent.communityId,
        parentId: parent.id, visibility: 'PRIVATE', memberships: { create: { userId, role: 'OWNER' } },
      },
    });
    const s = await prisma.liveSession.create({
      data: { spaceId: space.id, parentSpaceId: parent.id, hostId: userId, roles: { create: { userId, role: 'HOST' } } },
    });
    if (initialRows.length > 0) {
      await prisma.liveSessionAgendaItem.createMany({
        data: initialRows.map((row, position) => ({
          sessionId: s.id, presenterId: userId, sourceItemId: row.id, sourceSpaceId: parent.id,
          title: row.title || 'Sans titre', position, ...lockFields(body.lockAll),
        })),
      });
    }
    if (inviteeIds.length > 0) await addInvitees(prisma, s, inviteeIds, userId, name);
    return reply.status(201).send(await loadState(s.id, userId));
  });

  /** Animateur de la séance (ou admin en mode admin) ; sinon répond 404/403 et retourne null. */
  async function sessionForHost(reply: FastifyReply, id: string, request: FastifyRequest) {
    const s = await prisma.liveSession.findUnique({ where: { id }, include: { space: { select: { name: true } } } });
    if (!s) { reply.notFound('Séance introuvable'); return null; }
    if (!(await canHost(s, request))) { reply.forbidden('Réservé à l\'animateur'); return null; }
    return s;
  }

  // Membres de la communauté invitables (sans accès à l'espace parent) — OWNER de la communauté ou animateur
  fastify.get<{ Querystring: { parentSpaceId?: string } }>('/invite-candidates', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const { parentSpaceId } = request.query;
    if (!parentSpaceId) return reply.badRequest('parentSpaceId requis');
    const parent = await prisma.space.findUnique({ where: { id: parentSpaceId } });
    if (!parent?.communityId) return reply.notFound('Espace introuvable');
    const cm = await prisma.communityMembership.findUnique({ where: { userId_communityId: { userId, communityId: parent.communityId } } });
    const isHost = await prisma.liveSession.findFirst({ where: { parentSpaceId, hostId: userId }, select: { id: true } });
    if (cm?.role !== 'OWNER' && !isHost && !(await adminOn(request))) return reply.forbidden('Réservé à l\'animateur');
    return listInviteCandidates(prisma, parentSpaceId, [userId]);
  });

  fastify.get<{ Params: { id: string } }>('/:id/invitees', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const s = await sessionForHost(reply, request.params.id, request);
    if (!s) return reply;
    return listInvitees(prisma, s.id);
  });

  fastify.post<{ Params: { id: string } }>('/:id/invitees', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await sessionForHost(reply, request.params.id, request);
    if (!s) return reply;
    if (s.status === 'ENDED') return reply.conflict('Séance terminée : plus d\'invitation possible');
    const { userIds } = inviteesSchema.parse(request.body);
    const ids = userIds.filter((id) => id !== s.hostId);
    const invalid = await assertInvitable(prisma, s.parentSpaceId, [...new Set(ids)]);
    if (invalid) return reply.badRequest(invalid);
    await addInvitees(prisma, s, ids, userId, s.space?.name ?? '');
    return listInvitees(prisma, s.id);
  });

  // Retirer un invité (même séance terminée) : retire aussi l'accès à l'espace de séance que l'invitation avait donné
  fastify.delete<{ Params: { id: string; userId: string } }>('/:id/invitees/:userId', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const s = await sessionForHost(reply, request.params.id, request);
    if (!s) return reply;
    await removeInvitee(prisma, s, request.params.userId);
    return listInvitees(prisma, s.id);
  });

  // Séances en direct auxquelles je suis convié (bouton de l'en-tête) — jamais les séances seulement préparées
  fastify.get('/ongoing', { preHandler: [fastify.authenticate] }, async (request) => {
    const userId = request.user.userId;
    const admin = await adminOn(request);
    const sessions = await prisma.liveSession.findMany({
      where: { status: 'LIVE' },
      include: {
        space: { select: { name: true, memberships: { where: { userId }, select: { id: true } } } },
        parentSpace: { select: { name: true } },
        roles: { where: { userId }, select: { role: true } },
      },
      orderBy: { startedAt: 'desc' },
    });
    const result: LiveSessionOngoing[] = [];
    for (const s of sessions ?? []) {
      if (s.status !== 'LIVE') continue;
      const isMember = (s.space?.memberships?.length ?? 0) > 0;
      if (!isMember && !admin && !(await isParentMember(prisma, userId, s.parentSpaceId))) continue;
      result.push({
        id: s.id, spaceId: s.spaceId, spaceName: s.space?.name ?? '', parentSpaceName: s.parentSpace?.name ?? '',
        status: s.status, isMember: isMember || admin, myRole: admin ? 'HOST' : s.roles?.[0]?.role ?? 'PARTICIPANT',
      });
    }
    return result;
  });

  // Séances d'un espace parent (liste + bouton Rejoindre)
  fastify.get<{ Querystring: { parentSpaceId?: string } }>('/', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const { parentSpaceId } = request.query;
    if (!parentSpaceId) return reply.badRequest('parentSpaceId requis');
    if (!(await isParentMember(prisma, userId, parentSpaceId, request.isAdminMode))) return reply.notFound('Espace introuvable');
    const list = await prisma.liveSession.findMany({
      where: { parentSpaceId },
      include: { space: { select: { name: true, memberships: { where: { userId }, select: { id: true } } } } },
      orderBy: { startedAt: 'desc' },
    });
    return list.map((s: any) => ({
      id: s.id, spaceId: s.spaceId, spaceName: s.space.name, status: s.status,
      startedAt: new Date(s.startedAt).toISOString(), isMember: s.space.memberships.length > 0,
    }));
  });

  // État complet d'une séance à partir de son espace (utilisé par SpacePage sur TOUS les espaces) :
  // 200 null si l'espace n'est pas une séance (pas de 404 rouge en console à chaque espace ouvert)
  fastify.get<{ Params: { spaceId: string } }>('/by-space/:spaceId', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await prisma.liveSession.findUnique({ where: { spaceId: request.params.spaceId } });
    if (!s) return reply.send(null);
    const admin = await adminOn(request);
    const m = await prisma.spaceMembership.findUnique({ where: { userId_spaceId: { userId, spaceId: s.spaceId } } });
    if (!m && !admin) return reply.forbidden('Rejoignez la séance depuis son espace parent');
    return loadState(s.id, userId, admin);
  });

  // Rejoindre (membres de l'espace parent)
  fastify.post<{ Params: { id: string } }>('/:id/join', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await isParentMember(prisma, userId, s.parentSpaceId, request.isAdminMode))) return reply.forbidden('Réservé aux membres de l\'espace');
    const existing = await prisma.spaceMembership.findUnique({ where: { userId_spaceId: { userId, spaceId: s.spaceId } } });
    if (!existing) {
      await prisma.spaceMembership.create({ data: { userId, spaceId: s.spaceId, role: 'MEMBER' } });
      const entry = await prisma.liveSessionEntry.create({
        data: { sessionId: s.id, kind: 'JOIN', userId }, include: { user: { select: USER_SELECT } },
      });
      liveHub.broadcast(s.id, { type: 'join', entry: toEntry(entry) });
    }
    return loadState(s.id, userId, await adminOn(request));
  });

  // Désigner les présentateurs (host) — remplace la liste
  fastify.put<{ Params: { id: string } }>('/:id/presenters', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await canHost(s, request))) return reply.forbidden('Réservé à l\'animateur');
    const { userIds } = presentersSchema.parse(request.body);
    const ids = [...new Set(userIds)].filter((id) => id !== s.hostId);
    for (const id of ids) {
      if (!(await isParentMember(prisma, id, s.parentSpaceId))) return reply.badRequest('Un présentateur doit être membre de l\'espace parent');
    }
    await prisma.liveSessionRole.deleteMany({ where: { sessionId: s.id, role: 'PRESENTER' } });
    if (ids.length > 0) await prisma.liveSessionRole.createMany({ data: ids.map((id) => ({ sessionId: s.id, userId: id, role: 'PRESENTER' })) });
    // Les présentateurs doivent pouvoir ouvrir l'espace de séance
    for (const id of ids) {
      const m = await prisma.spaceMembership.findUnique({ where: { userId_spaceId: { userId: id, spaceId: s.spaceId } } });
      if (!m) await prisma.spaceMembership.create({ data: { userId: id, spaceId: s.spaceId, role: 'MEMBER' } });
    }
    const state = await loadState(s.id, userId);
    const roles = state?.roles ?? [];
    liveHub.broadcast(s.id, { type: 'roles', roles });
    return { roles };
  });

  /** Notes du présentateur consécutives juste avant une ligne : leurs contenus « montrés avec l'élément suivant ». */
  /** Accès revérifié comme notesBefore : source lisible par l'appelant, sinon par l'auteur de la note ; note
   *  dont la source ne se résout plus → ignorée. */
  async function noteContentsBefore(sessionId: string, rowId: string, request: FastifyRequest) {
    const rows: any[] = (await prisma.liveSessionAgendaItem.findMany({ where: { sessionId }, orderBy: { position: 'asc' } })) ?? [];
    const extras: Array<{ itemId: string; contentIds: string[] }> = [];
    for (let i = rows.findIndex((r) => r.id === rowId) - 1; i >= 0 && rows[i].presenterNote; i--) {
      const ids: string[] = rows[i].noteSharedContentIds ?? [];
      if (!ids.length) continue;
      const src = await resolveSource(prisma, request.user.userId, rows[i].sourceItemId, rows[i].sourceSpaceId, request.isAdminMode)
        ?? await resolveSource(prisma, rows[i].presenterId, rows[i].sourceItemId, rows[i].sourceSpaceId);
      if (src) extras.unshift({ itemId: src.id, contentIds: ids });
    }
    return extras;
  }

  // Afficher un élément (host/présentateur) — copie verrouillée + diffusion
  fastify.post<{ Params: { id: string } }>('/:id/display', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await hasRoleOrAdmin(s, request))) return reply.forbidden('Seuls l\'animateur et les présentateurs peuvent afficher');
    if (s.status !== 'LIVE') return reply.conflict(s.status === 'PREPARED' ? 'Séance pas encore démarrée' : 'Séance terminée');
    const body = displaySchema.parse(request.body);
    let agendaRow: any = null;
    let sourceItemId: string;
    let sourceSpaceId: string | undefined;
    const fromAgenda = (body as { agendaItemId?: string }).agendaItemId;
    if (fromAgenda) {
      agendaRow = await prisma.liveSessionAgendaItem.findFirst({ where: { id: fromAgenda, sessionId: s.id } });
      if (!agendaRow) return reply.notFound('Ligne de préparation introuvable');
      // Note du présentateur : jamais affichée ni copiée (2026-12-05)
      if (agendaRow.presenterNote) return reply.conflict('Note du présentateur : elle n\'est jamais diffusée');
      sourceItemId = agendaRow.sourceItemId;
      sourceSpaceId = agendaRow.sourceSpaceId;
    } else {
      const direct = body as { sourceItemId: string; sourceSpaceId?: string };
      sourceItemId = direct.sourceItemId;
      sourceSpaceId = direct.sourceSpaceId;
    }
    // Ligne ajoutée par un participant depuis un espace que l'animateur ne lit pas : l'accès de son auteur suffit
    const src = await resolveSource(prisma, userId, sourceItemId, sourceSpaceId, request.isAdminMode)
      ??(agendaRow ? await resolveSource(prisma, agendaRow.presenterId, sourceItemId, sourceSpaceId) : null);
    if (!src) return reply.notFound('Élément source introuvable');

    // Contenus choisis des notes du présentateur juste avant la ligne : montrés avec elle (2026-12-05)
    const extraContents = agendaRow ? await noteContentsBefore(s.id, agendaRow.id, request) : [];
    let displayed;
    try {
      // Ligne de préparation : sa diffusion décide de ce que la copie reprend ; affichage libre (Rechercher) : tout
      displayed = await copyItemToSession(prisma, {
        sourceItemId: src.id, sourceSpaceId: src.spaceId, sessionSpaceId: s.spaceId, userId,
        share: agendaRow
          ? { description: agendaRow.shareDescription ?? true, hiddenContentIds: agendaRow.hiddenContentIds ?? [], ...(extraContents.length && { extraContents }) }
          : undefined,
      });
    } catch (err) {
      if (err instanceof SessionCopyError) return reply.notFound(err.message);
      throw err;
    }
    const entry = await prisma.liveSessionEntry.create({
      data: { sessionId: s.id, kind: 'DISPLAY', userId, itemId: displayed.item.id, itemTitle: displayed.item.title },
      include: { user: { select: USER_SELECT } },
    });
    await prisma.liveSession.update({ where: { id: s.id }, data: { currentEntryId: entry.id } });
    const event: LiveEvent = { type: 'display', entry: toEntry(entry), displayed: { item: displayed.item, children: displayed.children } };
    liveHub.broadcast(s.id, event);
    if (agendaRow) {
      await prisma.liveSessionAgendaItem.update({ where: { id: agendaRow.id }, data: { presentedAt: new Date() } });
      await broadcastAgenda(s, request);
    }
    return { entry: event.entry, displayed: event.displayed };
  });

  // Démarrer (host) : PREPARED → LIVE
  fastify.post<{ Params: { id: string } }>('/:id/start', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await canHost(s, request))) return reply.forbidden('Réservé à l\'animateur');
    if (s.status !== 'PREPARED') return reply.conflict('Séance déjà démarrée ou terminée');
    const liveAt = new Date();
    await prisma.liveSession.update({ where: { id: s.id }, data: { status: 'LIVE', liveAt } });
    liveHub.broadcast(s.id, { type: 'started', liveAt: liveAt.toISOString() });
    return { liveAt: liveAt.toISOString() };
  });

  // Préparation : ajouter (tout membre de la séance, avec accès à la source)
  fastify.post<{ Params: { id: string } }>('/:id/agenda', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await canAddToAgenda(s, request))) return reply.forbidden('Rejoignez la séance pour ajouter à sa préparation');
    if (s.status === 'ENDED') return reply.conflict('Séance terminée');
    const body = agendaAddSchema.parse(request.body);
    const src = await resolveSource(prisma, userId, body.sourceItemId, body.sourceSpaceId, request.isAdminMode);
    if (!src) return reply.notFound('Élément introuvable');
    const rows: Array<{ id: string; title: string | null }> = [src];
    // « Avec ses N sous-éléments » : toute la descendance, dans l'ordre de l'arbre (2026-12-04)
    if (body.includeChildren) rows.push(...((await descendantsInOrder(prisma, [src.id], src.spaceId)).get(src.id) ?? []));
    // Nouvelle version d'un item déjà présent (2026-12-05) : juste après sa dernière ligne, les suivantes décalées ;
    // sinon en fin de préparation
    const lastVersion = await prisma.liveSessionAgendaItem.findFirst({
      where: { sessionId: s.id, sourceItemId: src.id }, orderBy: { position: 'desc' }, select: { position: true },
    });
    let position: number;
    if (lastVersion) {
      position = lastVersion.position + 1;
      await prisma.liveSessionAgendaItem.updateMany({
        where: { sessionId: s.id, position: { gte: position } }, data: { position: { increment: rows.length } },
      });
    } else {
      const max = await prisma.liveSessionAgendaItem.aggregate({ where: { sessionId: s.id }, _max: { position: true } });
      position = (max?._max?.position ?? -1) + 1;
    }
    for (const row of rows) {
      await prisma.liveSessionAgendaItem.create({
        data: {
          sessionId: s.id, presenterId: userId, sourceItemId: row.id, sourceSpaceId: src.spaceId,
          title: row.title || 'Sans titre', position: position++, presenterNote: body.presenterNote ?? false,
          ...lockFields(body.lockAll),
        },
      });
    }
    return broadcastAgenda(s, request);
  });

  // Préparation : ajout groupé d'éléments d'un espace, en fin de liste (panneau Préparation → « Ajouter des
  // éléments »). Espace parent par défaut ; sourceSpaceId (2026-12-04) = un autre espace lisible par l'utilisateur,
  // jamais l'espace de séance (pas de copie de copie). Mêmes règles qu'à la création (resolveParentRows) ; rien n'est
  // écrit si un élément est refusé.
  fastify.post<{ Params: { id: string } }>('/:id/agenda/bulk', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await hasRoleOrAdmin(s, request))) return reply.forbidden('Seuls l\'animateur et les présentateurs modifient la préparation');
    if (s.status === 'ENDED') return reply.conflict('Séance terminée');
    const body = agendaBulkSchema.parse(request.body);
    const sourceSpaceId = body.sourceSpaceId ?? s.parentSpaceId;
    if (sourceSpaceId === s.spaceId) return reply.badRequest('Les éléments de l\'espace de séance ne peuvent pas être ajoutés à sa préparation');
    const resolved = await resolveParentRows(prisma, userId, sourceSpaceId, body.items, request.isAdminMode,
      sourceSpaceId === s.parentSpaceId ? 'member' : 'read');
    if ('forbidden' in resolved) return reply.forbidden(resolved.forbidden);
    if ('badRequest' in resolved) return reply.badRequest(resolved.badRequest);
    const max = await prisma.liveSessionAgendaItem.aggregate({ where: { sessionId: s.id }, _max: { position: true } });
    const start = (max?._max?.position ?? -1) + 1;
    await prisma.liveSessionAgendaItem.createMany({
      data: resolved.rows.map((row, i) => ({
        sessionId: s.id, presenterId: userId, sourceItemId: row.id, sourceSpaceId,
        title: row.title || 'Sans titre', position: start + i, presenterNote: body.presenterNote ?? false,
        ...lockFields(body.lockAll),
      })),
    });
    return broadcastAgenda(s, request);
  });

  // Nombre de sous-éléments, tous niveaux (2026-12-04), d'un item source (pour proposer de les ajouter à la préparation)
  fastify.get<{ Params: { id: string }; Querystring: { sourceItemId?: string } }>('/:id/source-children', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await canAddToAgenda(s, request))) return reply.forbidden('Rejoignez la séance pour ajouter à sa préparation');
    if (!request.query.sourceItemId) return reply.badRequest('sourceItemId requis');
    const src = await resolveSource(prisma, userId, request.query.sourceItemId, undefined, request.isAdminMode);
    if (!src) return reply.notFound('Élément introuvable');
    const count = ((await descendantsInOrder(prisma, [src.id], src.spaceId)).get(src.id) ?? []).length;
    return { count };
  });

  // Préparation : retirer (auteur de la ligne ou host)
  fastify.delete<{ Params: { id: string; agendaId: string } }>('/:id/agenda/:agendaId', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    const row = await prisma.liveSessionAgendaItem.findFirst({ where: { id: request.params.agendaId, sessionId: s.id } });
    if (!row) return reply.notFound('Ligne introuvable');
    if (row.presenterId !== userId && !(await canHost(s, request))) return reply.forbidden('Vous ne pouvez retirer que vos propres éléments');
    await prisma.liveSessionAgendaItem.delete({ where: { id: row.id } });
    return broadcastAgenda(s, request);
  });

  /** Ligne de préparation réglable (diffusion) : son auteur ou l'animateur ; sinon répond et retourne null. */
  async function shareableRow(reply: FastifyReply, request: FastifyRequest<{ Params: { id: string; agendaId: string } }>) {
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) { reply.notFound('Séance introuvable'); return null; }
    const row = await prisma.liveSessionAgendaItem.findFirst({ where: { id: request.params.agendaId, sessionId: s.id } });
    if (!row) { reply.notFound('Ligne introuvable'); return null; }
    if (row.presenterId !== request.user.userId && !(await canHost(s, request))) {
      reply.forbidden('Seuls l\'auteur de la ligne et l\'animateur règlent sa diffusion'); return null;
    }
    return { s, row };
  }

  // Diffusion d'une ligne : élément SOURCE (description, contenus) pour choisir ce qui sera copié (2026-12-05).
  // Lu avec les droits de l'appelant, sinon ceux de l'auteur de la ligne (même règle que l'affichage).
  fastify.get<{ Params: { id: string; agendaId: string } }>('/:id/agenda/:agendaId/source', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const found = await shareableRow(reply, request);
    if (!found) return reply;
    const { row } = found;
    const src = await resolveSource(prisma, request.user.userId, row.sourceItemId, row.sourceSpaceId, request.isAdminMode)
      ?? await resolveSource(prisma, row.presenterId, row.sourceItemId, row.sourceSpaceId);
    if (!src) return reply.notFound('Élément source introuvable');
    const item = await prisma.item.findUnique({ where: { id: src.id }, select: SOURCE_VIEW_SELECT });
    return { description: item?.description ?? null, contents: item?.contents ?? [] };
  });

  // Diffusion d'une ligne : description copiée ou non, contenus non copiés (séance non terminée)
  fastify.put<{ Params: { id: string; agendaId: string } }>('/:id/agenda/:agendaId/share', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const found = await shareableRow(reply, request);
    if (!found) return reply;
    const { s, row } = found;
    if (s.status === 'ENDED') return reply.conflict('Séance terminée');
    const body = agendaShareSchema.parse(request.body);
    await prisma.liveSessionAgendaItem.update({
      where: { id: row.id },
      data: {
        shareDescription: body.shareDescription, hiddenContentIds: [...new Set(body.hiddenContentIds)],
        ...(body.presenterNote !== undefined && { presenterNote: body.presenterNote }),
        ...(body.noteSharedContentIds !== undefined && { noteSharedContentIds: [...new Set(body.noteSharedContentIds)] }),
      },
    });
    return broadcastAgenda(s, request);
  });

  // Description réservée de l'élément affiché : celle de la SOURCE quand la copie n'en a pas (non diffusée),
  // pour l'animateur et les présentateurs seulement, s'ils lisent l'espace source (2026-12-05)
  fastify.get<{ Params: { id: string } }>('/:id/private-notes', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await hasRoleOrAdmin(s, request))) return reply.forbidden('Réservé à l\'animateur et aux présentateurs');
    const copy = await currentCopy(s);
    if (!copy?.sourceItemId) return { description: null, contents: [], notes: [] };
    const reserved = await reservedOf(s, copy, request);
    return { description: reserved.description, contents: reserved.contents, notes: await notesBefore(s, copy.sourceItemId, request) };
  });

  // Diffuser en direct ce qui était réservé (demande Thomas 2026-12-06 : tout verrouiller, puis choisir en direct) :
  // l'animateur ou un présentateur publie la description et/ou des contenus réservés de l'élément affiché — recopiés
  // dans la copie, réaffichée à tous ; la ligne de préparation est mise à jour (publié = diffusé désormais)
  fastify.post<{ Params: { id: string } }>('/:id/publish', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await hasRoleOrAdmin(s, request))) return reply.forbidden('Réservé à l\'animateur et aux présentateurs');
    if (s.status !== 'LIVE') return reply.conflict('Séance pas en direct');
    const body = publishSchema.parse(request.body ?? {});
    const copy = await currentCopy(s);
    if (!copy?.sourceItemId) return reply.conflict('Aucun élément affiché');
    const reserved = await reservedOf(s, copy, request);
    if (!reserved.source) return reply.notFound('Élément source illisible');
    const publishDescription = !!body.description && !!reserved.description;
    const reservedIds = new Set(reserved.contents.map((c) => c.id));
    const contentIds = [...new Set(body.contentIds ?? [])].filter((id) => reservedIds.has(id));
    if (!publishDescription && contentIds.length === 0) return reply.conflict('Rien de réservé à diffuser');
    const displayed = await publishReserved(prisma, {
      copyId: copy.id, sessionSpaceId: s.spaceId, sourceItemId: copy.sourceItemId, userId: request.user.userId,
      ...(publishDescription && { description: { description: reserved.source.description, content: reserved.source.content } }),
      contentIds,
    });
    // Ligne affichée : ce qui vient d'être publié est diffusé aux affichages suivants (marqueur « * » développé)
    if (reserved.row) {
      const hidden: string[] = reserved.row.hiddenContentIds ?? [];
      const allIds = reserved.source.contents.map((c: any) => c.id);
      const stillHidden = allIds.filter((id: string) => isContentHidden(hidden, id) && !contentIds.includes(id));
      await prisma.liveSessionAgendaItem.update({
        where: { id: reserved.row.id },
        data: { hiddenContentIds: stillHidden, ...(publishDescription && { shareDescription: true }) },
      });
    }
    const entry = await prisma.liveSessionEntry.findUnique({ where: { id: s.currentEntryId! }, include: { user: { select: USER_SELECT } } });
    const event: LiveEvent = { type: 'display', entry: toEntry(entry), displayed };
    liveHub.broadcast(s.id, event);
    if (reserved.row) await broadcastAgenda(s, request);
    return { entry: event.entry, displayed };
  });

  /** Réservé de l'élément affiché, si l'appelant lit l'espace source : description (quand la copie n'en a pas) et
   *  contenus de la source que la ligne affichée ne diffuse pas (aucun pour un affichage libre : tout y est diffusé). */
  async function reservedOf(s: any, copy: any, request: FastifyRequest) {
    const none = { description: null as string | null, contents: [] as LiveAgendaSource['contents'], row: null as any, source: null as any };
    const source = await prisma.item.findUnique({ where: { id: copy.sourceItemId }, select: { ...SOURCE_VIEW_SELECT, content: true, spaceId: true } });
    if (!source || !(await checkSpaceAccess(prisma, request.user.userId, source.spaceId, request.isAdminMode))) return none;
    const rows: any[] = (await prisma.liveSessionAgendaItem.findMany({ where: { sessionId: s.id }, orderBy: { position: 'asc' } })) ?? [];
    const row = displayedRow(rows, copy.sourceItemId)?.r ?? null;
    const hidden: string[] = row?.hiddenContentIds ?? [];
    return {
      description: copy.description ? null : source.description ?? null,
      contents: row ? (source.contents ?? []).filter((c: any) => isContentHidden(hidden, c.id)) : [],
      row, source,
    };
  }

  /** Ligne de préparation de l'élément affiché : la dernière présentée de cet élément, sinon la première qui le porte. */
  function displayedRow(rows: any[], sourceItemId: string) {
    const matching = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.sourceItemId === sourceItemId && !r.presenterNote);
    return matching.filter(({ r }) => r.presentedAt).sort((a, b) => +new Date(b.r.presentedAt) - +new Date(a.r.presentedAt))[0] ?? matching[0];
  }

  /** Notes du présentateur qui précèdent, dans la préparation, la ligne de l'élément affiché (lignes presenterNote
   *  consécutives juste avant elle) ; seulement celles de l'appelant, toutes pour l'animateur (2026-12-05). */
  async function notesBefore(s: any, sourceItemId: string, request: FastifyRequest): Promise<LivePresenterNote[]> {
    const rows: any[] = (await prisma.liveSessionAgendaItem.findMany({ where: { sessionId: s.id }, orderBy: { position: 'asc' } })) ?? [];
    const shown = displayedRow(rows, sourceItemId);
    if (!shown) return [];
    const before: any[] = [];
    for (let i = shown.i - 1; i >= 0 && rows[i].presenterNote; i--) before.unshift(rows[i]);
    const host = await canHost(s, request);
    const notes: LivePresenterNote[] = [];
    for (const row of before.filter((r) => host || r.presenterId === request.user.userId)) {
      const src = await resolveSource(prisma, request.user.userId, row.sourceItemId, row.sourceSpaceId, request.isAdminMode)
        ?? await resolveSource(prisma, row.presenterId, row.sourceItemId, row.sourceSpaceId);
      if (!src) continue;
      const item = await prisma.item.findUnique({ where: { id: src.id }, select: SOURCE_VIEW_SELECT });
      notes.push({ agendaId: row.id, title: row.title, description: item?.description ?? null, contents: item?.contents ?? [] });
    }
    return notes;
  }

  // Préparation : réordonner (host : tout ; présentateur : ses lignes entre leurs positions)
  fastify.put<{ Params: { id: string } }>('/:id/agenda/order', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await hasRoleOrAdmin(s, request))) return reply.forbidden('Réservé à l\'animateur et aux présentateurs');
    const { ids } = agendaOrderSchema.parse(request.body);
    const rows = await prisma.liveSessionAgendaItem.findMany({ where: { sessionId: s.id }, orderBy: { position: 'asc' } });
    if (ids.length !== rows.length || new Set(ids).size !== ids.length || !rows.every((r: any) => ids.includes(r.id))) {
      return reply.badRequest('La liste doit contenir toutes les lignes de la préparation, une seule fois');
    }
    if (!(await canHost(s, request))) {
      const moved = rows.some((r: any, i: number) => r.presenterId !== userId && ids[i] !== r.id);
      if (moved) return reply.forbidden('Vous ne pouvez déplacer que vos propres éléments');
    }
    await prisma.$transaction(ids.map((id, position) => prisma.liveSessionAgendaItem.update({ where: { id }, data: { position } })));
    return broadcastAgenda(s, request);
  });

  // Sous-items de l'élément courant pas encore révélés (animateur seul — demande Thomas 2026-10-10)
  fastify.get<{ Params: { id: string } }>('/:id/pending-children', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await canHost(s, request))) return reply.forbidden('Réservé à l\'animateur');
    const copy = await currentCopy(s);
    if (!copy?.sourceItemId || !copy.sourceSpaceId) return [];
    if (!(await checkSpaceAccess(prisma, userId, copy.sourceSpaceId, request.isAdminMode))) return [];
    const revealed = await prisma.item.findMany({ where: { parentId: copy.id }, select: { sourceItemId: true } });
    const revealedIds = new Set(revealed.map((r: any) => r.sourceItemId));
    const children = await prisma.item.findMany({
      where: { parentId: copy.sourceItemId, spaceId: copy.sourceSpaceId }, orderBy: { position: 'asc' }, select: { id: true, title: true },
    });
    return children.filter((c: any) => !revealedIds.has(c.id)).map((c: any) => ({ sourceItemId: c.id, title: c.title || 'Sans titre' }));
  });

  // Révéler un sous-item de l'élément courant (animateur seul, LIVE)
  fastify.post<{ Params: { id: string } }>('/:id/reveal', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await canHost(s, request))) return reply.forbidden('Réservé à l\'animateur');
    if (s.status !== 'LIVE') return reply.conflict('Séance non démarrée ou terminée');
    const { sourceItemId } = revealSchema.parse(request.body);
    const copy = await currentCopy(s);
    if (!copy?.sourceItemId || !copy.sourceSpaceId) return reply.badRequest('Aucun élément affiché');
    const child = await prisma.item.findUnique({ where: { id: sourceItemId }, select: { id: true, parentId: true, spaceId: true } });
    if (!child || child.parentId !== copy.sourceItemId) return reply.badRequest('Ce n\'est pas un sous-élément de l\'élément affiché');
    if (!(await checkSpaceAccess(prisma, userId, child.spaceId, request.isAdminMode))) return reply.notFound('Élément source introuvable');
    let revealed;
    try {
      revealed = await revealChildInSession(prisma, {
        parentCopyId: copy.id, sourceChildId: child.id, sourceSpaceId: child.spaceId, sessionSpaceId: s.spaceId, userId,
      });
    } catch (err) {
      if (err instanceof SessionCopyError) return reply.notFound(err.message);
      throw err;
    }
    liveHub.broadcast(s.id, { type: 'reveal', parentItemId: copy.id, child: revealed });
    return { child: revealed };
  });

  // Suite d'une séance terminée (animateur) : nouvelle séance préparée liée à la précédente.
  // Lancée par un admin en mode admin : l'animateur d'origine reste l'animateur de la suite (userId = prev.hostId).
  fastify.post<{ Params: { id: string } }>('/:id/suite', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const prev = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!prev) return reply.notFound('Séance introuvable');
    if (!(await canHost(prev, request))) return reply.forbidden('Réservé à l\'animateur');
    const userId: string = prev.hostId;
    if (prev.status !== 'ENDED') return reply.conflict('Seule une séance terminée peut avoir une suite');
    if (await prisma.liveSession.findUnique({ where: { previousSessionId: prev.id } })) return reply.conflict('Cette séance a déjà une suite');
    const parent = await prisma.space.findUnique({ where: { id: prev.parentSpaceId } });
    if (!parent) return reply.notFound('Espace parent introuvable');
    const body = suiteSchema.parse(request.body ?? {});

    const space = await prisma.space.create({
      data: {
        name: await uniqueName(parent.id, body.name ?? defaultSessionName()), type: 'GROUP',
        communityId: parent.communityId, parentId: parent.id, visibility: 'PRIVATE',
        memberships: { create: { userId, role: 'OWNER' } },
      },
    });
    const next = await prisma.liveSession.create({
      data: { spaceId: space.id, parentSpaceId: parent.id, hostId: userId, previousSessionId: prev.id, roles: { create: { userId, role: 'HOST' } } },
    });

    // Présentateurs repris (et membres du nouvel espace)
    const roles = await prisma.liveSessionRole.findMany({ where: { sessionId: prev.id, role: 'PRESENTER' } });
    const candidates = (roles ?? []).map((r: any) => r.userId).filter((id: string) => id !== userId);
    const presenterIds: string[] = [];
    for (const id of candidates) if (await isParentMember(prisma, id, parent.id)) presenterIds.push(id);
    if (presenterIds.length > 0) {
      await prisma.liveSessionRole.createMany({ data: presenterIds.map((id: string) => ({ sessionId: next.id, userId: id, role: 'PRESENTER' })) });
      for (const id of presenterIds) await prisma.spaceMembership.create({ data: { userId: id, spaceId: space.id, role: 'MEMBER' } });
    }

    // Invités repris s'ils restent invitables (toujours dans la communauté, toujours sans accès au parent)
    const prevInvites = (await prisma.liveSessionInvite.findMany({ where: { sessionId: prev.id }, select: { userId: true } })) ?? [];
    const keptInvitees: string[] = [];
    for (const { userId: id } of prevInvites) if (!(await assertInvitable(prisma, parent.id, [id]))) keptInvitees.push(id);
    if (keptInvitees.length > 0) await addInvitees(prisma, { id: next.id, spaceId: space.id }, keptInvitees, userId, space.name);

    // Préparation : seulement les éléments non présentés, même ordre et même présentateur
    const agenda = await prisma.liveSessionAgendaItem.findMany({ where: { sessionId: prev.id }, orderBy: { position: 'asc' } });
    const remaining = (agenda ?? []).filter((a: any) => !a.presentedAt);
    if (remaining.length > 0) {
      await prisma.liveSessionAgendaItem.createMany({
        data: remaining.map((a: any, position: number) => ({
          sessionId: next.id, presenterId: a.presenterId, sourceItemId: a.sourceItemId, sourceSpaceId: a.sourceSpaceId, title: a.title, position,
          // Diffusion réglée : reprise dans la suite (2026-12-05)
          shareDescription: a.shareDescription ?? true, hiddenContentIds: a.hiddenContentIds ?? [], presenterNote: a.presenterNote ?? false,
          noteSharedContentIds: a.noteSharedContentIds ?? [],
        })),
      });
    }

    // Questions Reportées (copies de cette séance) : reprises dans la préparation, liées à la question d'origine
    // (présentateur de la ligne d'origine, sinon l'animateur), après les éléments non présentés, sans doublon
    const postponed = (await prisma.item.findMany({
      where: { spaceId: prev.spaceId, type: 'QUESTION', status: QUESTION_STATUS.POSTPONED, lockedAt: { not: null }, sourceItemId: { not: null } },
      orderBy: { lockedAt: 'asc' },
    })) ?? [];
    const queued = new Set(remaining.map((a: any) => a.sourceItemId));
    let nextPosition = remaining.length;
    for (const q of postponed) {
      if (queued.has(q.sourceItemId)) continue;
      const source = await prisma.item.findUnique({ where: { id: q.sourceItemId }, select: { id: true, spaceId: true, title: true } });
      if (!source) continue;
      queued.add(source.id);
      const line = (agenda ?? []).find((a: any) => a.sourceItemId === source.id);
      await prisma.liveSessionAgendaItem.create({
        data: {
          sessionId: next.id, presenterId: line?.presenterId ?? userId, sourceItemId: source.id, sourceSpaceId: source.spaceId,
          title: source.title, position: nextPosition++,
        },
      });
    }

    // Éléments déjà présentés : recopiés dans le nouvel espace
    await cloneSessionCopies(prisma, { fromSpaceId: prev.spaceId, toSpaceId: space.id });

    return reply.status(201).send(await loadState(next.id, request.user.userId, await adminOn(request)));
  });

  // Terminer (host)
  fastify.post<{ Params: { id: string } }>('/:id/end', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await canHost(s, request))) return reply.forbidden('Réservé à l\'animateur');
    const endedAt = new Date();
    await prisma.liveSession.update({ where: { id: s.id }, data: { status: 'ENDED', endedAt } });
    // Compte-rendu : un échec ne doit jamais empêcher la clôture (l'animateur peut le générer ensuite par /report)
    let reportItemId: string | null = null;
    try { reportItemId = await generateLiveReport(prisma, s.id, request.user.userId); }
    catch (err) { request.log.error({ err, sessionId: s.id }, 'Compte-rendu de séance non généré'); }
    liveHub.broadcast(s.id, { type: 'ended', endedAt: endedAt.toISOString(), reportItemId });
    return { endedAt: endedAt.toISOString(), reportItemId };
  });

  // Compte-rendu : crée ou régénère la Note (animateur, séance terminée) — décisions conservées (utils/liveReport)
  fastify.post<{ Params: { id: string } }>('/:id/report', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const s = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!s) return reply.notFound('Séance introuvable');
    if (!(await canHost(s, request))) return reply.forbidden('Réservé à l\'animateur');
    if (s.status !== 'ENDED') return reply.conflict('Le compte-rendu se génère une fois la séance terminée');
    const reportItemId = await generateLiveReport(prisma, s.id, request.user.userId);
    liveHub.broadcast(s.id, { type: 'report', reportItemId });
    return { reportItemId };
  });

  // Flux SSE (exempté du rate-limit global : une connexion longue par participant)
  fastify.get<{ Params: { id: string } }>('/:id/stream', { preHandler: [fastify.authenticate], config: { rateLimit: false } }, async (request, reply) => {
    const userId = request.user.userId;
    const s = await sessionForMember(reply, { id: request.params.id }, request);
    if (!s) return;
    const asHost = await adminOn(request);
    const user: LiveUser = await prisma.user.findUnique({ where: { id: userId }, select: USER_SELECT });

    // hijack : on écrit nous-mêmes ; recopier les headers déjà posés (CORS, helmet)
    reply.hijack();
    const raw = reply.raw;
    for (const [k, v] of Object.entries(reply.getHeaders())) if (v !== undefined) raw.setHeader(k, v as any);
    raw.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    raw.write(': connected\n\n');

    const send = (event: LiveEvent) => { raw.write(`data: ${JSON.stringify(event)}\n\n`); };
    const unsubscribe = liveHub.subscribe(s.id, user, send, asHost);
    const heartbeat = setInterval(() => raw.write(': ping\n\n'), HEARTBEAT_MS);
    request.raw.on('close', () => { clearInterval(heartbeat); unsubscribe(); });
  });
};
