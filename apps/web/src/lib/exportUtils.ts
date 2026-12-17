/*
 * Fonctions d'export centralisées des vues : CSV, Excel, PDF (données et visuel), PNG, SVG
 * (PERT via canvas + inlining des styles). Utilisées par ExportDropdownButton dans chaque vue.
 * Champs exportés (CSV, Excel, PDF données) : choisis par l'utilisateur (ExportFieldsModal, mémorisés par espace via
 * useExportFields), colonnes dans l'ordre reçu ; liste des champs = registre shared EXPORT_FIELD_REGISTRY, valeurs =
 * EXPORT_FIELD_VALUES ci-dessous. Sans `fields`, tout le registre dans son ordre.
 * Données brutes (JSON, XML réimportables, 2026-11-27) : exportRawData — fichier produit par l'API (lib/rawExportApi.ts),
 * remplace l'ancien export JSON à plat (pas plus utile qu'un CSV).
 * PDF de la Vue Texte (exportTextDocumentPDF) : descriptions et contributions avec leur mise en forme (renderRichText,
 * lib/pdfRichText.ts, 2026-12-03) ; le PDF données reste en texte brut (cellules de tableau).
 * 2026-12-04 : exportTextDocumentPDF asynchrone (images des descriptions chargées d'abord, statut après le titre dans sa
 * couleur) ; PDF données : type / statut / priorité dans leur couleur (référentiels par défaut) ; en-têtes de tableaux
 * PDF_TABLE_HEAD_STYLES (violet, source unique dans pdfRichText).
 * 2026-12-16 : PDF Vue Texte — titres d'éléments agrandis (ITEM_TITLE_PT / SUB_ITEM_TITLE_PT), intertitres des
 * descriptions plafonnés en dessous (TEXT_DOC_MAX_HEADING_PT) — les intertitres bleus masquaient les titres
 * d'éléments ; chaque titre sur un bandeau gris clair (plus foncé au premier niveau) qui part du retrait de son niveau
 * (TEXT_DOC_INDENT_MM par niveau) : la hiérarchie se lit aux débuts des bandeaux. Description et contributions dans un
 * encadré gris fin décalé sous le titre (ouvert aux sauts de page) ; intertitre de tête qui redit le titre de l'élément
 * omis (stripRepeatedTitleHeading) — les intertitres numérotés des descriptions se confondaient avec les titres.
 */
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { toPng } from 'html-to-image';
import type { Item, ItemRelation, ExportFieldId, RawExportFileFormat, StatusConfig } from '@spok/shared';
import { VIEW_REGISTRY, EXPORT_FIELD_IDS, getExportFieldLabel, formatExternalRefs, RAW_EXPORT_FILE_FORMATS } from '@spok/shared';
import { fetchRawExport } from './rawExportApi';
import { renderRichText, pdfSafeText, PDF_TABLE_HEAD_STYLES, hexToRgb, collectImageSources, loadPdfImages, type PdfImage } from './pdfRichText';
import { getTypeHex, getStatusHex, getPriorityHex } from '../constants/ui';
import type { ViewMode } from '../stores/viewMode';

export function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, '_').slice(0, 100);
}

export function getViewLabel(viewMode?: ViewMode): string {
  if (!viewMode) return '';
  return VIEW_REGISTRY.find(v => v.id === viewMode)?.label ?? viewMode;
}

export function buildExportFilename(spaceName: string, viewMode?: ViewMode): string {
  const label = getViewLabel(viewMode);
  return sanitizeFilename(label ? `${spaceName} - ${label}` : spaceName);
}

function stripHtmlSafe(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  return doc.body.textContent || '';
}

