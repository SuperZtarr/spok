/*
 * Contenus d'un élément (refonte « contenus multiples », lot 1, 2026-11-08) : images, fichiers, liens et schémas
 * portés par un élément, plusieurs par sorte (table item_contents). Préfixe /spaces/:spaceId/items, authentifié.
 * - POST   /:id/contents                 { kind: LINK, url, name? } | { kind: IMAGE, url, name? } (adresse externe)
 *                                        | { kind: DIAGRAM, xml, url?, name? } → contenu créé, placé en fin de sa sorte.
 * - POST   /:id/contents/upload?kind=image|file  (multipart, champ fichier) → envoi R2 contrôlé par validateUpload
 *                                        (@spok/shared, source unique) ; image ramenée en webp (processImage).
 *                                        &previewOf=<id d'un schéma> (kind=image) : l'image devient l'aperçu PNG de ce
 *                                        schéma (son url) au lieu d'un nouveau contenu (lot 2).
 *                                        kind=file : aperçu calculé (utils/filePreview.ts) → previewUrl (page 1) et
 *                                        excerpt (début du texte), absents si le format ne s'y prête pas ; jamais
 *                                        bloquant (aperçu des fichiers, 2026-11-11). Enregistrement en base en échec →
 *                                        fichier et aperçu effacés du stockage (pas d'orphelin, 2026-12-02).
 * - PATCH  /:id/contents/:contentId      { name?, url? (LINK/IMAGE), xml? (DIAGRAM) }.
 * - DELETE /:id/contents/:contentId      → le fichier stocké (et son aperçu) part à la corbeille du stockage
 *                                        (utils/storageTrash.ts, 2026-11-26 : adresse coupée, effacé après 60 jours)
 *                                        s'il n'est plus utilisé nulle part (contenu, items.url, description,
 *                                        contribution), quel que soit son dossier (fichier déplacé ou hérité d'une fusion
 *                                        compris). Seules les clés items/… sont concernées : jamais avatar ni couverture.
 * - POST   /:id/contents/:contentId/preview (2026-11-25) → aperçu d'un LIEN (image du site, utils/linkPreview.ts, protégé
 *                                        contre les SSRF) récupéré tout de suite ; aussi lancé en tâche de fond à l'ajout
 *                                        d'un lien et au changement de son adresse (ancien aperçu effacé).
 * - Coordonnées (2026-11-25) : POST { kind: PHONE | EMAIL | ADDRESS, value, name? } ; PATCH { value?, name? } — règles
 *                                        du registre @spok/shared (contactValue) ; valeur en clair dans `value`.
 * - PUT    /:id/contents/order { ids }   → ordre complet des contenus d'UNE sorte (ids de cette sorte, tous).
 * - POST   /:id/contents/:contentId/move { targetItemId } (2026-11-21) → le contenu passe sur un autre élément (même
 *                                        espace ou autre), en fin de sa sorte ; droits d'écriture sur les DEUX éléments
 *                                        (writableTargetItem), plafond de la cible ; fichier ni copié ni effacé.
 *                                        Journal : remove + movedToId sur la source, add + movedFromId sur la cible.
 * Droits : OWNER ou MEMBER de l'espace ; VIEWER refusé ; copie de séance verrouillée refusée.
 * Plafond ITEM_CONTENTS_MAX par élément. Toute écriture marque l'élément modifié (updatedAt / updatedById).
 * Lecture : les contenus sont renvoyés avec l'élément (items.ts — détail avec xml, liste sans xml).
 * Seule source des médias d'un élément depuis le lot 4 (2026-11-11) : plus de pont vers Item.url / content.xml.
 * Règles de gestion : apps/web/src/lib/businessRules.ts (item-contents-*).
 * Journal (2026-11-12) : chaque ajout, modification, retrait et réordonnancement écrit une entrée UPDATE de l'ÉLÉMENT
 * (entity Item, entityId = élément) avec changes.after.contentChange = { op, kind, name, previousName?, … } — lue par
 * l'historique de la fiche (utils/itemHistory.ts). Clé ignorée par la restauration admin : pas d'entité ItemContent,
 * que la restauration (auditLogs.ts) traiterait comme un élément. L'aperçu PNG d'un schéma (previewOf) n'est pas tracé.
 * Copie de séance (lockedAt) : verrou levé pour un admin global en mode admin (adminLockBypass, 2026-12-15).
 */
