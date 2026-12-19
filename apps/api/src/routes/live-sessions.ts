/*
 * Routes /live-sessions : séances de présentation en direct (étapes 1 « Socle » et 2 « Préparation »).
 * - Cycle : PREPARED (création) → LIVE (/:id/start, animateur) → ENDED (/:id/end). Projeter/diffuser : LIVE seulement.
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
 * - Accès : membres (OWNER/MEMBER effectif) de l'espace parent ; join = membership MEMBER dans l'espace de séance.
 * - Affichage libre : HOST/PRESENTER, le dernier affichage l'emporte (currentEntryId) ; la copie est vérifiée
 *   avec les droits du présentateur sur l'espace source (projectToSession, verrouillée). Un élément absent de la
 *   préparation y est ajouté juste après la ligne à l'écran (2026-12-19) : tout ce qui est projeté a sa ligne.
 * - Flux SSE /:id/stream : état poussé via liveHub (une instance API). Le client refetch l'état complet
 *   (by-space) à chaque (re)connexion — le flux ne rejoue pas l'historique.
 * - /by-space/:spaceId : 200 null si l'espace n'est pas une séance (appelé sur chaque espace), 403 si non membre.
 * - Compte-rendu (utils/liveReport) : Note générée à la clôture (/end — un échec n'empêche pas la clôture) ;
 *   /:id/report (animateur, séance ENDED) le crée ou le régénère en gardant la section « Décisions ».
 * Élément affiché (état et événement display) : copie AVEC ses contenus (LIVE_ITEM_INCLUDE, 2026-12-04) —
 * fichiers dupliqués de la copie, jamais ceux de la source.
 * Diffusion (refonte 2026-12-19, demande Thomas : « je ne comprends jamais pourquoi un élément s'affiche ou pas » —
 *   remplace œil, « Tout verrouiller », notes du présentateur, versions, encadré réservé, « À révéler ») :
 *   - PUT /:id/mode (animateur) : CONFIDENTIAL (défaut) ou OPEN ; ne touche pas ce qui est déjà montré.
 *   - POST /:id/display : titre seul en CONFIDENTIAL, tout sauf les composants gardés en OPEN ; ce qui a déjà été
 *     diffusé revient toujours (partsToProject, @spok/shared). Vaut aussi pour « Rechercher » et « Présenter ».
 *   - PUT …/agenda/:agendaId/parts { parts, diffuse } (auteur de la ligne ou animateur) : diffuse:true montre ces
 *     composants aussitôt (et projette l'élément s'il ne l'est pas) — en OPEN, élément pas à l'écran : les rend
 *     seulement à la prochaine projection ; diffuse:false les retire de la copie et les garde.
 *   - GET …/agenda/:agendaId/source : description et contenus de la source, pour vérifier ce que contient la carte.
 *   - inTurn : projections et diffusions d'une séance l'une après l'autre (un double clic ne copie pas deux fois).
 *   - un élément n'a qu'une ligne : l'ajouter de nouveau n'ajoute que ses sous-éléments manquants.
 * Indentation (2026-12-05) : depth de chaque ligne = ancêtres présents dans la préparation (ancestorsIn) ; rootId
 * (2026-12-19) = ligne du plus haut d'entre eux, pour ranger les cartes de la régie par grappe.
 * Ne jamais envoyer de données d'espace source dans un événement : uniquement des copies. Exception maîtrisée :
 * la préparation (titres/espaces sources) n'est envoyée en entier qu'à l'animateur et aux présentateurs ;
 * les participants ne reçoivent que les lignes déjà présentées (visibleAgenda, broadcastEach), sans vignette.
 * Vignette (thumbnailUrl = fichier de l'item source) : l'animateur les voit toutes, un présentateur seulement celles
 * de ses lignes (l'espace source d'un autre présentateur peut lui être fermé) — y compris dans les réponses HTTP.
 * Même règle pour images (2026-12-15) : toutes les images de la source, diffusées ou non (cartes de la régie).
 */
import { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { LIVE_DIFFUSION_MODES, QUESTION_STATUS, partsToProject, sourceParts, visibleAgenda } from '@spok/shared';
import type { LiveAgendaItem, LiveDisplayedItem, LiveEvent, LiveSessionEntry, LiveSessionOngoing, LiveSessionState, LiveUser } from '@spok/shared';
import { checkSpaceAccess } from './items.js';
import { isAdminModeActive } from './communities.js';
import { liveHub } from '../utils/liveHub.js';
import { cloneSessionCopies, projectToSession, readSessionItem, withdrawParts, SessionCopyError, LIVE_ITEM_INCLUDE, type DiffusedParts } from '../utils/sessionCopy.js';
import { addInvitees, assertInvitable, listInviteCandidates, listInvitees, removeInvitee } from '../utils/liveInvites.js';
import { generateLiveReport } from '../utils/liveReport.js';

const createSchema = z.object({
  parentSpaceId: z.string(),
  name: z.string().trim().min(1).max(120).optional(),
  // Préparation initiale : éléments de l'espace parent, dans l'ordre voulu (fenêtre « Préparer la séance »)
  agenda: z.array(z.object({ sourceItemId: z.string(), includeChildren: z.boolean().optional() })).max(2000).optional(),
  // Invités : membres de la communauté sans accès à l'espace parent (utils/liveInvites)
  invitees: z.array(z.string()).max(200).optional(),
});
const presentersSchema = z.object({ userIds: z.array(z.string()) });
const displaySchema = z.union([
  z.object({ agendaItemId: z.string() }),
  z.object({ sourceItemId: z.string(), sourceSpaceId: z.string().optional() }),
]);
const agendaAddSchema = z.object({ sourceItemId: z.string(), sourceSpaceId: z.string().optional(), includeChildren: z.boolean().optional() });
const agendaBulkSchema = z.object({
  // 2000 (était 500) : la liste à cocher envoie désormais tous les niveaux d'un espace, une ligne par élément (2026-12-04)
  items: z.array(z.object({ sourceItemId: z.string(), includeChildren: z.boolean().optional() })).min(1).max(2000),
  // Espace des éléments cochés (2026-12-04) ; absent = espace parent
  sourceSpaceId: z.string().optional(),
});
const agendaOrderSchema = z.object({ ids: z.array(z.string()) });
const modeSchema = z.object({ mode: z.enum(LIVE_DIFFUSION_MODES) });
// Composants d'un élément (DESCRIPTION_PART ou id d'un contenu de la source) à diffuser ou à garder
const partsSchema = z.object({ parts: z.array(z.string()).min(1).max(200), diffuse: z.boolean() });
const suiteSchema = z.object({ name: z.string().trim().min(1).max(120).optional() });
const inviteesSchema = z.object({ userIds: z.array(z.string()).min(1).max(200) });

const USER_SELECT = { id: true, name: true, avatarUrl: true } as const;
// Élément source vu par l'animateur / l'auteur d'une ligne (régie, carte choisie) : description + contenus
const SOURCE_VIEW_SELECT = {
  description: true,
  contents: { select: { id: true, kind: true, name: true, url: true, previewUrl: true, value: true }, orderBy: [{ kind: 'asc' as const }, { position: 'asc' as const }] },
};
// Copie affichée et sous-éléments présentés : avec leurs contenus (sessionCopy.LIVE_ITEM_INCLUDE, 2026-12-04)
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

/* visibleAgenda (préparation selon qui regarde) : @spok/shared, partagée avec la vue participant du web (2026-12-13). */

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
  const rowByItem = new Map<string, string>(rows.map((r: any) => [r.sourceItemId, r.id]));
  return rows.map((r: any) => {
    const source = sourceById.get(r.sourceItemId);
    const ancestors = ancestorsIn(r.sourceItemId, sourceById);
    return {
      id: r.id, presenter: r.presenter, sourceItemId: r.sourceItemId, sourceSpaceId: r.sourceSpaceId,
      sourceSpaceName: names.get(r.sourceSpaceId) ?? null, title: r.title, position: r.position,
      presentedAt: r.presentedAt ? new Date(r.presentedAt).toISOString() : null,
      thumbnailUrl: thumbnailOf(source),
      // Toutes les images de la source, diffusées ou non (cartes de la régie, 2026-12-15) : même visibilité que la vignette
      images: (source?.contents ?? []).filter((c) => c.id && c.url && (c.kind === 'IMAGE' || c.kind === 'DIAGRAM')).map((c) => ({ id: c.id!, url: c.url! })),
      depth: ancestors.length, rootId: ancestors.length ? rowByItem.get(ancestors[ancestors.length - 1])! : r.id,
      diffusedParts: Object.keys(asDiffused(r.diffusedParts)), withheldParts: r.withheldParts ?? [], copyItemId: r.copyItemId ?? null,
    };
  });
}

