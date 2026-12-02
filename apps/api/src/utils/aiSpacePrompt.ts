/*
 * Construction du prompt d'une action IA sur un espace (route routes/space-ai.ts, registre shared aiActions.ts).
 * buildSpaceAiPrompt(prisma, spaceId, actionId, now) → { prompt, itemCount, truncated } :
 *   consignes de l'action + date du jour (pour juger échéances et retards) + l'espace (nom, description) + ses éléments
 *   en arborescence (indentation = hiérarchie parentId) : type, titre, statut, priorité, dates, assigné, tags,
 *   relations sortantes, description en texte brut (HTML de l'éditeur retiré, coupée à DESCRIPTION_MAX_CHARS).
 * Seul l'espace demandé est envoyé (pas ses sous-espaces). Les droits sont vérifiés par la route (lecture de l'espace
 * suffit à lire ses éléments). Jamais de données sécurisées, contenus, e-mails ni contributions.
 * Au-delà d'AI_PROMPT_MAX_CHARS, les éléments suivants ne sont pas envoyés : truncated = true, et le prompt le dit à l'IA.
 */
import { AI_PROMPT_MAX_CHARS, getAiAction, type AiActionId } from '@spok/shared';

const DESCRIPTION_MAX_CHARS = 1500;

interface PromptItem {
  id: string;
  type: string;
  title: string;
  description: string | null;
  status: string | null;
  priority: number | null;
  startDate: Date | null;
  endDate: Date | null;
  dueDate: Date | null;
  parentId: string | null;
  assignedToName: string | null;
  assignedTo: { name: string | null } | null;
  tags: Array<{ tag: { name: string } }>;
  relationsFrom: Array<{ type: string; toItem: { title: string } }>;
}

/** HTML de l'éditeur → texte brut sur une ligne (balises retirées, entités courantes décodées) */
export function htmlToPlainText(html: string): string {
  return html
    .replace(/<(br|\/p|\/li|\/h[1-6]|\/div)[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, '\'')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** Une ligne par élément, indentée selon sa profondeur */
export function formatItemLine(item: PromptItem, depth: number): string {
  const facts: string[] = [];
  if (item.status) facts.push(`statut ${item.status}`);
  if (item.priority) facts.push(`priorité ${item.priority}/4`);
  if (item.startDate || item.endDate) facts.push(`du ${day(item.startDate) ?? '?'} au ${day(item.endDate) ?? '?'}`);
  if (item.dueDate) facts.push(`échéance ${day(item.dueDate)}`);
  const assignee = item.assignedTo?.name ?? item.assignedToName;
  if (assignee) facts.push(`assigné à ${assignee}`);
  if (item.tags.length) facts.push(`tags ${item.tags.map((t) => t.tag.name).join(', ')}`);
  for (const r of item.relationsFrom) facts.push(`${r.type} → « ${r.toItem.title} »`);
  let line = `${'  '.repeat(depth)}- [${item.type}] ${item.title}${facts.length ? ` (${facts.join(' ; ')})` : ''}`;
  const description = item.description ? htmlToPlainText(item.description) : '';
  if (description) {
    const cut = description.length > DESCRIPTION_MAX_CHARS ? `${description.slice(0, DESCRIPTION_MAX_CHARS)}…` : description;
    line += `\n${'  '.repeat(depth + 1)}${cut}`;
  }
  return line;
}

/** Ordre d'arborescence : chaque parent suivi de ses enfants ; un parent absent de la liste → racine */
export function orderAsTree(items: PromptItem[]): Array<{ item: PromptItem; depth: number }> {
  const ids = new Set(items.map((i) => i.id));
  const children = new Map<string | null, PromptItem[]>();
  for (const item of items) {
    const key = item.parentId && ids.has(item.parentId) ? item.parentId : null;
    children.set(key, [...(children.get(key) ?? []), item]);
  }
  const out: Array<{ item: PromptItem; depth: number }> = [];
  const visit = (parentId: string | null, depth: number) => {
    for (const item of children.get(parentId) ?? []) {
      out.push({ item, depth });
      visit(item.id, depth + 1);
    }
  };
  visit(null, 0);
  return out;
}

export async function buildSpaceAiPrompt(prisma: any, spaceId: string, actionId: AiActionId, now = new Date()) {
  const action = getAiAction(actionId);
  const space = await prisma.space.findUnique({ where: { id: spaceId }, select: { name: true, description: true } });
  const items: PromptItem[] = await prisma.item.findMany({
    where: { spaceId },
    select: {
      id: true, type: true, title: true, description: true, status: true, priority: true,
      startDate: true, endDate: true, dueDate: true, parentId: true, assignedToName: true,
      assignedTo: { select: { name: true } },
      tags: { select: { tag: { select: { name: true } } } },
      relationsFrom: { select: { type: true, toItem: { select: { title: true } } } },
    },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  });

  const header = [
    action.instructions,
    '',
    `Date du jour : ${day(now)}.`,
    `Relations : blocks = empêche la cible de démarrer ; implements = réalise la cible ; drives = pilote les dates de la cible ; relates = simple lien.`,
    '',
    `# Espace « ${space?.name ?? ''} »`,
    space?.description ? htmlToPlainText(space.description) : '',
    '',
    `## Éléments (${items.length})`,
  ].join('\n');

  const lines: string[] = [];
  let size = header.length;
  let truncated = false;
  for (const { item, depth } of orderAsTree(items)) {
    const line = formatItemLine(item, depth);
    if (size + line.length + 1 > AI_PROMPT_MAX_CHARS) { truncated = true; break; }
    lines.push(line);
    size += line.length + 1;
  }
  const footer = truncated
    ? `\n\n(Liste tronquée : seuls ${lines.length} éléments sur ${items.length} ont été transmis. Signale-le au début de ta réponse.)`
    : '';
  return { prompt: `${header}\n${lines.join('\n')}${footer}`, itemCount: lines.length, truncated };
}
