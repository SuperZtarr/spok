/*
 * Fusion de deux items : choix champ par champ (source/target), absorption des enfants,
 * contributions, contenus et relations, puis suppression de la source. L'assigné retenu conserve sa date et son
 * auteur d'assignation (assignedAt / assignedById) — pas de nouvel accusé de lecture.
 * Fusion et absorption refusées si un item concerné est une copie de séance verrouillée (itemLock).
 * Tous les items lus doivent appartenir à l'espace de l'URL (celui dont l'accès est contrôlé) — 404 sinon.
 * Un MEMBER ne fusionne / n'absorbe que des items qu'il a créés ou qui lui sont assignés (source ET cible ;
 * parent ET chaque enfant) — canMemberManageItem. Sans cette garde, la fusion réécrit l'item d'un autre et,
 * en gardant l'assignation de la source, lui en transfère les droits (revue sécu 2026-10-15). OWNER : libre.
 * Contenus (images, fichiers, liens, schémas — lot 5, décision Thomas 2026-11-11) : cumulés sur l'élément gardé (cible,
 * ou parent pour l'absorption), doublons retirés, refus 400 au-delà du plafond AVANT toute écriture
 * (utils/contentMerge.ts). GET /:id/merge-preview?targetItemId= renvoie le même calcul pour la modale.
 * Références externes (règle item-external-refs, 2026-11-13) : cumulées de la même façon sur l'élément gardé (fusion et
 * absorption), doublons sans casse retirés, refus 400 au-delà de 20 AVANT toute écriture (utils/externalRefsMerge.ts).
 * Absorption (2026-11-26) : corps optionnel { childIds } = enfants choisis dans la modale « Absorber » ; les enfants
 * non choisis restent enfants, intacts. Sans corps : tous les enfants directs (MCP, anciens appels). Le titre de chaque
 * enfant absorbé devient un <h3> échappé (escapeHtml) : c'est du texte brut inséré dans du HTML.
 * Données sécurisées (2026-11-20) : rattachées à l'élément gardé avant la suppression des éléments réunis, auteur et
 * visibilité inchangés (même espace) — utils/itemSecrets.ts. Pas de plafond appliqué à la fusion.
 * Fichiers (2026-11-26) : doublons écartés et images d'une description non gardée vont à la corbeille du stockage
 * s'ils ne servent plus nulle part (utils/storageTrash.ts, motif MERGE).
 * Copie de séance (lockedAt) : verrou levé pour un admin global en mode admin (adminLockBypass, 2026-12-15).
 */
import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { createAuditLog, serializeItemForAudit } from '../utils/audit.js';
import { checkSpaceAccess } from './items.js';
import { adminLockBypass, isLocked, LOCKED_MESSAGE } from '../utils/itemLock.js';
import { canMemberManageItem } from '../utils/itemOwnership.js';
import { loadContentMergePlan, applyContentMergePlan, ContentMergeError } from '../utils/contentMerge.js';
import { loadExternalRefsMerge, applyExternalRefsMerge } from '../utils/externalRefsMerge.js';
import { moveItemSecrets } from '../utils/itemSecrets.js';
import { itemFileUrls, trashUnusedFiles } from '../utils/storageTrash.js';
import { escapeHtml } from '../utils/emailTemplate.js';

const mergeItemSchema = z.object({
  targetItemId: z.string(),
  // For each field, which item to keep: 'source' or 'target'
  keep: z.object({
    title: z.enum(['source', 'target']),
    type: z.enum(['source', 'target']),
    status: z.enum(['source', 'target']),
    priority: z.enum(['source', 'target']),
    assignedToId: z.enum(['source', 'target']),
    startDate: z.enum(['source', 'target']),
    endDate: z.enum(['source', 'target']),
    dueDate: z.enum(['source', 'target']),
    url: z.enum(['source', 'target']).optional(), // ignoré depuis le lot 4 (plus d'Item.url : contenus réunis)
    description: z.enum(['source', 'target', 'concat']),
  }),
});