function formatDate(d?: string | null): string {
  if (!d) return '';
  return new Date(d).toLocaleDateString('fr-FR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function downloadFile(content: string | ArrayBuffer, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Valeur exportée de chaque champ du registre EXPORT_FIELD_REGISTRY (Record strict : un champ ajouté au registre sans
 *  valeur ici casse la compilation). `titles` = titre de chaque item de l'export, pour la colonne Parent. */
export const EXPORT_FIELD_VALUES: Record<ExportFieldId, (item: Item, titles: Map<string, string>) => string | number> = {
  title: item => item.title,
  type: item => item.type,
  status: item => item.status || '',
  priority: item => item.priority ?? '',
  parent: (item, titles) => item.parentId ? (titles.get(item.parentId) || item.parentId) : '',
  assignee: item => (item as any).assignedTo?.name || item.assignedToName || '',
  tags: item => item.tags?.map(t => t.name).join(', ') || '',
  externalRefs: item => formatExternalRefs(item.externalRefs ?? []),
  createdBy: item => item.createdBy?.name || '',
  contents: item => (item.contents ?? []).map(c => c.name || c.url || c.value || '').filter(Boolean).join(', '),
  id: item => item.id,
  dueDate: item => formatDate(item.dueDate),
  startDate: item => formatDate(item.startDate),
  endDate: item => formatDate(item.endDate),
  createdAt: item => formatDate(item.createdAt),
  updatedAt: item => formatDate(item.updatedAt),
  description: item => stripHtmlSafe(item.description || ''),
};

/** Lignes de l'export : une par item, colonnes = `fields` dans l'ordre donné (défaut : tout le registre), clés = libellés. */
export function buildItemRows(items: Item[], fields: readonly ExportFieldId[] = EXPORT_FIELD_IDS): Record<string, string | number>[] {
  const titleMap = new Map(items.map(i => [i.id, i.title]));
  return items.map(item => {
    const row: Record<string, string | number> = {};
    for (const id of fields) row[getExportFieldLabel(id)] = EXPORT_FIELD_VALUES[id](item, titleMap);
    return row;
  });
}

export function buildRelationRows(items: Item[]) {
  const titleMap = new Map(items.map(i => [i.id, i.title]));
  const relations: { De: string; Vers: string; Type: string; Commentaire: string }[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const rels = (item as any).relationsFrom as ItemRelation[] | undefined;
    if (!rels) continue;
    for (const rel of rels) {
      if (seen.has(rel.id)) continue;
      seen.add(rel.id);
      relations.push({ 'De': titleMap.get(rel.fromItemId) || rel.fromItemId, 'Vers': titleMap.get(rel.toItemId) || rel.toItemId, 'Type': rel.type, 'Commentaire': rel.label || '' });
    }
  }
  return relations;
}

export function exportCSV(items: Item[], filename: string, fields: readonly ExportFieldId[] = EXPORT_FIELD_IDS) {
  const rows = buildItemRows(items, fields);
  if (rows.length === 0) return;
  const headers = fields.map(getExportFieldLabel);
  const csv = [headers.join(';'), ...rows.map(row => headers.map(h => `"${String(row[h]).replace(/"/g, '""')}"`).join(';'))].join('\n');
  downloadFile('﻿' + csv, `${filename}.csv`, 'text/csv;charset=utf-8');
}

/** Export « Données brutes » (JSON ou XML réimportable) : fichier produit par l'API (espace + sous-espaces lisibles). */
export async function exportRawData(spaceId: string, spaceName: string, format: RawExportFileFormat) {
  const def = RAW_EXPORT_FILE_FORMATS.find(f => f.id === format)!;
  const content = await fetchRawExport(spaceId, format);
  const date = new Date().toISOString().slice(0, 10);
  downloadFile(content, `${sanitizeFilename(`${spaceName} - données brutes ${date}`)}.${def.extension}`, `${def.mimeType};charset=utf-8`);
}

export function exportExcel(items: Item[], filename: string, fields: readonly ExportFieldId[] = EXPORT_FIELD_IDS) {
  const wb = XLSX.utils.book_new();
  const wsItems = XLSX.utils.json_to_sheet(buildItemRows(items, fields), { header: fields.map(getExportFieldLabel) });
  XLSX.utils.book_append_sheet(wb, wsItems, 'Items');
  const relationRows = buildRelationRows(items);
  if (relationRows.length > 0) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(relationRows), 'Relations');
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  downloadFile(buf, `${filename}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

/** Longueur maximale d'une cellule Description dans le PDF données (tableau lisible ; CSV et Excel la gardent entière). */
const PDF_DESCRIPTION_MAX = 200;

export function exportDataPDF(items: Item[], filename: string, spaceName: string, fields: readonly ExportFieldId[] = EXPORT_FIELD_IDS) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFontSize(16);
  doc.text(spaceName, 14, 15);
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(`Exporté le ${new Date().toLocaleDateString('fr-FR')} — ${items.length} élément${items.length > 1 ? 's' : ''}`, 14, 21);
  doc.setTextColor(0);
  const rows = buildItemRows(items, fields);
  const columns = fields.map(getExportFieldLabel);
  const titleCol = fields.indexOf('title');
  const descCol = fields.indexOf('description');
  const typeCol = fields.indexOf('type');
  const statusCol = fields.indexOf('status');
  const priorityCol = fields.indexOf('priority');
  const clip = (text: string, max: number) => text.length > max ? text.slice(0, max - 3) + '...' : text;
  autoTable(doc, {
    startY: 26, head: [columns],
    body: rows.map(row => columns.map(col => String(row[col] ?? ''))),
    styles: { fontSize: 7, cellPadding: 1.5 },
    headStyles: PDF_TABLE_HEAD_STYLES,
    alternateRowStyles: { fillColor: [245, 247, 250] },
    columnStyles: titleCol >= 0 ? { [titleCol]: { cellWidth: 60 } } : {},
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      if (data.column.index === titleCol) data.cell.text = [clip(data.cell.text.join(''), 80)];
      if (data.column.index === descCol) data.cell.text = [clip(data.cell.text.join(' '), PDF_DESCRIPTION_MAX)];
      // Type, statut et priorité dans leur couleur (référentiels par défaut)
      const item = items[data.row.index];
      const hex = data.column.index === typeCol ? getTypeHex(item.type)
        : data.column.index === statusCol && item.status ? getStatusHex(item.status)
        : data.column.index === priorityCol && item.priority ? getPriorityHex(item.priority)
        : null;
      if (hex) { data.cell.styles.textColor = hexToRgb(hex); data.cell.styles.fontStyle = 'bold'; }
    },
  });
  const relationRows = buildRelationRows(items);
  if (relationRows.length > 0) {
    doc.addPage();
    doc.setFontSize(14);
    doc.text('Relations', 14, 15);
    autoTable(doc, {
      startY: 22, head: [['De', 'Vers', 'Type', 'Commentaire']],
      body: relationRows.map(r => [r['De'], r['Vers'], r['Type'], r['Commentaire']]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: PDF_TABLE_HEAD_STYLES,
      alternateRowStyles: { fillColor: [245, 247, 250] },
    });
  }
  doc.save(`${filename}.pdf`);
}

/** Hiérarchie typographique du PDF Vue Texte : titre d'élément > titre de sous-élément > intertitre de description.
 *  Les intertitres (bleus) restent toujours plus petits que les titres d'éléments (noirs), sinon ils les masquent. */
export const ITEM_TITLE_PT = 14;
export const SUB_ITEM_TITLE_PT = 12;
export const TEXT_DOC_MAX_HEADING_PT = 10;
/** Retrait par niveau d'arborescence (mm) : titre, bandeau, description et contributions de l'élément. */
export const TEXT_DOC_INDENT_MM = 8;
/** Encadré de la description et des contributions : décalage sous le titre et marge intérieure (mm). */
const TEXT_DOC_FRAME_OFFSET_MM = 3;
const TEXT_DOC_FRAME_PAD_MM = 3;

/** Texte d'un titre ramené à l'essentiel pour comparaison : sans « Chapitre / Partie », numéro ni ponctuation de tête,
 *  casse, apostrophes et espaces uniformisées. */
function normalizeTitleForCompare(s: string): string {
  return s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()
    // « Chapitre 1 : », « Partie IV - » … puis numéro seul suivi d'un séparateur (« 1 : », « 2.3. », « IV) »)
    .replace(/^(chapitre|chap\.?|partie|section)\s+(\d+(\.\d+)*|[ivxlc]+)\b\s*[:.\-–—)]?\s*/, '')
    .replace(/^(\d+(\.\d+)*|[ivxlc]+)\s*[:.\-–—)]\s*/, '').trim();
}

/** Description sans son intertitre de tête quand il redit le titre de l'élément (ex. titre « 1 : Personnages »,
 *  description qui commence par « <h1>Chapitre 1 : Personnages</h1> ») — l'élément n'est pas modifié, seul le PDF
 *  l'omet. Sans intertitre de tête équivalent : description inchangée. */
export function stripRepeatedTitleHeading(html: string | null | undefined, title: string): string {
  if (!html?.trim()) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const first = doc.body.firstElementChild;
  if (!first || !/^H[1-6]$/.test(first.tagName)) return html;
  // Du texte avant l'intertitre : ce n'est pas un intertitre de tête
  if ((first.previousSibling?.textContent ?? '').trim()) return html;
  const t = normalizeTitleForCompare(title);
  if (!t || normalizeTitleForCompare(first.textContent || '') !== t) return html;
  first.remove();
  return doc.body.innerHTML;
}

interface TextDocContribution {
  content: string;
  createdAt: string;
  author: { name: string };
}

interface TextDocItem {
  id: string;
  title: string;
  status?: string | null;
  description?: string | null;
  _depth?: number;
  contributions?: TextDocContribution[];
}

interface TextDocPortalGroup {
  spaceId: string;
  spaceName: string;
  items: TextDocItem[];
}

/**
 * Export PDF de la Vue Texte : reproduit le document affiché à l'écran (arbre, titres,
 * descriptions, contributions) plutôt que le tableau générique d'`exportDataPDF` — on reçoit
 * donc les items déjà triés/filtrés par TextView (recherche en cours, groupes portails inclus),
 * pas la liste brute de l'espace.
 */
export async function exportTextDocumentPDF(
  mainItems: TextDocItem[],
  portalGroups: TextDocPortalGroup[],
  filename: string,
  spaceName: string,
  statusLabels: Record<string, string>,
  /** Statuts de la communauté (couleur du statut après le titre) ; défaut : référentiel par défaut */
  statuses?: StatusConfig[],
  loadImage?: (url: string) => Promise<PdfImage | null>,
) {
  // Images des descriptions et contributions chargées d'abord (illisible → mention « [Image : …] »)
  const allItems = [...mainItems, ...portalGroups.flatMap(g => g.items)];
  const images = await loadPdfImages(
    collectImageSources(allItems.flatMap(i => [i.description, ...(i.contributions || []).map(c => c.content)])),
    loadImage,
  );
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageHeight = 297;
  const marginX = 14;
  const marginBottom = 15;
  const maxWidth = 210 - marginX * 2;
  let y = 15;

  doc.setFontSize(16);
  doc.text(spaceName, marginX, y);
  y += 6;
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(`Exporté le ${new Date().toLocaleDateString('fr-FR')}`, marginX, y);
  doc.setTextColor(0);
  y += 8;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - marginBottom) {
      doc.addPage();
      y = 15;
    }
  };

  const writeItem = (item: TextDocItem) => {
    const depth = item._depth || 0;
    const indent = marginX + depth * TEXT_DOC_INDENT_MM;
    const width = maxWidth - depth * TEXT_DOC_INDENT_MM;
    const titleLineH = depth === 0 ? 7 : 6.5;
    const pad = 1.5;

    // Titre mis en avant : bandeau gris clair (plus foncé au premier niveau) qui commence au retrait du niveau,
    // jusqu'à la marge droite — l'arborescence se lit aux débuts des bandeaux
    y += depth === 0 ? 2 : 1;
    const band = () => {
      doc.setFillColor(...(depth === 0 ? [226, 232, 240] : [241, 245, 249]) as [number, number, number]);
      doc.rect(indent - pad, y - titleLineH * 0.72, width + pad, titleLineH, 'F');
    };
    doc.setFontSize(depth === 0 ? ITEM_TITLE_PT : SUB_ITEM_TITLE_PT);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0);
    const statusLabel = item.status ? pdfSafeText(statusLabels[item.status] || '') : '';
    const titleLines: string[] = doc.splitTextToSize(pdfSafeText(item.title), width - pad);
    titleLines.forEach((line, i) => {
      ensureSpace(titleLineH);
      band();
      doc.text(line, indent, y);
      // Statut entre crochets, dans sa couleur, après la dernière ligne du titre (ou dessous s'il ne tient pas)
      if (i === titleLines.length - 1 && statusLabel) {
        const tag = `[${statusLabel}]`;
        let sx = indent + doc.getTextWidth(line) + 2.5;
        if (sx + doc.getTextWidth(tag) > indent + width - pad) { y += titleLineH; ensureSpace(titleLineH); band(); sx = indent; }
        doc.setTextColor(...hexToRgb(getStatusHex(item.status, statuses)));
        doc.text(tag, sx, y);
        doc.setTextColor(0);
      }
      y += titleLineH;
    });
    y += 1;
    doc.setFont('helvetica', 'normal');

    // Description et contributions dans un encadré gris fin, décalé sous le titre : leurs intertitres (même numérotés)
    // se lisent comme du contenu de l'élément, jamais comme un autre élément. Mise en forme conservée, saut de page
    // ligne par ligne (pdfRichText) ; l'encadré reste ouvert aux sauts de page.
    const richPage = { pageTop: 15, pageBottom: pageHeight - marginBottom };
    const description = stripRepeatedTitleHeading(item.description, item.title);
    const contributions = item.contributions || [];
    if (description.trim() || contributions.length) {
      const frameLeft = indent + TEXT_DOC_FRAME_OFFSET_MM;
      const frameRight = indent + width;
      const innerX = frameLeft + TEXT_DOC_FRAME_PAD_MM;
      const innerW = frameRight - TEXT_DOC_FRAME_PAD_MM - innerX;
      ensureSpace(12);
      const startPage = doc.getCurrentPageInfo().pageNumber;
      const frameTop = y - 4.5;
      y += 1;
      if (description.trim()) {
        y = renderRichText(doc, description, { x: innerX, y, width: innerW, fontSize: 9, color: 60, images, maxHeadingSize: TEXT_DOC_MAX_HEADING_PT, ...richPage });
      }
      contributions.forEach((c, ci) => {
        if (ci > 0 || description.trim()) y += 1.5;
        ensureSpace(5);
        doc.setFontSize(8);
        doc.setTextColor(100);
        doc.text(pdfSafeText(`${c.author.name} — ${formatDate(c.createdAt)}`), innerX, y);
        doc.setTextColor(0);
        y += 4.5;
        y = renderRichText(doc, c.content, { x: innerX + 3, y, width: innerW - 3, fontSize: 8.5, color: 40, images, maxHeadingSize: TEXT_DOC_MAX_HEADING_PT, ...richPage });
      });
      const frameBottom = y - 2;
      const endPage = doc.getCurrentPageInfo().pageNumber;
      for (let p = startPage; p <= endPage; p++) {
        doc.setPage(p);
        // Couleur et épaisseur s'écrivent dans la page courante : les reposer sur chaque page
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.3);
        const top = p === startPage ? frameTop : richPage.pageTop - 6;
        const bottom = p === endPage ? frameBottom : richPage.pageBottom + 3;
        doc.line(frameLeft, top, frameLeft, bottom);
        doc.line(frameRight, top, frameRight, bottom);
        if (p === startPage) doc.line(frameLeft, top, frameRight, top);
        if (p === endPage) doc.line(frameLeft, bottom, frameRight, bottom);
      }
      doc.setPage(endPage);
      y += 1;
    }
    y += 3;
  };

  for (const item of mainItems) writeItem(item);

  for (const group of portalGroups) {
    ensureSpace(11);
    y += 4;
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(80);
    doc.text(group.spaceName, marginX, y);
    doc.setTextColor(0);
    doc.setFont('helvetica', 'normal');
    y += 7;
    for (const item of group.items) writeItem(item);
  }

  doc.save(`${filename}.pdf`);
}

function prepareSvgForExport(original: SVGSVGElement): SVGSVGElement {
  const clone = original.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  // Strip zoom transform so the full diagram renders at natural size
  clone.style.transform = '';
  clone.style.transformOrigin = '';

  // Walk original + clone in parallel: inline computed styles, replace foreignObject with <text>
  function walk(origEl: Element, cloneEl: Element) {
    if (origEl.tagName === 'foreignObject') {
      // Replace foreignObject with SVG <text> showing the item title
      const title = origEl.querySelector('span')?.textContent?.trim() || '';
      const x = parseFloat(origEl.getAttribute('x') || '4');
      const y = parseFloat(origEl.getAttribute('y') || '2');
      const h = parseFloat(origEl.getAttribute('height') || '28');
      const w = parseFloat(origEl.getAttribute('width') || '160');
      const ns = 'http://www.w3.org/2000/svg';
      const text = document.createElementNS(ns, 'text');
      text.setAttribute('x', String(x + 2));
      text.setAttribute('y', String(y + h / 2));
      text.setAttribute('dominant-baseline', 'middle');
      text.setAttribute('font-size', '11');
      text.setAttribute('font-family', 'Arial, Helvetica, sans-serif');
      text.setAttribute('fill', '#1e293b');
      // Estimate max chars based on node width (~6px per char at font-size 11)
      const maxChars = Math.floor((w - 12) / 6);
      text.textContent = title.length > maxChars ? title.slice(0, maxChars - 1) + '…' : title;
      cloneEl.parentNode?.replaceChild(text, cloneEl);
      return; // no recursion into foreignObject
    }

    // Inline fill and stroke from computed styles (resolves CSS vars + Tailwind classes)
    const computed = window.getComputedStyle(origEl);
    const fill = computed.getPropertyValue('fill');
    const stroke = computed.getPropertyValue('stroke');
    const strokeWidth = computed.getPropertyValue('stroke-width');
    const opacity = computed.getPropertyValue('opacity');
    if (fill) (cloneEl as SVGElement).setAttribute('fill', fill);
    if (stroke) (cloneEl as SVGElement).setAttribute('stroke', stroke);
    if (strokeWidth) (cloneEl as SVGElement).setAttribute('stroke-width', strokeWidth);
    if (opacity && opacity !== '1') (cloneEl as SVGElement).setAttribute('opacity', opacity);

    const origChildren = Array.from(origEl.children);
    const cloneChildren = Array.from(cloneEl.children);
    origChildren.forEach((child, i) => { if (cloneChildren[i]) walk(child, cloneChildren[i]); });
  }

  walk(original, clone);
  return clone;
}

function svgToDataUri(svg: SVGSVGElement): string {
  const prepared = prepareSvgForExport(svg);
  const svgStr = new XMLSerializer().serializeToString(prepared);
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
}

async function svgToCanvas(svg: SVGSVGElement, scale = 2): Promise<HTMLCanvasElement> {
  const width = svg.width.baseVal.value;
  const height = svg.height.baseVal.value;
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = reject;
    img.src = svgToDataUri(svg);
  });
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas;
}

export async function exportSvgAsPng(svg: SVGSVGElement, filename: string): Promise<void> {
  const canvas = await svgToCanvas(svg, 2);
  canvas.toBlob(blob => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${filename}.png`;
    a.click();
  }, 'image/png');
}

