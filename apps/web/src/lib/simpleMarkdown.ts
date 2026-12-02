/*
 * Markdown simple → HTML, pour afficher et enregistrer une réponse de l'IA (AiSummaryButton) : les descriptions des
 * éléments sont du HTML (éditeur TipTap), l'IA répond en Markdown (consignes du registre shared aiActions.ts).
 * Volontairement limité à ce que les consignes demandent : titres (#… décalés d'un niveau : # → h2, plafond h6),
 * listes à puces (-, *, +) et numérotées (1.), paragraphes, gras, italique, code en ligne. Les listes imbriquées sont
 * aplaties. Le texte est échappé AVANT la mise en forme : aucune balise venue de l'IA ne passe ; le résultat est
 * quand même à passer par sanitizeHtml avant affichage (règle user-html-sanitized).
 * Pas un convertisseur générique : ne pas l'utiliser pour du Markdown écrit par un utilisateur.
 */

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function inline(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_([^_\s][^_]*)_(?!\w)/g, '$1<em>$2</em>');
}

export function markdownToHtml(markdown: string): string {
  const out: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  let paragraph: string[] = [];

  const closeParagraph = () => {
    if (paragraph.length) out.push(`<p>${paragraph.join(' ')}</p>`);
    paragraph = [];
  };
  const closeList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };

  for (const raw of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (!line) {
      closeParagraph();
      closeList();
    } else if (heading) {
      closeParagraph();
      closeList();
      const level = Math.min(heading[1].length + 1, 6);
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    } else if (bullet || numbered) {
      closeParagraph();
      const kind = bullet ? 'ul' : 'ol';
      if (list !== kind) {
        closeList();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline((bullet ?? numbered)![1])}</li>`);
    } else {
      closeList();
      paragraph.push(inline(line));
    }
  }
  closeParagraph();
  closeList();
  return out.join('');
}