import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { ITEM_CONTENTS_MAX, validateUpload, CONTACT_CONTENT_KINDS, CONTACT_VALUE_MAX, PHONE_PATTERN, type ContactContentKind } from '@spok/shared';
import { isR2Configured, isR2Url, isItemStorageUrl, processImage, uploadImageToR2, uploadFileToR2, deleteFileFromR2 } from '../utils/r2.js';
import { checkSpaceAccess } from './items.js';
import { adminLockBypass, isLocked, LOCKED_MESSAGE } from '../utils/itemLock.js';
import { storeFilePreview } from '../utils/filePreview.js';
import { storeLinkPreview } from '../utils/linkPreview.js';
import { createAuditLog } from '../utils/audit.js';
import { trashUnusedFiles } from '../utils/storageTrash.js';

type P = { spaceId: string; id: string };
type PC = P & { contentId: string };

const HTTP_URL = /^https?:\/\//i;
const urlField = z.string().trim().url().max(2000)
  .refine((u) => HTTP_URL.test(u), { message: "L'URL doit commencer par http:// ou https://" });
const nameField = z.string().trim().max(255).nullable().optional();
const XML_MAX = 5_000_000;

/** Valeur d'une coordonnée (2026-11-25) : règles du registre @spok/shared (CONTACT_VALUE_MAX, PHONE_PATTERN) */
function contactValue(kind: ContactContentKind) {
  const base = z.string().trim().min(1, 'Valeur obligatoire').max(CONTACT_VALUE_MAX[kind]);
  if (kind === 'PHONE') return base.regex(PHONE_PATTERN, 'Numéro : chiffres, espaces, + . - ( ) seulement');
  if (kind === 'EMAIL') return base.email('Adresse e-mail invalide');
  return base;
}
const isContact = (kind: string): kind is ContactContentKind => (CONTACT_CONTENT_KINDS as readonly string[]).includes(kind);

const createSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('LINK'), url: urlField, name: nameField }),
  z.object({ kind: z.literal('IMAGE'), url: urlField, name: nameField }),
  z.object({ kind: z.literal('DIAGRAM'), xml: z.string().max(XML_MAX), url: urlField.nullable().optional(), name: nameField }),
  z.object({ kind: z.literal('PHONE'), value: contactValue('PHONE'), name: nameField }),
  z.object({ kind: z.literal('EMAIL'), value: contactValue('EMAIL'), name: nameField }),
  z.object({ kind: z.literal('ADDRESS'), value: contactValue('ADDRESS'), name: nameField }),
]);
const patchSchema = z.object({
  name: nameField,
  url: urlField.nullable().optional(),
  xml: z.string().max(XML_MAX).optional(),
  value: z.string().optional(),
});
const moveSchema = z.object({ targetItemId: z.string().min(1).max(64) });
const orderSchema =z.object({ ids: z.array(z.string()).min(1).max(ITEM_CONTENTS_MAX) });
const uploadQuerySchema = z.object({ kind: z.enum(['image', 'file']), previewOf: z.string().min(1).max(64).optional() });

/** Élément modifiable par le lecteur, ou réponse d'erreur déjà envoyée (null). */
async function writableItem(fastify: any, request: any, reply: any) {
  const { spaceId, id } = request.params as P;
  const membership = await checkSpaceAccess(fastify.prisma, request.user.userId, spaceId, request.isAdminMode);
  if (!membership) { reply.notFound('Space not found'); return null; }
  if (membership.role !== 'OWNER' && membership.role !== 'MEMBER') {
    reply.forbidden('Les lecteurs ne peuvent pas modifier les contenus'); return null;
  }
  const item = await fastify.prisma.item.findFirst({ where: { id, spaceId } });
  if (!item) { reply.notFound('Item not found'); return null; }
  if (isLocked(item) && !(await adminLockBypass(fastify.prisma, request))) { reply.forbidden(LOCKED_MESSAGE); return null; }
  return item;
}

/** Aperçu technique remplacé (PNG d'un schéma redessiné, image d'aperçu d'un lien) : effacé tout de suite, sans
 *  corbeille, s'il est rangé sous items/<itemId>/ et n'est plus utilisé nulle part (adresse ou aperçu d'un contenu —
 *  une duplication partage les deux —, ou ancienne colonne items.url). Les fichiers de l'utilisateur passent par
 *  utils/storageTrash.ts. */
