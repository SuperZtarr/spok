/* pdfRichText : HTML → blocs stylés (titres, listes, cases, liens, tableaux, texte brut) et rendu sur un faux jsPDF
 * (styles, liens cliquables, retour à la ligne, saut de page). Signalement cmx7lfrb300i36tl9njnzpimv. */
import { describe, it, expect } from 'vitest';
import { htmlToPdfBlocks, renderRichText, type PdfDoc } from './pdfRichText';

const text = (b: { runs: { text: string }[] }) => b.runs.map(r => r.text).join('');

describe('htmlToPdfBlocks', () => {
  it('garde titres, gras, italique et paragraphes', () => {
    const blocks = htmlToPdfBlocks('<h2>Titre</h2><p>Un <strong>mot</strong> et <em>autre</em></p>');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ heading: true, scale: 1.3 });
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
    expect(text(blocks[0])).toContain('[Image : photo]');
  });

  it('tableau : une ligne par rangée, citation en retrait, séparateur', () => {
    const blocks = htmlToPdfBlocks('<table><tr><th>A</th><th>B</th></tr><tr><td><p>1</p></td><td>2</td></tr></table><blockquote><p>cité</p></blockquote><hr>');
    expect(text(blocks[0])).toBe('A | B');
    expect(text(blocks[1])).toBe('1 | 2');
    expect(blocks[2]).toMatchObject({ quote: true, indent: 1 });
    expect(blocks[3].rule).toBe(true);
  });

  it('texte sans balise : paragraphes et retours à la ligne gardés', () => {
    const blocks = htmlToPdfBlocks('ligne 1\nligne 2\n\nautre');
    expect(blocks.map(text)).toEqual(['ligne 1\nligne 2', 'autre']);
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
    setFontSize: () => doc, setTextColor: () => doc, setDrawColor: () => doc, setLineWidth: () => doc,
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
