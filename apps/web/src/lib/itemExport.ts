/* Export d'un item seul (contenu + contributions) en texte/HTML — menu contextuel des items.
 * Impression : titre et libellés échappés, description / contributions passées par sanitizeHtml, contenus seulement si
 * leur URL est sûre (règle user-html-sanitized) — la fenêtre d'impression est de la même origine que SPOK.
 * Contenus (contenus multiples, lot 3a, 2026-11-08) : section « Contenus » après la description, regroupée dans l'ordre
 * Images, Fichiers, Liens, coordonnées (valeur en clair, lien tel: / mailto: / carte — 2026-11-25), Schémas (exportContents ; libellés du registre @spok/shared) — impression : images et aperçus de schéma affichés, fichiers et
 * liens en liste (nom + adresse) ; PDF : une ligne par contenu (sorte, nom, adresse). Schéma sans aperçu : nom seul.
 * Priorités : priorityLabel du registre @spok/shared (2026-12-02), jamais de table locale.
 * PDF : description et contributions écrites avec leur mise en forme (titres, gras, listes, liens…) par renderRichText
 * (lib/pdfRichText.ts), avec saut de page ligne par ligne — jamais aplaties en texte brut (signalement 2026-12-03).
 * PDF (2026-12-04) : exportItemPDF est asynchrone — images de la description, des contributions et des contenus Image /
 * Schéma chargées d'abord (vignettes sous leur nom dans « Contenus » ; illisible → mention ou ligne seule) ; type, statut,
 * priorité en libellé et dans leur couleur (en-tête et tableau des enfants ; statuses / typeLabels de la communauté si
 * l'appelant les passe) ; en-têtes de tableaux PDF_TABLE_HEAD_STYLES (violet). */
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Item, ItemWithRelations, ContributionWithAuthor, ItemContentKind, StatusConfig, TypeLabelConfig } from '@spok/shared';
import { ITEM_CONTENT_KINDS, sortItemContents, itemContentKindDef, CONTACT_CONTENT_KINDS, contactHref, priorityLabel, DEFAULT_REFERENTIELS, buildStatusLabelMap } from '@spok/shared';
import { fileNameFromUrl } from './itemClipboard';
import { sanitizeHtml, isSafeUrl } from './sanitizeHtml';
import { assigneeLabel } from './assignee';
import { renderRichText, pdfSafeText, PDF_TABLE_HEAD_STYLES, hexToRgb, collectImageSources, loadPdfImages, drawPdfImage, type PdfImage } from './pdfRichText';
import { getTypeLabel, getTypeHex, getStatusHex, getPriorityHex } from '../constants/ui';

function formatDate(d?: string | null): string {
  if (!d) return '';
  return new Date(d).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, '_').slice(0, 100);
}

// Libellés : registre @spok/shared (ITEM_CONTENT_KIND_DEFS, 2026-11-25)
const kindLabel = (k: ItemContentKind) => itemContentKindDef(k)?.label ?? k;
const kindSingular = (k: ItemContentKind) => itemContentKindDef(k)?.singular ?? k;
const isContactKind = (k: string) => (CONTACT_CONTENT_KINDS as readonly string[]).includes(k);

export interface ExportContent {
  kind: ItemContentKind;
  name: string;
  /** adresse sûre, ou null (schéma sans aperçu) ; coordonnée : tel:, mailto: ou carte */
  url: string | null;
  /** Coordonnée (PHONE / EMAIL / ADDRESS) : la valeur, sur une ligne */
  value?: string;
}

/** Contenus de l'élément à exporter, regroupés par sorte dans l'ordre fixe (contenus à adresse non sûre retirés) */
export function exportContents(item: Pick<Item, 'contents'>): { kind: ItemContentKind; label: string; contents: ExportContent[] }[] {
  const all = sortItemContents(item.contents ?? []).map((c): ExportContent => {
    if (isContactKind(c.kind)) {
      const value = (c.value ?? '').trim().replace(/\s*\n\s*/g, ', ');
      return { kind: c.kind, url: contactHref(c.kind, c.value), name: c.name?.trim() || '', value };
    }
    const url = c.url && isSafeUrl(c.url) ? c.url : null;
    return { kind: c.kind, url, name: c.name?.trim() || (url ? fileNameFromUrl(url) : kindSingular(c.kind)) };
  }).filter((c) => c.url || c.kind === 'DIAGRAM');
  return ITEM_CONTENT_KINDS
    .map((kind) => ({ kind, label: kindLabel(kind), contents: all.filter((c) => c.kind === kind) }))
    .filter((g) => g.contents.length > 0);
}