export async function exportSvgAsPdf(svg: SVGSVGElement, filename: string): Promise<void> {
  const width = svg.width.baseVal.value;
  const height = svg.height.baseVal.value;
  const canvas = await svgToCanvas(svg, 2);
  const dataUrl = canvas.toDataURL('image/png');
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: width > height ? 'landscape' : 'portrait', unit: 'px', format: [width, height] });
  doc.addImage(dataUrl, 'PNG', 0, 0, width, height);
  doc.save(`${filename}.pdf`);
}

const toPngOptions = (container: HTMLElement) => ({
  backgroundColor: '#ffffff' as const,
  skipFonts: true,
  filter: (node: Node) => {
    if (node instanceof HTMLImageElement && node.src && !node.src.startsWith(window.location.origin) && !node.src.startsWith('data:')) return false;
    return true;
  },
  width: container.scrollWidth,
  height: container.scrollHeight,
});

export async function exportContainerPNG(container: HTMLElement, filename: string) {
  const dataUrl = await toPng(container, toPngOptions(container));
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `${filename}.png`;
  a.click();
}

export async function exportContainerPDF(container: HTMLElement, filename: string) {
  const dataUrl = await toPng(container, { ...toPngOptions(container), pixelRatio: 2 });
  const img = new Image();
  img.src = dataUrl;
  await new Promise<void>(r => { img.onload = () => r(); });
  const w = container.scrollWidth;
  const h = container.scrollHeight;
  const doc = new jsPDF({ orientation: w > h ? 'landscape' : 'portrait', unit: 'px', format: [w, h] });
  doc.addImage(dataUrl, 'PNG', 0, 0, w, h);
  doc.save(`${filename}.pdf`);
}
