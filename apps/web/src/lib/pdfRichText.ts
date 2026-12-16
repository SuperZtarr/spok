/* Rendu du texte riche (HTML des descriptions et contributions) dans un PDF jsPDF, en vrai texte sélectionnable.
 * Pourquoi : l'export PDF de la fiche aplatissait la description en texte brut (signalement cmx7lfrb300i36tl9njnzpimv,
 * 2026-12-03) ; ce module conserve titres, gras / italique / souligné / barré, listes (puces, numéros, cases à cocher),
 * liens cliquables, citations, code, séparateurs ; tableaux = vrais tableaux quadrillés (jspdf-autotable : en-tête
 * PDF_TABLE_HEAD_STYLES violet répété à chaque page, cellules fusionnées gardées ; dans une cellule, texte simple).
 * Images (2026-12-04) : dessinées à leur place si l'appelant les a chargées (loadPdfImages → opts.images, clé = src),
 * largeur ≤ texte et ≤ taille réelle, hauteur ≤ PDF_IMAGE_MAX_H ; sinon (illisible : CORS, réseau) mention
 * « [Image : alt] ». Contenus intégrés (iframe) : mention. Les exports qui utilisent les images sont donc asynchrones.
 * - htmlToPdfBlocks(html) : HTML → blocs de segments stylés (pur, testable) ; le HTML est d'abord passé par sanitizeHtml.
 *   Texte sans aucune balise (ancien texte brut) : ses retours à la ligne sont gardés.
 * - renderRichText(doc, html, opts) : écrit les blocs à partir de opts.y (ligne de base de la première ligne), passe à la
 *   ligne mot par mot sur opts.width, change de page dès qu'une ligne dépasserait opts.pageBottom ; renvoie le y suivant.
 * Lisibilité (retour de test cmx8179nx00bv12q42v3f89f1, 2026-12-03) : titres en bleu comme à l'écran, nettement plus
 * grands (H1 ×1,78, H2 ×1,5, H3 ×1,28) et aérés ; paragraphes espacés d'une demi-ligne ; surlignage (mark) = fond jaune.
 * opts.maxHeadingSize (2026-12-16) : plafonne les intertitres sous les titres d'éléments écrits à part (Vue Texte, où
 * les intertitres bleus des descriptions masquaient les titres d'éléments).
 * - pdfSafeText(s) : police helvetica / courier = jeu WinAnsi. Les caractères courants hors de ce jeu sont remplacés
 *   (flèches → « -> », coches → « [x] », ≤ ≥ ≠, espaces fines) ; les autres (emoji…) sont retirés plutôt qu'imprimés
 *   en caractères illisibles. À utiliser aussi pour tout texte écrit à part dans le PDF (titres des éléments).
 * Règles : ne jamais lui passer de HTML déjà rendu en texte. Laisse la police en helvetica normal, texte noir. */
import type { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { sanitizeHtml, isSafeUrl } from './sanitizeHtml';

export interface PdfRunStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  /** Surlignage (mark) */
  highlight?: boolean;
  href?: string;
}

/** Caractères hors WinAnsi les plus courants → équivalent lisible */
const CHAR_SUBSTITUTES: Record<string, string> = {
  '→': '->', '⇒': '=>', '⟶': '->', '➜': '->', '➔': '->', '←': '<-', '⇐': '<=', '↔': '<->', '⇔': '<=>',
  '↑': '^', '↓': 'v', '✓': '[x]', '✔': '[x]', '✅': '[x]', '☑': '[x]', '☐': '[ ]', '⬜': '[ ]',
  '❌': 'X', '✗': 'X', '✘': 'X', '≤': '<=', '≥': '>=', '≠': '!=', '≈': '~', '⚠': '/!\\', '★': '*', '☆': '*',
  ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ', '​': '', '‑': '-', '−': '-',
};
/** Caractères de WinAnsi hors Latin-1 (plage 0x80–0x9F du codage) */
const WINANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