/** diffusedParts lu en base (Json) : { composant : id du contenu dans la copie }. */
const asDiffused = (v: unknown): DiffusedParts => (v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as DiffusedParts) } : {});

/** Projections et diffusions d'une même séance, l'une après l'autre (une seule instance API, comme liveHub). */
const turns = new Map<string, Promise<unknown>>();
function inTurn<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
  const turn = (turns.get(sessionId) ?? Promise.resolve()).catch(() => {}).then(fn);
  turns.set(sessionId, turn);
  turn.catch(() => {}).then(() => { if (turns.get(sessionId) === turn) turns.delete(sessionId); });
  return turn;
}

/** Indentation (2026-12-05) et grappes (2026-12-19) : ancêtres de l'élément qui sont eux-mêmes dans la préparation, du
 *  plus proche au plus haut, en remontant tant que le parent y figure (garde-fou contre un cycle). */
function ancestorsIn(itemId: string, byId: Map<string, { parentId?: string | null }>): string[] {
  const found: string[] = [];
  let parent = byId.get(itemId)?.parentId ?? null;
  while (parent && parent !== itemId && byId.has(parent) && !found.includes(parent)) {
    found.push(parent);
    parent = byId.get(parent)?.parentId ?? null;
  }
  return found;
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
        diffusionMode: s.diffusionMode ?? 'CONFIDENTIAL',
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
          title: row.title || 'Sans titre', position,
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

  /** Source d'une ligne : lisible par l'appelant, sinon par l'auteur de la ligne (ajoutée par un participant depuis un
   *  espace que l'animateur ne lit pas : l'accès de son auteur suffit). */
  const rowSource = async (row: any, request: FastifyRequest) =>
    await resolveSource(prisma, request.user.userId, row.sourceItemId, row.sourceSpaceId, request.isAdminMode)
      ?? await resolveSource(prisma, row.presenterId, row.sourceItemId, row.sourceSpaceId);

  /** Met un élément à l'écran de tous (nouvelle entrée du fil). */
  async function putOnScreen(sessionId: string, userId: string, { item, children }: LiveDisplayedItem) {
    const entry = await prisma.liveSessionEntry.create({
      data: { sessionId, kind: 'DISPLAY', userId, itemId: item.id, itemTitle: item.title },
      include: { user: { select: USER_SELECT } },
    });
    await prisma.liveSession.update({ where: { id: sessionId }, data: { currentEntryId: entry.id } });
    const event = { type: 'display' as const, entry: toEntry(entry), displayed: { item, children } };
    liveHub.broadcast(sessionId, event);
    return { entry: event.entry, displayed: event.displayed };
  }

  /** Renvoie à tous l'élément déjà à l'écran, après un changement de ses composants. */
  async function refreshScreen(s: any, displayed: LiveDisplayedItem) {
    const entry = await prisma.liveSessionEntry.findUnique({ where: { id: s.currentEntryId }, include: { user: { select: USER_SELECT } } });
    liveHub.broadcast(s.id, { type: 'display', entry: toEntry(entry), displayed: { item: displayed.item, children: displayed.children } });
  }

  /** Copie d'une ligne complétée des composants choisis ; la ligne retient sa copie et ce qui est diffusé. */
  async function projectRow(s: any, row: any, src: { id: string; spaceId: string }, userId: string, choose: (parts: string[]) => string[], latestFirst = false, data: object = {}) {
    const { diffused, ...displayed } = await projectToSession(prisma, {
      sourceItemId: src.id, sourceSpaceId: src.spaceId, sessionSpaceId: s.spaceId, userId,
      copyItemId: row.copyItemId ?? null, diffused: asDiffused(row.diffusedParts), choose, latestFirst,
    });
    await prisma.liveSessionAgendaItem.update({
      where: { id: row.id }, data: { presentedAt: new Date(), copyItemId: displayed.item.id, diffusedParts: diffused, ...data },
    });
    return displayed;
  }

  /** Ligne d'un élément projeté hors préparation (Rechercher, Présenter) : la sienne, sinon une nouvelle, juste après la
   *  ligne à l'écran — « Suivant » reprend ensuite la préparation où elle en était. */
  async function rowForSource(s: any, src: { id: string; spaceId: string; title: string | null }, userId: string) {
    const rows: any[] = (await prisma.liveSessionAgendaItem.findMany({ where: { sessionId: s.id }, orderBy: { position: 'asc' } })) ?? [];
    const own = rows.find((r) => r.sourceItemId === src.id);
    if (own) return own;
    const shown = await currentCopy(s);
    const after = (shown && rows.find((r) => r.copyItemId === shown.id)) ?? rows[rows.length - 1];
    const position = after ? after.position + 1 : 0;
    await prisma.liveSessionAgendaItem.updateMany({ where: { sessionId: s.id, position: { gte: position } }, data: { position: { increment: 1 } } });
    return prisma.liveSessionAgendaItem.create({
      data: { sessionId: s.id, presenterId: userId, sourceItemId: src.id, sourceSpaceId: src.spaceId, title: src.title || 'Sans titre', position },
    });
  }

  // Mode de la régie (animateur) : Confidentiel ou Ouvert — vaut pour la suite, ne touche pas ce qui est déjà montré
  fastify.put<{ Params: { id: string } }>('/:id/mode', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const s = await sessionForHost(reply, request.params.id, request);
    if (!s) return reply;
    if (s.status === 'ENDED') return reply.conflict('Séance terminée');
    const { mode } = modeSchema.parse(request.body);
    await prisma.liveSession.update({ where: { id: s.id }, data: { diffusionMode: mode } });
    liveHub.broadcast(s.id, { type: 'mode', mode });
    return { mode };
  });

  // Projeter un élément (host/présentateur) — copie verrouillée + diffusion selon le mode de la séance
  fastify.post<{ Params: { id: string } }>('/:id/display', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const userId = request.user.userId;
    const session = await prisma.liveSession.findUnique({ where: { id: request.params.id } });
    if (!session) return reply.notFound('Séance introuvable');
    if (!(await hasRoleOrAdmin(session, request))) return reply.forbidden('Seuls l\'animateur et les présentateurs peuvent afficher');
    const body = displaySchema.parse(request.body) as { agendaItemId?: string; sourceItemId?: string; sourceSpaceId?: string };
    return inTurn(session.id, async () => {
      // Relue à son tour : mode, statut et élément à l'écran ont pu changer pendant l'attente
      const s = await prisma.liveSession.findUnique({ where: { id: session.id } });
      if (s.status !== 'LIVE') return reply.conflict(s.status === 'PREPARED' ? 'Séance pas encore démarrée' : 'Séance terminée');
      let row: any;
      let src: Awaited<ReturnType<typeof resolveSource>>;
      if (body.agendaItemId) {
        row = await prisma.liveSessionAgendaItem.findFirst({ where: { id: body.agendaItemId, sessionId: s.id } });
        if (!row) return reply.notFound('Ligne de préparation introuvable');
        src = await rowSource(row, request);
      } else {
        src = await resolveSource(prisma, userId, body.sourceItemId!, body.sourceSpaceId, request.isAdminMode);
        // Élément déjà dans l'espace de séance : réaffiché tel quel (pas de copie de copie, pas de ligne)
        if (src && src.spaceId === s.spaceId) {
          const own = await readSessionItem(prisma, src.id, s.spaceId);
          return own ? putOnScreen(s.id, userId, own) : reply.notFound('Élément source introuvable');
        }
        if (src) row = await rowForSource(s, src, userId);
      }
      if (!src) return reply.notFound('Élément source introuvable');
      const state = { diffusedParts: Object.keys(asDiffused(row.diffusedParts)), withheldParts: row.withheldParts ?? [] };
      try {
        const displayed = await projectRow(s, row, src, userId, (parts) => partsToProject(s.diffusionMode ?? 'CONFIDENTIAL', parts, state));
        const shown = await putOnScreen(s.id, userId, displayed);
        await broadcastAgenda(s, request);
        return shown;
      } catch (err) {
        if (err instanceof SessionCopyError) return reply.notFound(err.message);
        throw err;
      }
    });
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
    // Un élément n'a qu'une ligne (2026-12-19) : déjà là, seuls ses sous-éléments manquants sont ajoutés, à sa suite
    const ids = new Set(rows.map((r) => r.id));
    const present: any[] = ((await prisma.liveSessionAgendaItem.findMany({ where: { sessionId: s.id }, orderBy: { position: 'asc' } })) ?? [])
      .filter((r: any) => ids.has(r.sourceItemId));
    const missing = rows.filter((r) => !present.some((p) => p.sourceItemId === r.id));
    if (missing.length === 0) return reply.conflict('Déjà dans la préparation');
    let position: number;
    if (present.length) {
      position = present[present.length - 1].position + 1;
      await prisma.liveSessionAgendaItem.updateMany({
        where: { sessionId: s.id, position: { gte: position } }, data: { position: { increment: missing.length } },
      });
    } else {
      const max = await prisma.liveSessionAgendaItem.aggregate({ where: { sessionId: s.id }, _max: { position: true } });
      position = (max?._max?.position ?? -1) + 1;
    }
    for (const row of missing) {
      await prisma.liveSessionAgendaItem.create({
        data: {
          sessionId: s.id, presenterId: userId, sourceItemId: row.id, sourceSpaceId: src.spaceId,
          title: row.title || 'Sans titre', position: position++,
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
    // Un élément n'a qu'une ligne (2026-12-19) : ceux déjà dans la préparation sont laissés où ils sont
    const present = new Set(((await prisma.liveSessionAgendaItem.findMany({ where: { sessionId: s.id }, select: { sourceItemId: true } })) ?? []).map((r: any) => r.sourceItemId));
    const missing = resolved.rows.filter((row, i, all) => !present.has(row.id) && all.findIndex((r) => r.id === row.id) === i);
    if (missing.length === 0) return reply.conflict('Déjà dans la préparation');
    const max = await prisma.liveSessionAgendaItem.aggregate({ where: { sessionId: s.id }, _max: { position: true } });
    const start = (max?._max?.position ?? -1) + 1;
    await prisma.liveSessionAgendaItem.createMany({
      data: missing.map((row, i) => ({
        sessionId: s.id, presenterId: userId, sourceItemId: row.id, sourceSpaceId,
        title: row.title || 'Sans titre', position: start + i,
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

  // Élément SOURCE d'une ligne (description, contenus) : ce que contient la carte choisie dans la régie.
  // Lu avec les droits de l'appelant, sinon ceux de l'auteur de la ligne (même règle que l'affichage).
  fastify.get<{ Params: { id: string; agendaId: string } }>('/:id/agenda/:agendaId/source', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const found = await shareableRow(reply, request);
    if (!found) return reply;
    const { row } = found;
    const src = await rowSource(row, request);
    if (!src) return reply.notFound('Élément source introuvable');
    const item = await prisma.item.findUnique({ where: { id: src.id }, select: SOURCE_VIEW_SELECT });
    return { description: item?.description ?? null, contents: item?.contents ?? [] };
  });

  // Diffuser ou garder des composants d'une ligne (auteur de la ligne ou animateur, séance non terminée)
  fastify.put<{ Params: { id: string; agendaId: string } }>('/:id/agenda/:agendaId/parts', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const found = await shareableRow(reply, request);
    if (!found) return reply;
    if (!(await hasRoleOrAdmin(found.s, request))) return reply.forbidden('Réservé à l\'animateur et aux présentateurs');
    const userId = request.user.userId;
    const body = partsSchema.parse(request.body);
    return inTurn(found.s.id, async () => {
      // Relues à leur tour : un clic précédent a pu changer la copie, le mode ou l'élément à l'écran
      const s = await prisma.liveSession.findUnique({ where: { id: found.s.id } });
      const row = await prisma.liveSessionAgendaItem.findFirst({ where: { id: found.row.id, sessionId: s.id } });
      if (!row) return reply.notFound('Ligne introuvable');
      if (s.status === 'ENDED') return reply.conflict('Séance terminée');
      const src = await rowSource(row, request);
      if (!src) return reply.notFound('Élément source introuvable');
      const item = await prisma.item.findUnique({ where: { id: src.id }, select: SOURCE_VIEW_SELECT });
      const known = sourceParts(item ?? {});
      const parts = [...new Set(body.parts)].filter((p) => known.includes(p));
      if (parts.length === 0) return reply.badRequest('Composant introuvable dans l\'élément');
      const diffused = asDiffused(row.diffusedParts);
      const withheld: string[] = row.withheldParts ?? [];
      const onScreen = !!row.copyItemId && (await currentCopy(s))?.id === row.copyItemId;

      if (!body.diffuse) {
        const rest = row.copyItemId
          ? await withdrawParts(prisma, { copyItemId: row.copyItemId, sessionSpaceId: s.spaceId, diffused, parts })
          : diffused;
        await prisma.liveSessionAgendaItem.update({
          where: { id: row.id }, data: { withheldParts: [...new Set([...withheld, ...parts])], diffusedParts: rest },
        });
        const displayed = onScreen ? await readSessionItem(prisma, row.copyItemId, s.spaceId) : null;
        if (displayed) await refreshScreen(s, displayed);
        return broadcastAgenda(s, request);
      }

      const withheldParts = withheld.filter((p) => !parts.includes(p));
      // Mode Ouvert, élément pas à l'écran : ces composants seront montrés à la prochaine projection
      if (s.diffusionMode === 'OPEN' && !onScreen) {
        await prisma.liveSessionAgendaItem.update({ where: { id: row.id }, data: { withheldParts } });
        return broadcastAgenda(s, request);
      }
      if (s.status !== 'LIVE') return reply.conflict('Séance pas encore démarrée');
      try {
        const displayed = await projectRow(s, row, src, userId,
          (all) => all.filter((p) => !!diffused[p] || parts.includes(p)), onScreen, { withheldParts });
        if (onScreen && displayed.item.id === row.copyItemId) await refreshScreen(s, displayed);
        else await putOnScreen(s.id, userId, displayed);
      } catch (err) {
        if (err instanceof SessionCopyError) return reply.notFound(err.message);
        throw err;
      }
      return broadcastAgenda(s, request);
    });
  });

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
          // Composants gardés : repris dans la suite (rien n'y est encore diffusé)
          withheldParts: a.withheldParts ?? [],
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