async function deleteIfUnused(prisma: any, url: string | null | undefined, itemId: string) {
  // Seulement un fichier rangé sous le dossier de CET élément : une adresse saisie ne doit jamais permettre
  // d'effacer l'objet d'un autre élément, d'un avatar ou d'une couverture
  if (!isItemStorageUrl(url, itemId)) return;
  const [otherContents, itemsUsing] = await Promise.all([
    prisma.itemContent.count({ where: { OR: [{ url }, { previewUrl: url }] } }),
    prisma.item.count({ where: { url } }),
  ]);
  if (!otherContents && !itemsUsing) await deleteFileFromR2(url).catch(() => {});
}

/** Position suivante dans la sorte, ou null si le plafond de l'élément est atteint. */
async function nextPosition(prisma: any, itemId: string, kind: string): Promise<number | null> {
  const total = await prisma.itemContent.count({ where: { itemId } });
  if (total >= ITEM_CONTENTS_MAX) return null;
  const last = await prisma.itemContent.aggregate({ where: { itemId, kind }, _max: { position: true } });
  const max = last?._max?.position;
  return typeof max === 'number' ? max + 1 : 0;
}

type ContentChange = { op: 'add' | 'update' | 'remove' | 'reorder'; kind: string; name?: string | null; previousName?: string | null; urlChanged?: boolean; xmlChanged?: boolean; valueChanged?: boolean; movedToId?: string; movedFromId?: string };

/** Entrée de journal d'un changement de contenus, rattachée à l'élément (voir en-tête) */
const logContentChange = (prisma: any, request: any, itemId: string, change: ContentChange) =>
  createAuditLog(prisma, {
    action: 'UPDATE', entity: 'Item', entityId: itemId, userId: request.user.userId,
    spaceId: (request.params as P).spaceId, changes: { after: { contentChange: change } },
  });

/** Nom affichable d'un contenu : son nom, sinon son adresse */
const contentLabel = (c: { name?: string | null; url?: string | null; value?: string | null }) => c.name || c.url || c.value || null;

/** Après toute écriture de contenus : élément marqué modifié */
const touchItem = async (prisma: any, itemId: string, userId: string) => {
  await prisma.item.update({ where: { id: itemId }, data: { updatedAt: new Date(), updatedById: userId } });
};

/** Aperçu d'un lien en tâche de fond : jamais bloquant, ancienne image effacée si remplacée */
function previewInBackground(fastify: any, content: { id: string; itemId: string; kind: string; url?: string | null; previewUrl?: string | null }) {
  void storeLinkPreview(fastify.prisma, content)
    .then((r) => (r?.previous ? deleteIfUnused(fastify.prisma, r.previous, content.itemId) : undefined))
    .catch((e: unknown) => fastify.log?.warn?.({ err: e }, 'aperçu de lien impossible'));
}

const LIMIT_MESSAGE = `Un élément porte au plus ${ITEM_CONTENTS_MAX} contenus`;