/** Texte écrivable avec les polices standard du PDF : substitutions, puis retrait de ce qui reste hors WinAnsi. */
export function pdfSafeText(s: string): string {
  let out = '';
  for (const ch of s) {
    const sub = CHAR_SUBSTITUTES[ch];
    if (sub !== undefined) { out += sub; continue; }
    const code = ch.codePointAt(0)!;
    if (code === 10 || code === 9 || (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WINANSI_EXTRA.has(ch)) out += ch;
  }
  return out;
}

export interface PdfRun extends PdfRunStyle {
  /** '\n' = retour à la ligne forcé */
  text: string;
}

export interface PdfBlock {
  runs: PdfRun[];
  /** Niveau de retrait (listes, citations) */
  indent: number;
  /** Puce, numéro ou case de liste, écrit dans la marge du retrait */
  prefix?: string;
  /** Facteur de taille de police (titres) */
  scale: number;
  quote?: boolean;
  /** Séparateur horizontal (hr) : pas de texte */
  rule?: boolean;
  heading?: boolean;
  /** Tableau (dessiné par jspdf-autotable) : pas de runs */
  table?: PdfTable;
  /** Image (src brut de la balise, clé de opts.images) : pas de runs */
  image?: { src: string; alt: string };
}

/** Image prête pour jsPDF : JPEG en data URL et dimensions en pixels. */
export interface PdfImage {
  dataUrl: string;
  width: number;
  height: number;
}

/** Hauteur maximale d'une image dans le PDF (mm) : environ la moitié de la zone de texte d'une page A4. */
export const PDF_IMAGE_MAX_H = 130;
/** Largeur max des images converties : 2× l'affichage, net sans alourdir le PDF. */
const PDF_IMAGE_MAX_PX = 1280;

/** Charge une image (même origine ou stockage autorisant CORS) et la convertit en JPEG sur fond blanc ; null si
 *  illisible (CORS, réseau, format) — l'export garde alors la mention « [Image : …] ». */
export async function loadPdfImage(url: string): Promise<PdfImage | null> {
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob());
    const scale = Math.min(1, PDF_IMAGE_MAX_PX / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) { bitmap.close(); return null; }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.85), width: canvas.width, height: canvas.height };
  } catch {
    return null;
  }
}

/** Adresses des images (src des balises img) d'un ou plusieurs HTML, sans doublon. */
export function collectImageSources(htmls: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const html of htmls) {
    if (!html || !/<img/i.test(html)) continue;
    const body = new DOMParser().parseFromString(`<body>${sanitizeHtml(html)}</body>`, 'text/html').body;
    body.querySelectorAll('img[src]').forEach((img) => { const src = img.getAttribute('src'); if (src) out.add(src); });
  }
  return [...out];
}

/** Charge toutes les images en parallèle ; la carte ne contient que celles qui ont pu être lues. */
export async function loadPdfImages(srcs: string[], load: (url: string) => Promise<PdfImage | null> = loadPdfImage): Promise<Map<string, PdfImage>> {
  const map = new Map<string, PdfImage>();
  await Promise.all(srcs.map(async (src) => { const img = await load(src); if (img) map.set(src, img); }));
  return map;
}

/** Dessine une image dont le haut est en `top` (mm), dans la largeur donnée ; saute de page si elle ne tient pas.
 *  Renvoie le bas de l'image. Taille : ≤ largeur, ≤ taille réelle (96 ppp), ≤ maxH. */
export function drawPdfImage(doc: PdfDoc, img: PdfImage, o: { x: number; top: number; width: number; maxH?: number; pageTop: number; pageBottom: number }): number {
  const PX_TO_MM = 25.4 / 96;
  let w = Math.min(o.width, img.width * PX_TO_MM);
  let h = (w * img.height) / img.width;
  const maxH = o.maxH ?? PDF_IMAGE_MAX_H;
  if (h > maxH) { w = (w * maxH) / h; h = maxH; }
  let top = o.top;
  if (top + h > o.pageBottom) { doc.addPage(); top = o.pageTop; }
  doc.addImage(img.dataUrl, 'JPEG', o.x, top, w, h);
  return top + h;
}

export interface PdfTableCell {
  content: string;
  colSpan?: number;
  rowSpan?: number;
  /** Cellule d'en-tête (th) hors de la ligne d'en-tête */
  bold?: boolean;
}

export interface PdfTable {
  /** Rangées d'en-tête : celles en tête du tableau dont toutes les cellules sont des th (ou dans thead) */
  head: PdfTableCell[][];
  body: PdfTableCell[][];
}

