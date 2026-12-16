/* pdfRichText : HTML → blocs stylés (titres, listes, cases, liens, tableaux, texte brut) et rendu sur un faux jsPDF
 * (styles, liens cliquables, retour à la ligne, saut de page). Signalement cmx7lfrb300i36tl9njnzpimv. */
import { describe, it, expect } from 'vitest';
import { jsPDF } from 'jspdf';
import { htmlToPdfBlocks, renderRichText, pdfSafeText, hexToRgb, collectImageSources, loadPdfImages, PDF_IMAGE_MAX_H, type PdfDoc } from './pdfRichText';

const text = (b: { runs: { text: string }[] }) => b.runs.map(r => r.text).join('');

describe('htmlToPdfBlocks', () => {
  it('garde titres, gras, italique et paragraphes', () => {
    const blocks = htmlToPdfBlocks('<h2>Titre</h2><p>Un <strong>mot</strong> et <em>autre</em></p>');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ heading: true, scale: 1.5 });
    expect(blocks[0].runs[0]).toMatchObject({ text: 'Titre', bold: true });
    expect(blocks[1].runs).toEqual([{ text: 'Un ' }, { text: 'mot', bold: true }, { text: ' et ' }, { text: 'autre', italic: true }]);
  });

  it('listes à puces, numérotées et imbriquées', () => {
    const blocks = htmlToPdfBlocks('<ol start="3"><li><p>a</p><ul><li>b</li></ul></li><li>c</li></ol>');
    expect(blocks.map(b => [b.prefix, b.indent, text(b)])).toEqual([['3.', 1, 'a'], ['•', 2, 'b'], ['4.', 1, 'c']]);
  });

  it('cases à cocher des listes de tâches', () => {
    const blocks = htmlToPdfBlocks('<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked></label><div><p>fait</p></div></li><li data-type="taskItem" data-checked="false"><div><p>à faire</p></div></li></ul>');
    expect(blocks.map(b => [b.prefix, text(b)])).toEqual([['[x]', 'fait'], ['[ ]', 'à faire']]);
  });

  it('liens sûrs seulement, retours à la ligne, images mentionnées', () => {
    const blocks = htmlToPdfBlocks('<p><a href="https://x.fr">ici</a> <a href="javascript:alert(1)">non</a><br>suite <img src="https://x.fr/i.png" alt="photo"></p>');
    expect(blocks[0].runs.find(r => r.text === 'ici')?.href).toBe('https://x.fr');
    expect(blocks[0].runs.some(r => r.href?.startsWith('javascript'))).toBe(false);
    expect(text(blocks[0])).toContain('\nsuite');
    expect(blocks[1].image).toEqual({ src: 'https://x.fr/i.png', alt: 'photo' });
  });

  it('tableau : en-tête, cellules (paragraphes, fusion, th de rangée), citation, séparateur', () => {
    const blocks = htmlToPdfBlocks('<table><tbody><tr><th>A</th><th>B</th></tr><tr><th>L</th><td><p>1</p><p>bis →</p></td></tr><tr><td colspan="2"><strong>2</strong></td></tr></tbody></table><blockquote><p>cité</p></blockquote><hr>');
    expect(blocks[0].table).toEqual({
      head: [[{ content: 'A' }, { content: 'B' }]],
      body: [[{ content: 'L', bold: true }, { content: '1\nbis ->' }], [{ content: '2', colSpan: 2 }]],
    });
    expect(blocks[1]).toMatchObject({ quote: true, indent: 1 });
    expect(blocks[2].rule).toBe(true);
  });

  it('texte sans balise : paragraphes et retours à la ligne gardés', () => {
    const blocks = htmlToPdfBlocks('ligne 1\nligne 2\n\nautre');
    expect(blocks.map(text)).toEqual(['ligne 1\nligne 2', 'autre']);
  });

  it('caractères hors police : remplacés ou retirés', () => {
    expect(pdfSafeText('A → B ✅ fait ≤ 3 🎉 ok !')).toBe('A -> B [x] fait <= 3  ok !');
    expect(pdfSafeText('éàç € « » – — …')).toBe('éàç € « » – — …');
    const blocks = htmlToPdfBlocks('<p>Étape ➜ suite ⚠️</p>');
    expect(text(blocks[0])).toBe('Étape -> suite /!\\');
  });

  it('hexToRgb', () => {
    expect(hexToRgb('#7c3aed')).toEqual([124, 58, 237]);
    expect(hexToRgb('n/a')).toEqual([107, 114, 128]);
  });

  it('surlignage gardé', () => {
    expect(htmlToPdfBlocks('<p><mark>clé</mark></p>')[0].runs[0]).toMatchObject({ text: 'clé', highlight: true });
  });

  it('vide → aucun bloc', () => {
    expect(htmlToPdfBlocks('')).toEqual([]);
    expect(htmlToPdfBlocks('<p> </p>')).toEqual([]);
  });
});