// Corps optionnel : childIds = enfants directs choisis dans la modale « Absorber » ; absent = tous les enfants directs.
// Un id qui n'est pas un enfant direct de l'élément est ignoré.
const absorbChildrenSchema = z.object({
  childIds: z.array(z.string()).optional(),
});

export const itemMergeRoutes: FastifyPluginAsync = async (fastify) => {

  // POST /spaces/:spaceId/items/:id/merge
  // Merge source item (id) INTO target item (targetItemId)
  // Source is deleted after merge
  fastify.post<{
    Params: { spaceId: string; id: string };
    Body: z.infer<typeof mergeItemSchema>;
  }>('/:id/merge', async (request, reply) => {
    const membership = await checkSpaceAccess(fastify.prisma, request.user.userId, request.params.spaceId, request.isAdminMode);
    if (!membership) return reply.notFound('Space not found');
    if (membership.role !== 'OWNER' && membership.role !== 'MEMBER') {
      return reply.forbidden('Viewers cannot merge items');
    }

    const { targetItemId, keep } = mergeItemSchema.parse(request.body);
    const sourceId = request.params.id;

    if (sourceId === targetItemId) {
      return reply.badRequest('Cannot merge an item with itself');
    }

    // Fetch both items with relations
    // Les deux items doivent appartenir à l'espace contrôlé (sinon fusion d'items d'un espace fermé)
    const [source, target] = await Promise.all([
      fastify.prisma.item.findFirst({
        where: { id: sourceId, spaceId: request.params.spaceId },
        include: { tags: true, relationsFrom: true, relationsTo: true },
      }),
      fastify.prisma.item.findFirst({
        where: { id: targetItemId, spaceId: request.params.spaceId },
        include: { tags: true, relationsFrom: true, relationsTo: true },
      }),
    ]);

    if (!source) return reply.notFound('Source item not found');
    if (!target) return reply.notFound('Target item not found');
    if ((isLocked(source) || isLocked(target)) && !(await adminLockBypass(fastify.prisma, request))) return reply.forbidden(LOCKED_MESSAGE);
    if (membership.role === 'MEMBER'
      && !(canMemberManageItem(source, request.user.userId) && canMemberManageItem(target, request.user.userId))) {
      return reply.forbidden('Members can only merge items they created or are assigned to');
    }

    // Contenus : plan calculé et plafond vérifié avant toute écriture
    const contentPlan = await loadContentMergePlan(fastify.prisma, targetItemId, [sourceId]);
    if (contentPlan.tooMany) return reply.badRequest(new ContentMergeError(contentPlan).message);
    // Références externes : même principe (cumul sans doublon, limites vérifiées avant écriture)
    const refsPlan = await loadExternalRefsMerge(fastify.prisma, targetItemId, [sourceId]);
    if (refsPlan.error) return reply.badRequest(refsPlan.error);

    const beforeSource = serializeItemForAudit(source);
    const beforeTarget = serializeItemForAudit(target);

    // Build merged data
    const pick = (field: keyof typeof keep) => keep[field] === 'source' ? source : target;

    // Description: source, target, or concatenated
    let mergedDescription: string | null = null;
    if (keep.description === 'source') {
      mergedDescription = source.description;
    } else if (keep.description === 'target') {
      mergedDescription = target.description;
    } else {
      const parts: string[] = [];
      if (target.description) parts.push(target.description);
      if (source.description) parts.push(source.description);
      mergedDescription = parts.length > 0 ? parts.join('\n<hr />\n') : null;
    }

    // Update target with merged data
    await fastify.prisma.item.update({
      where: { id: targetItemId },
      data: {
        title: pick('title').title,
        type: pick('type').type as any,
        status: pick('status').status,
        priority: pick('priority').priority,
        // L'assignation retenue garde sa date/auteur d'origine (accusé de lecture, utils/assignment.ts)
        assignedToId: pick('assignedToId').assignedToId,
        assignedToName: pick('assignedToId').assignedToName,
        assignedAt: pick('assignedToId').assignedAt,
        assignedById: pick('assignedToId').assignedById,
        startDate: pick('startDate').startDate,
        endDate: pick('endDate').endDate,
        dueDate: pick('dueDate').dueDate,
        description: mergedDescription,
      },
    });

    // Move children from source to target
    await fastify.prisma.item.updateMany({
      where: { parentId: sourceId },
      data: { parentId: targetItemId },
    });

    // Contenus de la source ajoutés à la cible, après les siens dans chaque sorte, doublons retirés
    const removedDuplicates = await applyContentMergePlan(fastify.prisma, targetItemId, contentPlan);
    await moveItemSecrets(fastify.prisma, [sourceId], targetItemId);
    await applyExternalRefsMerge(fastify.prisma, refsPlan);

    // Move contributions from source to target
    await fastify.prisma.contribution.updateMany({
      where: { itemId: sourceId },
      data: { itemId: targetItemId },
    });

    // Merge tags (union) — add source tags not already on target
    const targetTagIds = new Set(target.tags.map(t => t.tagId));
    const newTagIds = source.tags.filter(t => !targetTagIds.has(t.tagId)).map(t => t.tagId);
    if (newTagIds.length > 0) {
      await fastify.prisma.itemTag.createMany({
        data: newTagIds.map(tagId => ({ itemId: targetItemId, tagId })),
        skipDuplicates: true,
      });
    }
    // Remove source item tags
    await fastify.prisma.itemTag.deleteMany({ where: { itemId: sourceId } });

    // Merge relations — transfer source relations to target (skip duplicates and self-refs)
    const existingFromPairs = new Set(target.relationsFrom.map(r => `${r.toItemId}::${r.type}`));
    const existingToPairs = new Set(target.relationsTo.map(r => `${r.fromItemId}::${r.type}`));

    for (const rel of source.relationsFrom) {
      if (rel.toItemId === targetItemId) continue; // skip self-ref
      if (existingFromPairs.has(`${rel.toItemId}::${rel.type}`)) continue; // skip duplicate
      await fastify.prisma.itemRelation.update({
        where: { id: rel.id },
        data: { fromItemId: targetItemId },
      });
    }
    for (const rel of source.relationsTo) {
      if (rel.fromItemId === targetItemId) continue;
      if (existingToPairs.has(`${rel.fromItemId}::${rel.type}`)) continue;
      await fastify.prisma.itemRelation.update({
        where: { id: rel.id },
        data: { toItemId: targetItemId },
      });
    }

    // Delete remaining relations that couldn't be transferred (duplicates)
    await fastify.prisma.itemRelation.deleteMany({
      where: { OR: [{ fromItemId: sourceId }, { toItemId: sourceId }] },
    });

    // Delete source item
    await fastify.prisma.item.delete({ where: { id: sourceId } });

    // Audit logs
    await createAuditLog(fastify.prisma, {
      action: 'DELETE',
      entity: 'Item',
      entityId: sourceId,
      userId: request.user.userId,
      spaceId: request.params.spaceId,
      changes: { before: { ...beforeSource, mergedInto: targetItemId } as Record<string, unknown> },
    });
    await createAuditLog(fastify.prisma, {
      action: 'UPDATE',
      entity: 'Item',
      entityId: targetItemId,
      userId: request.user.userId,
      spaceId: request.params.spaceId,
      changes: { before: beforeTarget, after: { mergedFrom: sourceId } as Record<string, unknown> },
    });

    // Doublons écartés, images d'une description non gardée : corbeille s'ils ne servent plus (2026-11-26)
    await trashUnusedFiles(fastify.prisma, [{
      urls: itemFileUrls([source], removedDuplicates ?? []), reason: 'MERGE', itemId: source.id, itemTitle: source.title,
      spaceId: source.spaceId,
    }], request.log);

    // Return updated target
    const result = await fastify.prisma.item.findUnique({
      where: { id: targetItemId },
      include: { tags: true, relationsFrom: true, relationsTo: true, contributions: true },
    });

    return result;
  });

  // GET /spaces/:spaceId/items/:id/merge-preview?targetItemId= — contenus après fusion de :id dans la cible
  // (même calcul que /merge : la modale annonce ce qui sera appliqué). Lecture seule, accès à l'espace suffisant.
  fastify.get<{
    Params: { spaceId: string; id: string };
    Querystring: { targetItemId?: string };
  }>('/:id/merge-preview', async (request, reply) => {
    const membership = await checkSpaceAccess(fastify.prisma, request.user.userId, request.params.spaceId, request.isAdminMode);
    if (!membership) return reply.notFound('Space not found');
    const targetItemId = request.query.targetItemId;
    if (!targetItemId || targetItemId === request.params.id) return reply.badRequest('targetItemId required');
    const [source, target] = await Promise.all([
      fastify.prisma.item.findFirst({ where: { id: request.params.id, spaceId: request.params.spaceId }, select: { id: true } }),
      fastify.prisma.item.findFirst({ where: { id: targetItemId, spaceId: request.params.spaceId }, select: { id: true } }),
    ]);
    if (!source || !target) return reply.notFound('Item not found');
    const plan = await loadContentMergePlan(fastify.prisma, targetItemId, [request.params.id]);
    return {
      contents: {
        target: plan.keptCount, source: plan.incomingCount, duplicates: plan.duplicateIds.length,
        total: plan.total, max: plan.max, tooMany: plan.tooMany,
      },
    };
  });

  // POST /spaces/:spaceId/items/:id/absorb-children
  // Absorbe les enfants directs choisis (childIds) ou, sans corps, tous les enfants directs ; les autres restent enfants
  fastify.post<{
    Params: { spaceId: string; id: string };
    Body: z.infer<typeof absorbChildrenSchema> | undefined;
  }>('/:id/absorb-children', async (request, reply) => {
    const bodyParsed = absorbChildrenSchema.safeParse(request.body ?? {});
    if (!bodyParsed.success) return reply.badRequest('Invalid childIds');
    const chosen = bodyParsed.data.childIds ? new Set(bodyParsed.data.childIds) : null;
    const membership = await checkSpaceAccess(fastify.prisma, request.user.userId, request.params.spaceId, request.isAdminMode);
    if (!membership) return reply.notFound('Space not found');
    if (membership.role !== 'OWNER' && membership.role !== 'MEMBER') {
      return reply.forbidden('Viewers cannot absorb items');
    }

    const parentId = request.params.id;
    const parent = await fastify.prisma.item.findFirst({
      where: { id: parentId, spaceId: request.params.spaceId },
      include: { tags: true },
    });
    if (!parent) return reply.notFound('Item not found');

    const allChildren = await fastify.prisma.item.findMany({
      where: { parentId, spaceId: request.params.spaceId },
      orderBy: { position: 'asc' },
      include: { tags: true, relationsFrom: true, relationsTo: true },
    });

    if (allChildren.length === 0) {
      return reply.badRequest('No children to absorb');
    }
    const children = chosen ? allChildren.filter((c) => chosen.has(c.id)) : allChildren;
    if (children.length === 0) return reply.badRequest('No child selected');
    if ((isLocked(parent) || children.some(isLocked)) && !(await adminLockBypass(fastify.prisma, request))) return reply.forbidden(LOCKED_MESSAGE);
    if (membership.role === 'MEMBER'
      && ![parent, ...children].every(i => canMemberManageItem(i, request.user.userId))) {
      return reply.forbidden('Members can only absorb items they created or are assigned to');
    }

    // Contenus des enfants cumulés sur le parent (avant leur suppression, qui les emporterait) ; plafond vérifié d'abord
    const contentPlan = await loadContentMergePlan(fastify.prisma, parentId, children.map(c => c.id));
    if (contentPlan.tooMany) return reply.badRequest(new ContentMergeError(contentPlan).message);
    const refsPlan = await loadExternalRefsMerge(fastify.prisma, parentId, children.map(c => c.id));
    if (refsPlan.error) return reply.badRequest(refsPlan.error);
    const removedDuplicates = await applyContentMergePlan(fastify.prisma, parentId, contentPlan);
    await moveItemSecrets(fastify.prisma, children.map((c) => c.id), parentId);
    await applyExternalRefsMerge(fastify.prisma, refsPlan);

    const beforeParent = serializeItemForAudit(parent);

    // Build concatenated description
    const descParts: string[] = [];
    if (parent.description) descParts.push(parent.description);

    const parentTagIds = new Set(parent.tags.map(t => t.tagId));
    const allNewTagIds: string[] = [];

    for (const child of children) {
      // Add child content with title as separator
      if (child.title || child.description) {
        let section = '';
        // Titre échappé : texte brut inséré dans du HTML (« A & B », « <x> ») — bug 2026-12-14
        if (child.title) section += `<h3>${escapeHtml(child.title)}</h3>\n`;
        if (child.description) section += child.description;
        descParts.push(section);
      }

      // Move grandchildren to parent
      await fastify.prisma.item.updateMany({
        where: { parentId: child.id },
        data: { parentId },
      });

      // Move contributions to parent
      await fastify.prisma.contribution.updateMany({
        where: { itemId: child.id },
        data: { itemId: parentId },
      });

      // Collect tags
      for (const tag of child.tags) {
        if (!parentTagIds.has(tag.tagId)) {
          parentTagIds.add(tag.tagId);
          allNewTagIds.push(tag.tagId);
        }
      }

      // Remove child tags before deleting
      await fastify.prisma.itemTag.deleteMany({ where: { itemId: child.id } });

      // Transfer relations (skip self-refs and duplicates)
      for (const rel of child.relationsFrom) {
        if (rel.toItemId === parentId) continue;
        try {
          await fastify.prisma.itemRelation.update({
            where: { id: rel.id },
            data: { fromItemId: parentId },
          });
        } catch { /* duplicate — will be cleaned up */ }
      }
      for (const rel of child.relationsTo) {
        if (rel.fromItemId === parentId) continue;
        try {
          await fastify.prisma.itemRelation.update({
            where: { id: rel.id },
            data: { toItemId: parentId },
          });
        } catch { /* duplicate */ }
      }

      // Delete remaining relations
      await fastify.prisma.itemRelation.deleteMany({
        where: { OR: [{ fromItemId: child.id }, { toItemId: child.id }] },
      });

      // Audit log for child deletion
      await createAuditLog(fastify.prisma, {
        action: 'DELETE',
        entity: 'Item',
        entityId: child.id,
        userId: request.user.userId,
        spaceId: request.params.spaceId,
        changes: { before: { ...serializeItemForAudit(child), absorbedInto: parentId } as Record<string, unknown> },
      });

      // Delete child
      await fastify.prisma.item.delete({ where: { id: child.id } });
    }

    // Add new tags to parent
    if (allNewTagIds.length > 0) {
      await fastify.prisma.itemTag.createMany({
        data: allNewTagIds.map(tagId => ({ itemId: parentId, tagId })),
        skipDuplicates: true,
      });
    }

    // Update parent description
    const mergedDescription = descParts.length > 0 ? descParts.join('\n') : null;
    await fastify.prisma.item.update({
      where: { id: parentId },
      data: { description: mergedDescription },
    });

    // Audit log for parent update
    await createAuditLog(fastify.prisma, {
      action: 'UPDATE',
      entity: 'Item',
      entityId: parentId,
      userId: request.user.userId,
      spaceId: request.params.spaceId,
      changes: { before: beforeParent, after: { absorbedChildren: children.map(c => c.id) } as Record<string, unknown> },
    });

    // Doublons écartés : corbeille s'ils ne servent plus (descriptions reprises par le parent : gardées)
    await trashUnusedFiles(fastify.prisma, [{
      urls: itemFileUrls(children, removedDuplicates ?? []), reason: 'MERGE', itemId: parentId, itemTitle: parent.title,
      spaceId: parent.spaceId,
    }], request.log);

    const result = await fastify.prisma.item.findUnique({
      where: { id: parentId },
      include: { tags: true, relationsFrom: true, relationsTo: true, contributions: true },
    });

    return result;
  });
};