/** Texte d'une cellule : retours à la ligne entre blocs et sur br, styles en ligne perdus (une police par cellule). */
function cellText(node: Node): string {
  let out = '';
  const visit = (n: Node) => {
    if (n.nodeType === 3) { out += pdfSafeText(n.nodeValue || '').replace(/\s+/g, ' '); return; }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') { out += '\n'; return; }
    if (tag === 'img') { const alt = pdfSafeText(el.getAttribute('alt') || '').trim(); out += `[Image${alt ? ` : ${alt}` : ''}]`; return; }
    if (tag === 'input' && el.getAttribute('type') === 'checkbox') { out += el.hasAttribute('checked') ? '[x] ' : '[ ] '; return; }
    const block = /^(p|div|h[1-6]|li|pre|blockquote|ul|ol|table|tr)$/.test(tag);
    if (block && out && !out.endsWith('\n')) out += '\n';
    if (tag === 'li') out += '• ';
    el.childNodes.forEach(visit);
    if (block && !out.endsWith('\n')) out += '\n';
  };
  node.childNodes.forEach(visit);
  return out.split('\n').map(l => l.trim()).filter(Boolean).join('\n');
}

function buildTable(table: Element): PdfTable {
  const head: PdfTableCell[][] = [];
  const body: PdfTableCell[][] = [];
  // Rangées du tableau lui-même (pas celles d'un tableau imbriqué)
  const rows = Array.from(table.querySelectorAll('tr')).filter(r => r.closest('table') === table);
  for (const row of rows) {
    const cells = Array.from(row.children).filter(c => /^(td|th)$/i.test(c.tagName));
    if (!cells.length) continue;
    const isHead = body.length === 0 && (row.closest('thead') !== null || cells.every(c => c.tagName.toLowerCase() === 'th'));
    const out = cells.map((c): PdfTableCell => {
      const cell: PdfTableCell = { content: cellText(c) };
      const colSpan = Number(c.getAttribute('colspan')) || 1;
      const rowSpan = Number(c.getAttribute('rowspan')) || 1;
      if (colSpan > 1) cell.colSpan = colSpan;
      if (rowSpan > 1) cell.rowSpan = rowSpan;
      if (!isHead && c.tagName.toLowerCase() === 'th') cell.bold = true;
      return cell;
    });
    (isHead ? head : body).push(out);
  }
  return { head, body };
}

interface Ctx {
  indent: number;
  quote: boolean;
  pre: boolean;
  inTask: boolean;
}

const HEADING_SCALE: Record<string, number> = { h1: 16 / 9, h2: 1.5, h3: 11.5 / 9, h4: 1.1, h5: 1.1, h6: 1.1 };

class BlockBuilder {
  blocks: PdfBlock[] = [];
  private cur: PdfBlock | null = null;
  private pendingPrefix: string | undefined;

  setPrefix(prefix: string) { this.pendingPrefix = prefix; }
  clearPrefix() { this.pendingPrefix = undefined; }

  open(ctx: Ctx, extra: Partial<PdfBlock> = {}) {
    this.flush();
    this.cur = { runs: [], indent: ctx.indent, scale: 1, quote: ctx.quote || undefined, ...extra };
    if (this.pendingPrefix !== undefined) { this.cur.prefix = this.pendingPrefix; this.pendingPrefix = undefined; }
  }

  add(text: string, style: PdfRunStyle, ctx: Ctx) {
    if (!text) return;
    if (!this.cur) {
      if (!text.trim() && !ctx.pre) return;
      this.open(ctx);
    }
    const runs = this.cur!.runs;
    const last = runs[runs.length - 1];
    // Espaces consécutifs fusionnés, comme à l'écran
    if (!ctx.pre && last && /[ \n]$/.test(last.text)) text = text.replace(/^ +/, '');
    if (!text) return;
    if (last && sameStyle(last, style)) last.text += text;
    else runs.push({ text, ...style });
  }

  table(table: PdfTable, ctx: Ctx) {
    this.flush();
    this.blocks.push({ runs: [], indent: ctx.indent, scale: 1, table });
  }

  rule() {
    this.flush();
    this.blocks.push({ runs: [], indent: 0, scale: 1, rule: true });
  }

  /** Image : bloc à part (le texte qui suit reprend dessous) ; une puce en attente reste pour le bloc suivant. */
  image(src: string, alt: string, ctx: Ctx) {
    this.flush();
    this.blocks.push({ runs: [], indent: ctx.indent, scale: 1, image: { src, alt } });
  }