function fakeDoc() {
  const calls: { op: string; args: unknown[]; font?: string }[] = [];
  let font = 'helvetica normal';
  const doc = {
    setFont: (f: string, s: string) => { font = `${f} ${s}`; return doc; },
    setFontSize: (s: number) => { calls.push({ op: 'size', args: [s] }); return doc; },
    setTextColor: (...args: unknown[]) => { calls.push({ op: 'color', args }); return doc; },
    setDrawColor: () => doc, setLineWidth: () => doc, setFillColor: () => doc,
    rect: (...args: unknown[]) => { calls.push({ op: 'rect', args }); return doc; },
    addImage: (...args: unknown[]) => { calls.push({ op: 'image', args }); return doc; },
    getTextWidth: (t: string) => t.length * 2,
    text: (...args: unknown[]) => { calls.push({ op: 'text', args, font }); return doc; },
    line: (...args: unknown[]) => { calls.push({ op: 'line', args }); return doc; },
    link: (...args: unknown[]) => { calls.push({ op: 'link', args }); return doc; },
    addPage: () => { calls.push({ op: 'addPage', args: [] }); return doc; },
  };
  return { doc: doc as unknown as PdfDoc, calls };
}

describe('renderRichText', () => {
  it('écrit chaque mot dans son style, lien cliquable', () => {
    const { doc, calls } = fakeDoc();
    renderRichText(doc, '<p>a <strong>gras</strong> <a href="https://x.fr">lien</a></p>', { x: 10, y: 20, width: 100, fontSize: 9 });
    const texts = calls.filter(c => c.op === 'text');
    expect(texts.map(c => c.args[0])).toEqual(['a', 'gras', 'lien']);
    expect(texts[1].font).toBe('helvetica bold');
    expect(calls.find(c => c.op === 'link')?.args[4]).toEqual({ url: 'https://x.fr' });
  });

  it('titres en bleu, plus grands, séparés du texte ; surlignage en fond', () => {
    const { doc, calls } = fakeDoc();
    renderRichText(doc, '<p>avant</p><h1>Grand</h1><p>apres <mark>vu</mark></p>', { x: 0, y: 20, width: 100, fontSize: 9 });
    const texts = calls.filter(c => c.op === 'text');
    const [avant, grand, apres] = texts.map(c => c.args[2] as number);
    expect(grand - avant).toBeGreaterThan(8); // ligne + espace avant le titre
    expect(apres - grand).toBeGreaterThan(7.5); // hauteur du titre
    const iGrand = calls.indexOf(texts[1]);
    const lastColor = calls.slice(0, iGrand).filter(c => c.op === 'color').pop();
    expect(lastColor?.args).toEqual([29, 78, 216]);
    expect(calls.slice(0, iGrand).filter(c => c.op === 'size').pop()?.args[0]).toBe(16);
    expect(calls.some(c => c.op === 'rect')).toBe(true);
  });

  it('maxHeadingSize : H1 plafonné, niveaux échelonnés entre texte et plafond (Vue Texte)', () => {
    const { doc, calls } = fakeDoc();
    renderRichText(doc, '<h1>Un</h1><h2>Deux</h2><h3>Trois</h3>', { x: 0, y: 20, width: 100, fontSize: 9, maxHeadingSize: 10.5 });
    const sizeBefore = (word: string) => {
      const i = calls.findIndex(c => c.op === 'text' && c.args[0] === word);
      return calls.slice(0, i).filter(c => c.op === 'size').pop()?.args[0] as number;
    };
    const [h1, h2, h3] = ['Un', 'Deux', 'Trois'].map(sizeBefore);
    expect(h1).toBeCloseTo(10.5);
    expect(h2).toBeLessThan(h1);
    expect(h3).toBeLessThan(h2);
    expect(h3).toBeGreaterThan(9);
  });

  it('tableau dessiné en vrai (jsPDF) : texte des cellules, en-tête répété, texte suivant sous le tableau', () => {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const rows = Array.from({ length: 80 }, (_, i) => `<tr><td>ligne ${i}</td><td>v${i}</td></tr>`).join('');
    const y = renderRichText(doc, `<table><tr><th>Nom</th><th>Valeur</th></tr>${rows}</table><p>Après</p>`, { x: 14, y: 20, width: 182, fontSize: 9 });
    const out = doc.output();
    const pages = doc.getNumberOfPages();
    expect(pages).toBeGreaterThan(1);
    expect(out.match(/\(Nom\) Tj/g)?.length).toBe(pages); // en-tête sur chaque page
    expect(out).toContain('(ligne 79) Tj');
    expect(out).toContain('(Apr\xe8s) Tj');
    expect(y).toBeGreaterThan(20);
  });

  it('image chargée : dessinée à sa place, réduite à la largeur, texte suivant dessous ; sinon mention', async () => {
    const html = '<p>avant</p><img src="/a.png" alt="photo"><p>apres</p><img src="/b.png" alt="perdue">';
    expect(collectImageSources([html, '<p><img src="/a.png"></p>'])).toEqual(['/a.png', '/b.png']);
    const images = await loadPdfImages(['/a.png', '/b.png'], async (u) => u === '/a.png' ? { dataUrl: 'data:image/jpeg;base64,x', width: 2000, height: 1000 } : null);
    expect([...images.keys()]).toEqual(['/a.png']);
    const { doc, calls } = fakeDoc();
    renderRichText(doc, html, { x: 10, y: 20, width: 100, fontSize: 9, images });
    const img = calls.find(c => c.op === 'image')!;
    expect(img.args.slice(1, 6)).toEqual(['JPEG', 10, expect.any(Number), 100, 50]); // 2000×1000 px → 100 × 50 mm
    const texts = calls.filter(c => c.op === 'text');
    expect(texts.map(c => c.args[0])).toEqual(['avant', 'apres', '[Image', ':', 'perdue]']);
    expect(texts[1].args[2] as number).toBeGreaterThan((img.args[3] as number) + 50);
  });

  it('image trop haute : limitée à PDF_IMAGE_MAX_H ; ne tient pas en bas de page → page suivante', () => {
    const { doc, calls } = fakeDoc();
    const images = new Map([['/h.png', { dataUrl: 'd', width: 400, height: 4000 }]]);
    renderRichText(doc, '<img src="/h.png">', { x: 0, y: 200, width: 100, fontSize: 9, images });
    const img = calls.find(c => c.op === 'image')!;
    expect(img.args[5]).toBe(PDF_IMAGE_MAX_H);
    expect(calls.some(c => c.op === 'addPage')).toBe(true);
  });

  it('passe à la ligne selon la largeur et change de page en bas', () => {
    const { doc, calls } = fakeDoc();
    // 10 mots de 4 caractères (8 mm) sur 20 mm : 2 mots par ligne → 5 lignes
    const y = renderRichText(doc, '<p>' + Array(10).fill('mmmm').join(' ') + '</p>', { x: 0, y: 270, width: 20, fontSize: 9, pageBottom: 280 });
    const ys = calls.filter(c => c.op === 'text').map(c => c.args[2] as number);
    expect(new Set(ys).size).toBe(5);
    expect(calls.some(c => c.op === 'addPage')).toBe(true);
    expect(y).toBeLessThan(280);
  });
});