interface ItemExportData {
  item: ItemWithRelations;
  children?: Item[];
  spaceName?: string;
  /** Statuts et libellés de types de la communauté (libellés et couleurs du PDF) ; défaut : référentiels par défaut */
  statuses?: StatusConfig[];
  typeLabels?: Record<string, TypeLabelConfig>;
  /** Chargement d'une image (tests) ; défaut : loadPdfImage */
  loadImage?: (url: string) => Promise<PdfImage | null>;
}

function buildPrintHtml(data: ItemExportData): string {
  const { item, children = [], spaceName } = data;
  const contributions = item.contributions || [];
  const relationsFrom = item.relationsFrom || [];
  const relationsTo = item.relationsTo || [];
  const tags = item.tags || [];


  let html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(item.title)}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1a1a1a; padding: 40px; max-width: 800px; margin: 0 auto; line-height: 1.5; }
    h1 { font-size: 22px; margin-bottom: 8px; }
    .meta { color: #666; font-size: 13px; margin-bottom: 24px; border-bottom: 1px solid #e5e5e5; padding-bottom: 16px; }
    .meta span { margin-right: 16px; }
    .section { margin-bottom: 24px; }
    .section-title { font-size: 14px; font-weight: 600; color: #333; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 2px solid #3b82f6; padding-bottom: 4px; }
    .description { font-size: 14px; line-height: 1.7; }
    .description img { max-width: 100%; height: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border: 1px solid #e5e5e5; padding: 6px 10px; text-align: left; }
    th { background: #f5f7fa; font-weight: 600; }
    .tag { display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 12px; margin-right: 4px; border: 1px solid #e5e5e5; }
    .contribution { border-left: 3px solid #3b82f6; padding: 8px 12px; margin-bottom: 8px; background: #f9fafb; }
    .contribution .author { font-weight: 600; font-size: 13px; }
    .contribution .date { color: #999; font-size: 12px; }
    .contribution .content { font-size: 14px; margin-top: 4px; }
    .field { display: flex; gap: 8px; margin-bottom: 4px; font-size: 13px; }
    .field-label { font-weight: 600; min-width: 120px; color: #555; }
    .image-preview { max-width: 400px; max-height: 300px; border: 1px solid #e5e5e5; border-radius: 4px; margin-top: 8px; }
    @media print { body { padding: 20px; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(item.title)}</h1>
  <div class="meta">
    <span><strong>Type :</strong> ${item.type}</span>
    ${item.status ? `<span><strong>Statut :</strong> ${escapeHtml(item.status)}</span>` : ''}
    ${item.priority ? `<span><strong>Priorité :</strong> ${priorityLabel(item.priority)}</span>` : ''}
    ${spaceName ? `<span><strong>Espace :</strong> ${escapeHtml(spaceName)}</span>` : ''}
    <br/>
    <span><strong>Créé le :</strong> ${formatDate(item.createdAt)}</span>
    <span><strong>Modifié le :</strong> ${formatDate(item.updatedAt)}</span>
    ${assigneeLabel(item) ? `<br/><span><strong>Assigné à :</strong> ${escapeHtml(assigneeLabel(item)!)}</span>` : ''}
    ${item.startDate ? `<span><strong>Début :</strong> ${formatDate(item.startDate)}</span>` : ''}
    ${item.endDate ? `<span><strong>Fin :</strong> ${formatDate(item.endDate)}</span>` : ''}
    ${item.dueDate ? `<span><strong>Échéance :</strong> ${formatDate(item.dueDate)}</span>` : ''}
  </div>`;

  // Tags
  if (tags.length > 0) {
    html += `<div class="section">
      <div class="section-title">Tags</div>
      <div>${tags.map(t => `<span class="tag" style="${t.color ? escapeHtml(`border-color:${t.color};color:${t.color}`) : ''}">${escapeHtml(t.name)}</span>`).join('')}</div>
    </div>`;
  }

  // Description
  if (item.description?.trim()) {
    html += `<div class="section">
      <div class="section-title">Description</div>
      <div class="description">${sanitizeHtml(item.description)}</div>
    </div>`;
  }

  // Contenus (Images, Fichiers, Liens, Schémas)
  const contentGroups = exportContents(item);
  if (contentGroups.length > 0) {
    html += `<div class="section">
      <div class="section-title">Contenus</div>
      ${contentGroups.map((g) => `<div class="field-label" style="margin-top:8px">${g.label}</div>
      ${g.contents.map((c) => (g.kind === 'IMAGE' || g.kind === 'DIAGRAM') && c.url
        ? `<div><img src="${escapeHtml(c.url)}" class="image-preview" alt="${escapeHtml(c.name)}" /></div>`
        : c.value !== undefined
          ? `<div class="field">${c.name ? `${escapeHtml(c.name)} : ` : ''}${c.url ? `<a href="${escapeHtml(c.url)}">${escapeHtml(c.value)}</a>` : escapeHtml(c.value)}</div>`
        : `<div class="field">${c.url ? `<a href="${escapeHtml(c.url)}">${escapeHtml(c.name)}</a> — ${escapeHtml(c.url)}` : escapeHtml(c.name)}</div>`).join('')}`).join('')}
    </div>`;
  }

  // Children
  if (children.length > 0) {
    html += `<div class="section">
      <div class="section-title">Éléments enfants (${children.length})</div>
      <table>
        <tr><th>Titre</th><th>Type</th><th>Statut</th><th>Priorité</th></tr>
        ${children.map(c => `<tr>
          <td>${escapeHtml(c.title)}</td>
          <td>${c.type}</td>
          <td>${escapeHtml(c.status || '-')}</td>
          <td>${c.priority ? priorityLabel(c.priority) : '-'}</td>
        </tr>`).join('')}
      </table>
    </div>`;
  }

  // Relations
  if (relationsFrom.length > 0 || relationsTo.length > 0) {
    html += `<div class="section">
      <div class="section-title">Relations</div>
      <table>
        <tr><th>Direction</th><th>Type</th><th>Commentaire</th></tr>
        ${relationsFrom.map(r => `<tr><td>→ sortante</td><td>${r.type}</td><td>${escapeHtml(r.label || '-')}</td></tr>`).join('')}
        ${relationsTo.map(r => `<tr><td>← entrante</td><td>${r.type}</td><td>${escapeHtml(r.label || '-')}</td></tr>`).join('')}
      </table>
    </div>`;
  }

  // Contributions
  if (contributions.length > 0) {
    html += `<div class="section">
      <div class="section-title">Contributions (${contributions.length})</div>
      ${(contributions as ContributionWithAuthor[]).map(c => `<div class="contribution">
        <div><span class="author">${escapeHtml((c as any).author?.name || 'Anonyme')}</span> <span class="date">${formatDate(c.createdAt)}</span></div>
        <div class="content">${sanitizeHtml(c.content)}</div>
      </div>`).join('')}
    </div>`;
  }

  html += '</body></html>';
  return html;
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function printItem(data: ItemExportData) {
  const html = buildPrintHtml(data);
  const printWindow = window.open('', '_blank');
  if (!printWindow) return;
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.onload = () => {
    printWindow.print();
  };
}

/** Une ligne « Libellé : valeur  |  Libellé : valeur » ; valeur en gras dans sa couleur si `rgb` est donné. */
function writeMetaLine(doc: jsPDF, parts: { label: string; value: string; rgb?: [number, number, number] }[], x: number, y: number) {
  let cx = x;
  parts.forEach((p, i) => {
    const segs: { text: string; bold: boolean; rgb: number | [number, number, number] }[] = [
      ...(i > 0 ? [{ text: '  |  ', bold: false, rgb: 100 }] : []),
      { text: `${p.label} : `, bold: false, rgb: 100 },
      { text: pdfSafeText(p.value), bold: !!p.rgb, rgb: p.rgb ?? 100 },
    ];
    for (const s of segs) {
      doc.setFont('helvetica', s.bold ? 'bold' : 'normal');
      if (Array.isArray(s.rgb)) doc.setTextColor(...s.rgb); else doc.setTextColor(s.rgb);
      doc.text(s.text, cx, y);
      cx += doc.getTextWidth(s.text) + (s.text.endsWith(' ') ? 0.6 : 0);
    }
  });
  doc.setFont('helvetica', 'normal');
}

/** PDF de la fiche. Asynchrone : charge d'abord les images (description, contributions, contenus Image / Schéma). */
export async function exportItemPDF(data: ItemExportData) {
  const { item, children = [], spaceName, statuses = DEFAULT_REFERENTIELS.statuses, typeLabels = DEFAULT_REFERENTIELS.typeLabels } = data;
  const contributions = (item.contributions || []) as ContributionWithAuthor[];
  const relationsFrom = item.relationsFrom || [];
  const relationsTo = item.relationsTo || [];
  const tags = item.tags || [];
  const statusLabels = buildStatusLabelMap(statuses);
  const contentGroups = exportContents(item);
  const contentImageUrls = contentGroups.flatMap(g => (g.kind === 'IMAGE' || g.kind === 'DIAGRAM') ? g.contents.map(c => c.url).filter((u): u is string => !!u) : []);
  const images = await loadPdfImages(
    [...collectImageSources([item.description, ...contributions.map(c => c.content)]), ...contentImageUrls],
    data.loadImage,
  );

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = 15;

  // Title
  doc.setFontSize(18);
  doc.text(pdfSafeText(item.title), 14, y);
  y += 8;

  // Meta : type, statut et priorité en libellé et dans leur couleur (registres, comme à l'écran)
  doc.setFontSize(9);
  writeMetaLine(doc, [
    { label: 'Type', value: getTypeLabel(item.type, typeLabels), rgb: hexToRgb(getTypeHex(item.type, typeLabels)) },
    ...(item.status ? [{ label: 'Statut', value: statusLabels[item.status] ?? item.status, rgb: hexToRgb(getStatusHex(item.status, statuses)) }] : []),
    ...(item.priority ? [{ label: 'Priorité', value: priorityLabel(item.priority) ?? String(item.priority), rgb: hexToRgb(getPriorityHex(item.priority)) }] : []),
    ...(spaceName ? [{ label: 'Espace', value: spaceName }] : []),
  ], 14, y);
  doc.setTextColor(100);
  y += 5;

  const dateParts = [
    `Créé : ${formatDate(item.createdAt)}`,
    `Modifié : ${formatDate(item.updatedAt)}`,
    assigneeLabel(item) ? `Assigné à : ${assigneeLabel(item)}` : '',
  ].filter(Boolean);
  doc.text(dateParts.join('  |  '), 14, y);
  y += 5;

  if (item.startDate || item.endDate || item.dueDate) {
    const dates = [
      item.startDate ? `Début : ${formatDate(item.startDate)}` : '',
      item.endDate ? `Fin : ${formatDate(item.endDate)}` : '',
      item.dueDate ? `Échéance : ${formatDate(item.dueDate)}` : '',
    ].filter(Boolean);
    doc.text(dates.join('  |  '), 14, y);
    y += 5;
  }

  doc.setTextColor(0);

  // Tags
  if (tags.length > 0) {
    doc.setDrawColor(200);
    doc.line(14, y, 196, y);
    y += 6;
    doc.setFontSize(10);
    doc.setFont(undefined!, 'bold');
    doc.text('Tags', 14, y);
    y += 5;
    doc.setFont(undefined!, 'normal');
    doc.setFontSize(9);
    doc.text(tags.map(t => t.name).join(', '), 14, y);
    y += 6;
  }

  // Description
  if (item.description?.trim()) {
    doc.setDrawColor(200);
    doc.line(14, y, 196, y);
    y += 6;
    doc.setFontSize(10);
    doc.setFont(undefined!, 'bold');
    doc.text('Description', 14, y);
    y += 5;
    doc.setFont(undefined!, 'normal');
    // Mise en forme conservée, saut de page ligne par ligne (pdfRichText)
    y = renderRichText(doc, item.description, { x: 14, y, width: 182, fontSize: 9, images }) + 3;
  }

  // Contenus : une ligne par contenu ; images et aperçus de schéma lisibles affichés en vignette dessous
  if (contentGroups.length > 0) {
    if (y > 250) { doc.addPage(); y = 15; }
    doc.setDrawColor(200);
    doc.line(14, y, 196, y);
    y += 6;
    doc.setFontSize(10);
    doc.setFont(undefined!, 'bold');
    doc.text('Contenus', 14, y);
    y += 5;
    doc.setFont(undefined!, 'normal');
    doc.setFontSize(9);
    for (const g of contentGroups) {
      for (const c of g.contents) {
        const text = c.value !== undefined
          ? `${kindSingular(c.kind)} : ${c.name ? `${c.name} — ` : ''}${c.value}`
          : `${kindSingular(c.kind)} : ${c.name}${c.url ? ` — ${c.url}` : ''}`;
        const lines = doc.splitTextToSize(pdfSafeText(text), 180);
        if (y + lines.length * 4 > 280) { doc.addPage(); y = 15; }
        doc.text(lines, 14, y);
        y += lines.length * 4 + 1;
        const img = c.url ? images.get(c.url) : undefined;
        if (img && (g.kind === 'IMAGE' || g.kind === 'DIAGRAM')) {
          y = drawPdfImage(doc, img, { x: 14, top: y - 2, width: 90, maxH: 60, pageTop: 12, pageBottom: 282 }) + 5;
        }
      }
    }
    y += 3;
  }

  // Children table
  if (children.length > 0) {
    if (y > 240) { doc.addPage(); y = 15; }
    doc.setDrawColor(200);
    doc.line(14, y, 196, y);
    y += 6;
    doc.setFontSize(10);
    doc.setFont(undefined!, 'bold');
    doc.text(`Éléments enfants (${children.length})`, 14, y);
    doc.setFont(undefined!, 'normal');
    y += 2;

    autoTable(doc, {
      startY: y,
      head: [['Titre', 'Type', 'Statut', 'Priorité']],
      body: children.map(c => [
        pdfSafeText(c.title),
        getTypeLabel(c.type, typeLabels),
        c.status ? (statusLabels[c.status] ?? c.status) : '-',
        c.priority ? (priorityLabel(c.priority) ?? '-') : '-',
      ]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: PDF_TABLE_HEAD_STYLES,
      alternateRowStyles: { fillColor: [245, 247, 250] },
      columnStyles: { 0: { cellWidth: 80 } },
      margin: { left: 14, right: 14 },
      // Type, statut et priorité dans leur couleur
      didParseCell: (cell) => {
        if (cell.section !== 'body') return;
        const child = children[cell.row.index];
        const hex = cell.column.index === 1 ? getTypeHex(child.type, typeLabels)
          : cell.column.index === 2 && child.status ? getStatusHex(child.status, statuses)
          : cell.column.index === 3 && child.priority ? getPriorityHex(child.priority)
          : null;
        if (hex) { cell.cell.styles.textColor = hexToRgb(hex); cell.cell.styles.fontStyle = 'bold'; }
      },
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  // Relations
  if (relationsFrom.length > 0 || relationsTo.length > 0) {
    if (y > 250) { doc.addPage(); y = 15; }
    doc.setDrawColor(200);
    doc.line(14, y, 196, y);
    y += 6;
    doc.setFontSize(10);
    doc.setFont(undefined!, 'bold');
    doc.text('Relations', 14, y);
    doc.setFont(undefined!, 'normal');
    y += 2;

    const relRows = [
      ...relationsFrom.map(r => ['→ sortante', r.type, r.label || '-']),
      ...relationsTo.map(r => ['← entrante', r.type, r.label || '-']),
    ].map(row => row.map(pdfSafeText)); // flèches hors police → « -> » / « <- »

    autoTable(doc, {
      startY: y,
      head: [['Direction', 'Type', 'Commentaire']],
      body: relRows,
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: PDF_TABLE_HEAD_STYLES,
      alternateRowStyles: { fillColor: [245, 247, 250] },
      margin: { left: 14, right: 14 },
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  // Contributions
  if (contributions.length > 0) {
    if (y > 250) { doc.addPage(); y = 15; }
    doc.setDrawColor(200);
    doc.line(14, y, 196, y);
    y += 6;
    doc.setFontSize(10);
    doc.setFont(undefined!, 'bold');
    doc.text(`Contributions (${contributions.length})`, 14, y);
    doc.setFont(undefined!, 'normal');
    y += 5;

    for (const c of contributions) {
      if (y > 270) { doc.addPage(); y = 15; }
      doc.setFontSize(9);
      doc.setFont(undefined!, 'bold');
      doc.text(`${(c as any).author?.name || 'Anonyme'} — ${formatDate(c.createdAt)}`, 14, y);
      doc.setFont(undefined!, 'normal');
      y += 4.5;
      y = renderRichText(doc, c.content, { x: 14, y, width: 182, fontSize: 9, images }) + 3;
    }
  }

  doc.save(`${sanitizeFilename(item.title)}.pdf`);
}