  flush() {
    const b = this.cur;
    this.cur = null;
    if (!b) return;
    // Espaces de bord retirés (pas les retours à la ligne internes)
    while (b.runs.length && !b.runs[0].text.replace(/^[ \t]+/, '')) b.runs.shift();
    if (b.runs.length) b.runs[0].text = b.runs[0].text.replace(/^[ \t]+/, '');
    while (b.runs.length && !b.runs[b.runs.length - 1].text.replace(/[ \t\n]+$/, '')) b.runs.pop();
    if (b.runs.length) { const l = b.runs[b.runs.length - 1]; l.text = l.text.replace(/[ \t\n]+$/, ''); }
    if (b.runs.some(r => r.text.trim())) this.blocks.push(b);
  }
}

function sameStyle(a: PdfRunStyle, b: PdfRunStyle) {
  return !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.underline === !!b.underline
    && !!a.strike === !!b.strike && !!a.code === !!b.code && !!a.highlight === !!b.highlight && a.href === b.href;
}

function walkChildren(node: Node, b: BlockBuilder, style: PdfRunStyle, ctx: Ctx) {
  node.childNodes.forEach(child => walk(child, b, style, ctx));
}

function walk(node: Node, b: BlockBuilder, style: PdfRunStyle, ctx: Ctx) {
  if (node.nodeType === 3) {
    const raw = pdfSafeText(node.nodeValue || '');
    b.add(ctx.pre ? raw : raw.replace(/\s+/g, ' '), style, ctx);
    return;
  }
  if (node.nodeType !== 1) return;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  switch (tag) {
    case 'strong': case 'b': return walkChildren(el, b, { ...style, bold: true }, ctx);
    case 'em': case 'i': return walkChildren(el, b, { ...style, italic: true }, ctx);
    case 'u': return walkChildren(el, b, { ...style, underline: true }, ctx);
    case 's': case 'del': case 'strike': return walkChildren(el, b, { ...style, strike: true }, ctx);
    case 'code': return walkChildren(el, b, { ...style, code: true }, ctx);
    case 'mark': return walkChildren(el, b, { ...style, highlight: true }, ctx);
    case 'a': {
      const href = el.getAttribute('href');
      return walkChildren(el, b, href && isSafeUrl(href) ? { ...style, href } : style, ctx);
    }
    case 'br': return b.add('\n', style, ctx);
    case 'img': {
      const alt = pdfSafeText(el.getAttribute('alt') || '').trim();
      const src = el.getAttribute('src');
      if (src) return b.image(src, alt, ctx);
      return b.add(` [Image${alt ? ` : ${alt}` : ''}] `, { ...style, italic: true }, ctx);
    }
    case 'iframe': return b.add(' [Contenu intégré] ', { ...style, italic: true }, ctx);
    case 'input': {
      if (ctx.inTask || el.getAttribute('type') !== 'checkbox') return;
      return b.add(el.hasAttribute('checked') ? '[x] ' : '[ ] ', style, ctx);
    }
    case 'colgroup': case 'col': return;
  }

  if (HEADING_SCALE[tag]) {
    b.open(ctx, { scale: HEADING_SCALE[tag], heading: true });
    walkChildren(el, b, { ...style, bold: true }, ctx);
    return b.flush();
  }

  switch (tag) {
    case 'hr': return b.rule();
    case 'p': case 'summary':
      b.open(ctx);
      walkChildren(el, b, style, ctx);
      return b.flush();
    case 'pre':
      b.open(ctx);
      walkChildren(el, b, { ...style, code: true }, { ...ctx, pre: true });
      return b.flush();
    case 'blockquote':
      b.flush();
      walkChildren(el, b, style, { ...ctx, indent: ctx.indent + 1, quote: true });
      return b.flush();
    case 'ul': case 'ol': {
      b.flush();
      let n = Number(el.getAttribute('start')) || 1;
      const isTaskList = el.getAttribute('data-type') === 'taskList';
      for (const child of Array.from(el.children)) {
        if (child.tagName.toLowerCase() !== 'li') { walk(child, b, style, ctx); continue; }
        const isTask = isTaskList || child.getAttribute('data-type') === 'taskItem' || child.hasAttribute('data-checked');
        const prefix = isTask
          ? (child.getAttribute('data-checked') === 'true' ? '[x]' : '[ ]')
          : tag === 'ol' ? `${n++}.` : '•';
        b.setPrefix(prefix);
        walkChildren(child, b, style, { ...ctx, indent: ctx.indent + 1, inTask: isTask });
        b.flush();
        b.clearPrefix();
      }
      return;
    }
    case 'table': {
      const table = buildTable(el);
      if (table.head.length || table.body.length) b.table(table, ctx);
      return;
    }
    case 'div': case 'details': case 'li':
      b.flush();
      walkChildren(el, b, style, ctx);
      return b.flush();
    default:
      return walkChildren(el, b, style, ctx);
  }
}