export const itemContentRoutes: FastifyPluginAsync = async (fastify) => {
  // Ajout d'un lien, d'une image par adresse ou d'un schéma
  fastify.post<{ Params: P }>('/:id/contents', async (request, reply) => {
    const body = createSchema.parse(request.body);
    const item = await writableItem(fastify, request, reply);
    if (!item) return reply;
    const position = await nextPosition(fastify.prisma, item.id, body.kind);
    if (position === null) return reply.badRequest(LIMIT_MESSAGE);
    const content = await fastify.prisma.itemContent.create({
      data: {
        itemId: item.id,
        kind: body.kind,
        url: 'url' in body ? body.url ?? null : null,
        name: body.name ?? null,
        xml: body.kind === 'DIAGRAM' ? body.xml : null,
        value: 'value' in body ? body.value : null,
        position,
        createdById: request.user.userId,
      },
    });
    await touchItem(fastify.prisma, item.id, request.user.userId);
    await logContentChange(fastify.prisma, request, item.id, { op: 'add', kind: content.kind, name: contentLabel(content) });
    // Lien : aperçu du site cherché en tâche de fond, après la réponse (utils/linkPreview.ts)
    if (content.kind === 'LINK') previewInBackground(fastify, content);
    return reply.status(201).send(content);
  });

  // Envoi d'une image ou d'un fichier vers le stockage
  fastify.post<{ Params: P; Querystring: { kind?: string } }>('/:id/contents/upload', async (request, reply) => {
    const { kind, previewOf } = uploadQuerySchema.parse(request.query);
    if (!isR2Configured()) {
      return reply.badRequest('Le stockage R2 n\'est pas configuré. Contactez l\'administrateur.');
    }
    const item = await writableItem(fastify, request, reply);
    if (!item) return reply;
    const contentKind = kind === 'image' ? 'IMAGE' : 'FILE';
    // Aperçu d'un schéma : remplace l'url du schéma, ne crée pas de contenu (pas de plafond)
    let diagram: { id: string; url: string | null } | null = null;
    if (previewOf) {
      if (kind !== 'image') return reply.badRequest('Un aperçu de schéma est une image');
      diagram = await fastify.prisma.itemContent.findFirst({ where: { id: previewOf, itemId: item.id, kind: 'DIAGRAM' } });
      if (!diagram) return reply.notFound('Schéma introuvable');
    }
    const position = diagram ? 0 : await nextPosition(fastify.prisma, item.id, contentKind);
    if (position === null) return reply.badRequest(LIMIT_MESSAGE);

    const file = await request.file();
    if (!file) return reply.badRequest('Aucun fichier envoyé');
    const rule = kind === 'image' ? 'image' : 'document';
    const typeError = validateUpload(rule, { mimeType: file.mimetype, fileName: file.filename });
    if (typeError) return reply.badRequest(typeError);
    const buffer = await file.toBuffer();
    const sizeError = validateUpload(rule, { mimeType: file.mimetype, fileName: file.filename, size: buffer.length });
    if (sizeError) return reply.badRequest(sizeError);

    let url: string; let mimeType: string; let size: number;
    let previewUrl: string | null = null; let excerpt: string | null = null;
    if (kind === 'image') {
      const processed = await processImage(buffer);
      url = await uploadImageToR2(processed, item.id);
      mimeType = 'image/webp'; size = processed.length;
    } else {
      url = await uploadFileToR2(buffer, item.id, file.filename, file.mimetype);
      mimeType = file.mimetype; size = buffer.length;
      // Aperçu (page 1, début du texte) : jamais bloquant — sans aperçu, le fichier est enregistré tel quel
      ({ previewUrl, excerpt } = await storeFilePreview(buffer, file.mimetype, file.filename, item.id));
    }
    if (diagram) {
      const updated = await fastify.prisma.itemContent.update({ where: { id: diagram.id }, data: { url } });
      await touchItem(fastify.prisma, item.id, request.user.userId);
      await deleteIfUnused(fastify.prisma, diagram.url, item.id);
      return updated;
    }
    // Enregistrement en échec : le fichier et son aperçu déjà stockés sont effacés, sinon ils restent orphelins
    // (bug 2026-12-02), puis l'erreur suit son cours
    let content;
    try {
      content = await fastify.prisma.itemContent.create({
        data: {
          itemId: item.id, kind: contentKind, url, name: file.filename || null, mimeType, size, previewUrl, excerpt,
          position, createdById: request.user.userId,
        },
      });
    } catch (e) {
      await Promise.all([url, previewUrl].filter((u): u is string => !!u).map((u) => deleteFileFromR2(u).catch(() => {})));
      throw e;
    }
    await touchItem(fastify.prisma, item.id, request.user.userId);
    await logContentChange(fastify.prisma, request, item.id, { op: 'add', kind: content.kind, name: contentLabel(content) });
    return reply.status(201).send(content);
  });

  // Modification : nom, adresse (lien / image externe), xml (schéma)
  fastify.patch<{ Params: PC }>('/:id/contents/:contentId', async (request, reply) => {
    const body = patchSchema.parse(request.body ?? {});
    const item = await writableItem(fastify, request, reply);
    if (!item) return reply;
    const content = await fastify.prisma.itemContent.findFirst({ where: { id: request.params.contentId, itemId: item.id } });
    if (!content) return reply.notFound('Contenu introuvable');
    if (body.xml !== undefined && content.kind !== 'DIAGRAM') return reply.badRequest('Seul un schéma porte du xml');
    if (body.url !== undefined && content.kind !== 'LINK' && content.kind !== 'DIAGRAM' && !(content.kind === 'IMAGE' && !isR2Url(content.url))) {
      return reply.badRequest('L\'adresse d\'un fichier envoyé ne se modifie pas');
    }
    if (body.url === null && content.kind !== 'DIAGRAM') return reply.badRequest('Adresse obligatoire');
    if (body.value !== undefined && !isContact(content.kind)) return reply.badRequest('Seule une coordonnée porte une valeur');
    if (body.url !== undefined && isContact(content.kind)) return reply.badRequest("Une coordonnée n'a pas d'adresse web");
    const value = body.value !== undefined && isContact(content.kind) ? contactValue(content.kind).parse(body.value) : undefined;
    const data: Record<string, unknown> = {};
    if (value !== undefined) data.value = value;
    if (body.name !== undefined) data.name = body.name;
    if (body.url !== undefined) data.url = body.url;
    if (body.xml !== undefined) data.xml = body.xml;
    // Lien dont l'adresse change : l'ancien aperçu ne vaut plus, le nouveau est cherché en tâche de fond
    const linkMoved = content.kind === 'LINK' && body.url !== undefined && body.url !== content.url;
    if (linkMoved) data.previewUrl = null;
    const updated = await fastify.prisma.itemContent.update({ where: { id: content.id }, data });
    if (linkMoved) {
      await deleteIfUnused(fastify.prisma, content.previewUrl, item.id);
      previewInBackground(fastify, updated);
    }
    await touchItem(fastify.prisma, item.id, request.user.userId);
    const renamed = body.name !== undefined && (body.name ?? null) !== (content.name ?? null);
    const urlChanged = body.url !== undefined && body.url !== content.url;
    const xmlChanged = body.xml !== undefined && body.xml !== content.xml;
    const valueChanged = value !== undefined && value !== content.value;
    if (renamed || urlChanged || xmlChanged || valueChanged) {
      await logContentChange(fastify.prisma, request, item.id, {
        op: 'update', kind: content.kind, name: contentLabel(updated),
        ...(renamed ? { previousName: contentLabel(content) } : {}),
        ...(urlChanged ? { urlChanged: true } : {}), ...(xmlChanged ? { xmlChanged: true } : {}),
        ...(valueChanged ? { valueChanged: true } : {}),
      });
    }
    return updated;
  });

  // Actualiser l'aperçu d'un lien (2026-11-25) : récupération synchrone ; previewFound = une image a été trouvée
  fastify.post<{ Params: PC }>('/:id/contents/:contentId/preview', async (request, reply) => {
    const item = await writableItem(fastify, request, reply);
    if (!item) return reply;
    const content = await fastify.prisma.itemContent.findFirst({ where: { id: request.params.contentId, itemId: item.id } });
    if (!content) return reply.notFound('Contenu introuvable');
    if (content.kind !== 'LINK') return reply.badRequest("Seul un lien a un aperçu de site");
    const stored = await storeLinkPreview(fastify.prisma, content);
    if (stored?.previous) await deleteIfUnused(fastify.prisma, stored.previous, item.id);
    const fresh = await fastify.prisma.itemContent.findFirst({ where: { id: content.id } });
    return { ...(fresh ?? content), previewFound: !!stored };
  });

  // Suppression (fichier mis à la corbeille du stockage seulement s'il n'est plus utilisé nulle part)
  fastify.delete<{ Params: PC }>('/:id/contents/:contentId', async (request, reply) => {
    const item = await writableItem(fastify, request, reply);
    if (!item) return reply;
    const content = await fastify.prisma.itemContent.findFirst({ where: { id: request.params.contentId, itemId: item.id } });
    if (!content) return reply.notFound('Contenu introuvable');
    await fastify.prisma.itemContent.delete({ where: { id: content.id } });
    await touchItem(fastify.prisma, item.id, request.user.userId);
    // Fichier et aperçu : à la corbeille s'ils ne servent plus nulle part, quel que soit leur dossier (2026-11-26)
    await trashUnusedFiles(fastify.prisma, [{
      urls: [content.url, content.previewUrl], reason: 'CONTENT_REMOVED', itemId: item.id, itemTitle: item.title, spaceId: item.spaceId,
    }], request.log);
    await logContentChange(fastify.prisma, request, item.id, { op: 'remove', kind: content.kind, name: contentLabel(content) });
    return reply.status(204).send();
  });

  // Ordre des contenus d'une sorte : liste complète des ids de cette sorte
  fastify.put<{ Params: P }>('/:id/contents/order', async (request, reply) => {
    const { ids } = orderSchema.parse(request.body);
    const item = await writableItem(fastify, request, reply);
    if (!item) return reply;
    const contents: { id: string; kind: string }[] = await fastify.prisma.itemContent.findMany({
      where: { itemId: item.id }, select: { id: true, kind: true },
    });
    const byId = new Map(contents.map((c) => [c.id, c.kind]));
    const kind = byId.get(ids[0]);
    const sameKind = contents.filter((c) => c.kind === kind).map((c) => c.id);
    const valid = kind !== undefined && new Set(ids).size === ids.length && ids.length === sameKind.length
      && ids.every((id) => byId.get(id) === kind);
    if (!valid) return reply.badRequest('Donner tous les contenus d\'une même sorte, chacun une fois');
    await fastify.prisma.$transaction(ids.map((id, position) =>
      fastify.prisma.itemContent.update({ where: { id }, data: { position } })));
    await touchItem(fastify.prisma, item.id, request.user.userId);
    await logContentChange(fastify.prisma, request, item.id, { op: 'reorder', kind });
    return fastify.prisma.itemContent.findMany({ where: { itemId: item.id }, orderBy: [{ kind: 'asc' }, { position: 'asc' }] });
  });

  // Déplacement vers un autre élément (2026-11-21) : le contenu change d'élément, rien n'est recopié ni effacé
  fastify.post<{ Params: PC }>('/:id/contents/:contentId/move', async (request, reply) => {
    const { targetItemId } = moveSchema.parse(request.body);
    const item = await writableItem(fastify, request, reply);
    if (!item) return reply;
    const content = await fastify.prisma.itemContent.findFirst({ where: { id: request.params.contentId, itemId: item.id } });
    if (!content) return reply.notFound('Contenu introuvable');
    if (targetItemId === item.id) return reply.badRequest('Le contenu est déjà sur cet élément');
    const target = await writableTargetItem(fastify, request, reply, targetItemId);
    if (!target) return reply;
    const position = await nextPosition(fastify.prisma, target.id, content.kind);
    if (position === null) return reply.badRequest(`L'élément cible porte déjà ${ITEM_CONTENTS_MAX} contenus`);
    const moved = await fastify.prisma.itemContent.update({ where: { id: content.id }, data: { itemId: target.id, position } });
    await touchItem(fastify.prisma, item.id, request.user.userId);
    await touchItem(fastify.prisma, target.id, request.user.userId);
    const name = contentLabel(content);
    await logContentChange(fastify.prisma, request, item.id, { op: 'remove', kind: content.kind, name, movedToId: target.id });
    await createAuditLog(fastify.prisma, {
      action: 'UPDATE', entity: 'Item', entityId: target.id, userId: request.user.userId, spaceId: target.spaceId,
      changes: { after: { contentChange: { op: 'add', kind: content.kind, name, movedFromId: item.id } } },
    });
    return moved;
  });
};

/**
 * Élément cible d'un déplacement (contenu ou donnée sécurisée), écrivable par le lecteur : OWNER/MEMBER de SON espace
 * (éventuellement un autre que la source), non verrouillé. Sans accès → 404 (n'en confirme pas l'existence).
 * Réponse d'erreur déjà envoyée si null. Partagé avec routes/item-secrets.ts.
 */
export async function writableTargetItem(fastify: any, request: any, reply: any, targetItemId: string) {
  const target = await fastify.prisma.item.findUnique({ where: { id: targetItemId } });
  const membership = target ? await checkSpaceAccess(fastify.prisma, request.user.userId, target.spaceId, request.isAdminMode) : null;
  if (!target || !membership) { reply.notFound('Élément cible introuvable'); return null; }
  if (membership.role !== 'OWNER' && membership.role !== 'MEMBER') { reply.forbidden("Vous ne pouvez pas modifier l'élément cible"); return null; }
  if (isLocked(target) && !(await adminLockBypass(fastify.prisma, request))) { reply.forbidden(LOCKED_MESSAGE); return null; }
  return target;
}