/** HTML (description, contribution) → blocs stylés prêts à écrire dans le PDF. */
export function htmlToPdfBlocks(html: string | null | undefined): PdfBlock[] {
  if (!html?.trim()) return [];
  const ctx: Ctx = { indent: 0, quote: false, pre: false, inTask: false };
  // Texte sans balise : garder ses retours à la ligne (un bloc par paragraphe)
  if (!/<[a-z!/]/i.test(html)) {
    return html.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
      .map(p => ({ runs: [{ text: pdfSafeText(p.replace(/[ \t]*\n[ \t]*/g, '\n')) }], indent: 0, scale: 1 }));
  }
  const body = new DOMParser().parseFromString(`<body>${sanitizeHtml(html)}</body>`, 'text/html').body;
  const b = new BlockBuilder();
  walkChildren(body, b, {}, ctx);
  b.flush();
  return b.blocks;
}

/** Sous-ensemble de jsPDF utilisé (permet un faux document dans les tests). */
export type PdfDoc = Pick<jsPDF, 'setFont' | 'setFontSize' | 'setTextColor' | 'setDrawColor' | 'setFillColor' | 'setLineWidth'
  | 'getTextWidth' | 'text' | 'line' | 'rect' | 'link' | 'addPage' | 'addImage'>;

export interface RichTextOptions {
  x: number;
  /** Ligne de base de la première ligne (mm) */
  y: number;
  width: number;
  /** Taille de base (pt) */
  fontSize: number;
  /** Gris du texte courant (0 = noir) */
  color?: number;
  /** y de reprise après un saut de page */
  pageTop?: number;
  /** Dernière ligne de base admise sur la page */
  pageBottom?: number;
  /** Images déjà chargées (loadPdfImages), par src ; absente ou incomplète → mention « [Image : …] » */
  images?: Map<string, PdfImage>;
  /** Taille maximale (pt) des intertitres : H1 la prend, les autres niveaux s'échelonnent entre fontSize et elle.
   *  Pour un document où des titres d'éléments sont écrits à part (Vue Texte) : les intertitres doivent rester plus
   *  petits qu'eux. Absente : échelle HEADING_SCALE pleine (fiche d'un seul élément). */
  maxHeadingSize?: number;
}

const PT_TO_MM = 0.3528;
const INDENT_MM = 5;
const LINK_COLOR: [number, number, number] = [37, 99, 235];
/** Titres en bleu, comme dans l'éditeur */
const HEADING_COLOR: [number, number, number] = [29, 78, 216];
const HIGHLIGHT_COLOR: [number, number, number] = [254, 240, 138];

interface Token { text: string; style: PdfRunStyle; space: boolean; br: boolean; width: number }

function applyFont(doc: PdfDoc, style: PdfRunStyle, size: number) {
  const variant = style.bold && style.italic ? 'bolditalic' : style.bold ? 'bold' : style.italic ? 'italic' : 'normal';
  doc.setFont(style.code ? 'courier' : 'helvetica', variant);
  doc.setFontSize(size);
}

/** En-tête de TOUS les tableaux des exports PDF (fiche, vue Texte, PDF données, tableaux des descriptions) : violet,
 *  texte blanc gras (demande Thomas 2026-12-04). Seule source : ne pas redéfinir de couleur d'en-tête ailleurs. */
export const PDF_TABLE_HEAD_STYLES = { fillColor: [124, 58, 237] as [number, number, number], textColor: 255, fontStyle: 'bold' as const };

/** '#rrggbb' → [r, g, b] (couleurs hexadécimales des registres, pour jsPDF) ; gris si illisible. */
export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [107, 114, 128];
}

/** Dessine un tableau (jspdf-autotable) dont la première ligne de texte aurait sa ligne de base en `top` ;
 *  saute de page avec l'en-tête répété ; renvoie la ligne de base de ce qui suit. */
function renderTable(doc: PdfDoc, table: PdfTable, o: {
  x: number; width: number; top: number; fontSize: number; color: number; pageTop: number; pageBottom: number; bodyLineH: number;
}): number {
  const pdf = doc as jsPDF;
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const ascent = o.bodyLineH * 0.75;
  let startY = o.top - ascent;
  // Pas la place d'une rangée : le tableau commence sur la page suivante
  if (startY + o.bodyLineH * 2 > o.pageBottom) { doc.addPage(); startY = o.pageTop - ascent; }
  const toCell = (c: PdfTableCell) => ({
    content: c.content, colSpan: c.colSpan, rowSpan: c.rowSpan, styles: c.bold ? { fontStyle: 'bold' as const } : undefined,
  });
  autoTable(pdf, {
    startY,
    head: table.head.map(r => r.map(toCell)),
    body: table.body.map(r => r.map(toCell)),
    theme: 'grid',
    tableWidth: o.width,
    margin: { left: o.x, right: pageW - o.x - o.width, top: o.pageTop - ascent, bottom: pageH - o.pageBottom },
    showHead: 'everyPage',
    styles: { font: 'helvetica', fontSize: o.fontSize * 0.95, cellPadding: 1.5, textColor: o.color, lineColor: 200, lineWidth: 0.2, overflow: 'linebreak' },
    headStyles: PDF_TABLE_HEAD_STYLES,
  });
  const finalY = (pdf as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? startY;
  return finalY + ascent;
}

/** Écrit le HTML dans le document à partir de opts.y ; renvoie la ligne de base suivante. */
export function renderRichText(doc: PdfDoc, html: string | null | undefined, opts: RichTextOptions): number {
  const { x, width, fontSize, color = 0, pageTop = 15, pageBottom = 282 } = opts;
  let y = opts.y;
  // Image non chargée (illisible ou non demandée) → mention en italique à sa place
  const blocks = htmlToPdfBlocks(html).map((b): PdfBlock => b.image && !opts.images?.has(b.image.src)
    ? { runs: [{ text: `[Image${b.image.alt ? ` : ${b.image.alt}` : ''}]`, italic: true }], indent: b.indent, scale: 1 }
    : b);

  const ensureLine = () => {
    if (y > pageBottom) { doc.addPage(); y = pageTop; }
  };

  const bodyLineH = fontSize * PT_TO_MM * 1.35;
  blocks.forEach((block, bi) => {
    const size = block.heading && opts.maxHeadingSize && opts.maxHeadingSize < fontSize * HEADING_SCALE.h1
      ? fontSize + (block.scale - 1) / (HEADING_SCALE.h1 - 1) * Math.max(0, opts.maxHeadingSize - fontSize)
      : fontSize * block.scale;
    const lineH = size * PT_TO_MM * 1.35;
    // Espacement : titres aérés, paragraphes séparés d'une demi-ligne, éléments de liste plus serrés
    const prev = blocks[bi - 1];
    if (prev) {
      y += block.heading ? bodyLineH * 0.9
        : prev.heading ? bodyLineH * 0.2
        : block.prefix && (prev.prefix || prev.indent > 0) ? bodyLineH * 0.15
        : bodyLineH * 0.5;
    } else if (block.heading) {
      y += bodyLineH * 0.4; // titre en tête : ne pas coller au libellé qui précède
    }
    // Un titre ne reste pas seul en bas de page : il faut la place d'une ligne de texte après lui
    if (block.heading && y + bodyLineH > pageBottom) { doc.addPage(); y = pageTop; }

    if (block.image) {
      const bottom = drawPdfImage(doc, opts.images!.get(block.image.src)!, {
        x: x + block.indent * INDENT_MM, top: y - bodyLineH * 0.75, width: Math.max(10, width - block.indent * INDENT_MM),
        pageTop: pageTop - bodyLineH * 0.75, pageBottom,
      });
      y = bottom + bodyLineH * 0.75;
      return;
    }

    if (block.table) {
      y = renderTable(doc, block.table, {
        x: x + block.indent * INDENT_MM, width: Math.max(10, width - block.indent * INDENT_MM),
        top: y, fontSize, color, pageTop, pageBottom, bodyLineH,
      });
      return;
    }

    if (block.rule) {
      ensureLine();
      doc.setDrawColor(200);
      doc.setLineWidth(0.2);
      doc.line(x, y - lineH * 0.3, x + width, y - lineH * 0.3);
      y += lineH * 0.6;
      return;
    }

    const textX = x + block.indent * INDENT_MM;
    const avail = Math.max(10, width - block.indent * INDENT_MM);

    // Segments → mots, espaces et retours forcés, mesurés dans leur style
    const tokens: Token[] = [];
    for (const run of block.runs) {
      const { text, ...style } = run;
      applyFont(doc, style, size);
      for (const part of text.split(/(\n|[ \t]+)/)) {
        if (!part) continue;
        if (part === '\n') { tokens.push({ text: '', style, space: false, br: true, width: 0 }); continue; }
        const space = /^[ \t]+$/.test(part);
        const t = space ? ' ' : part;
        if (!space && doc.getTextWidth(t) > avail) {
          // Mot plus long que la ligne : coupé en morceaux
          let piece = '';
          for (const ch of t) {
            if (piece && doc.getTextWidth(piece + ch) > avail) {
              tokens.push({ text: piece, style, space: false, br: false, width: doc.getTextWidth(piece) });
              tokens.push({ text: '', style, space: false, br: true, width: 0 });
              piece = '';
            }
            piece += ch;
          }
          if (piece) tokens.push({ text: piece, style, space: false, br: false, width: doc.getTextWidth(piece) });
          continue;
        }
        tokens.push({ text: t, style, space, br: false, width: doc.getTextWidth(t) });
      }
    }

    // Lignes
    const lines: Token[][] = [];
    let line: Token[] = [];
    let lineW = 0;
    const push = () => {
      while (line.length && line[line.length - 1].space) line.pop();
      lines.push(line);
      line = [];
      lineW = 0;
    };
    for (const tok of tokens) {
      if (tok.br) { push(); continue; }
      if (tok.space && line.length === 0) continue;
      if (!tok.space && line.length && lineW + tok.width > avail) push();
      line.push(tok);
      lineW += tok.width;
    }
    if (line.length) push();

    lines.forEach((ln, li) => {
      ensureLine();
      if (li === 0 && block.prefix) {
        applyFont(doc, {}, size);
        doc.setTextColor(color);
        doc.text(block.prefix, textX - INDENT_MM + 0.5, y);
      }
      if (block.quote) {
        doc.setDrawColor(190);
        doc.setLineWidth(0.6);
        const barX = x + (block.indent - 1) * INDENT_MM + 1;
        doc.line(barX, y - lineH * 0.75, barX, y + lineH * 0.25);
        doc.setLineWidth(0.2);
      }
      let cx = textX;
      for (const tok of ln) {
        applyFont(doc, tok.style, size);
        if (tok.style.highlight) {
          doc.setFillColor(...HIGHLIGHT_COLOR);
          doc.rect(cx, y - size * PT_TO_MM * 0.85, tok.width, size * PT_TO_MM * 1.15, 'F');
        }
        if (!tok.space) {
          if (tok.style.href) doc.setTextColor(...LINK_COLOR);
          else if (block.heading) doc.setTextColor(...HEADING_COLOR);
          else doc.setTextColor(block.quote ? Math.max(color, 90) : color);
          doc.text(tok.text, cx, y);
          if (tok.style.href) doc.link(cx, y - size * PT_TO_MM, tok.width, size * PT_TO_MM * 1.2, { url: tok.style.href });
        }
        if (tok.style.underline || tok.style.href || tok.style.strike) {
          if (tok.style.href) doc.setDrawColor(...LINK_COLOR); else doc.setDrawColor(color);
          doc.setLineWidth(0.15);
          if (tok.style.underline || tok.style.href) doc.line(cx, y + 0.6, cx + tok.width, y + 0.6);
          if (tok.style.strike) { const sy = y - size * PT_TO_MM * 0.28; doc.line(cx, sy, cx + tok.width, sy); }
          doc.setLineWidth(0.2);
        }
        cx += tok.width;
      }
      y += lineH;
    });
  });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(0);
  return y;
}
