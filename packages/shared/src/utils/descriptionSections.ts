/*
 * Découpage d'une description (HTML de l'éditeur) pour « Éclater en sous-éléments » : source unique partagée par la
 * fenêtre de choix (aperçu) et l'API (exécution), pour que ce que l'utilisateur coche soit exactement ce qui est créé.
 * Arbre de titres H1 › H2 › H3 (H1 ajouté 2026-12-02, demande Thomas) : le premier niveau est le titre le plus haut
 * présent dans la description (H1, sinon H2, sinon H3 — une description issue de « Absorber les enfants », qui n'écrit
 * que des H3, s'éclate donc aussi) ; sous chaque titre, le niveau suivant présent dans son corps, et ainsi de suite.
 * - splitDescriptionSections(html) : texte avant le premier titre de premier niveau + arbre de sections (titre, titre
 *   HTML brut, niveau, corps complet, intro = corps avant le premier sous-titre, subsections = sous-titres).
 * - planDescriptionSplit(html, selection?) : chemins choisis ([i] premier niveau, [i, j] sous-titre j du titre i, …) ;
 *   paths absent = tout le premier niveau, aucun sous-titre. Chaque titre se choisit seul (2026-12-04, bug
 *   cmx87dzvc00gq12q4tdnkcm2c : imposer le parent vidait la description d'origine quand elle n'avait qu'un H1) : choisi,
 *   il devient sous-élément du plus proche titre choisi au-dessus de lui, sinon de l'élément d'origine, et sort du texte ;
 *   non choisi, il reste (titre compris), à sa place, dans le texte de ce même porteur. Le texte avant le premier titre
 *   reste dans la description d'origine.
 * Le titre d'une section est rendu en texte brut : balises retirées ET entités décodées (« &amp; » → « & »).
 * Fonctions pures, sans dépendance. Règle de gestion : `item-split-sections` (apps/web/src/lib/businessRules.ts).
 */

export type DescriptionHeadingLevel = 1 | 2 | 3;

export interface DescriptionSection {
  /** Titre en texte brut (balises retirées) : titre du sous-élément créé. */
  title: string;
  /** Balise de titre telle qu'écrite (`<h2>…</h2>`) : remise en place si le titre reste dans la description. */
  headingHtml: string;
  level: DescriptionHeadingLevel;
  /** Corps complet : texte et sous-titres jusqu'au titre suivant de même niveau ou plus haut. */
  body: string;
  /** Partie du corps avant le premier sous-titre. */
  intro: string;
  /** Sous-titres (niveau suivant présent dans le corps). */
  subsections: DescriptionSection[];
}

export interface DescriptionSections {
  preContent: string;
  sections: DescriptionSection[];
}

/** La description contient-elle au moins un titre H1, H2 ou H3 (condition d'affichage de « Éclater ») ? */
export function hasDescriptionHeadings(html?: string | null): boolean {
  return !!html && /<h[1-3][\s>]/i.test(html);
}

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Titre HTML → texte brut : balises retirées, entités décodées (`&amp;` → `&`, bug 2026-12-14). */
function headingText(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code: string) => {
      if (code[0] !== '#') return NAMED_ENTITIES[code.toLowerCase()] ?? all;
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      // Hors plage Unicode ou demi-paire : fromCodePoint lèverait (titre « &#99999999; » → Éclater en 500) — code laissé tel quel
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : all;
    })
    .trim();
}

/** Coupe `source` au titre le plus haut présent à partir de `minLevel` : texte d'avant + arbre des parties. */
function buildTree(source: string, minLevel: DescriptionHeadingLevel): { before: string; parts: DescriptionSection[] } {
  const level = ([1, 2, 3] as const).find((l) => l >= minLevel && new RegExp(`<h${l}[\\s>]`, 'i').test(source));
  if (!level) return { before: source.trim(), parts: [] };
  const regex = new RegExp(`<h${level}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/h${level}>`, 'gi');
  const matches: { index: number; end: number; title: string; raw: string }[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(source)) !== null) {
    matches.push({ index: match.index, end: match.index + match[0].length, title: headingText(match[1]), raw: match[0] });
  }
  if (matches.length === 0) return { before: source.trim(), parts: [] };
  return {
    before: source.slice(0, matches[0].index).trim(),
    parts: matches.map((m, i) => {
      const body = source.slice(m.end, i + 1 < matches.length ? matches[i + 1].index : source.length).trim();
      const sub = level < 3 ? buildTree(body, (level + 1) as DescriptionHeadingLevel) : { before: body, parts: [] };
      return { title: m.title, headingHtml: m.raw, level, body, intro: sub.before, subsections: sub.parts };
    }),
  };
}

export function splitDescriptionSections(html?: string | null): DescriptionSections {
  const { before, parts } = buildTree(html ?? '', 1);
  return { preContent: before, sections: parts };
}

/** Clé d'un chemin (« 0 », « 0.1 », « 0.1.2 ») : identifie un titre de l'arbre (fenêtre, API, contenus). */
export const descriptionPathKey = (path: number[]) => path.join('.');

/** Choix de la fenêtre : chemins des titres à éclater (absent = tout le premier niveau). */
export interface DescriptionSplitSelection {
  paths?: number[][];
}

/** Corps de POST /items/:id/split : choix de la fenêtre + destination des contenus déplacés (absents = restent). */
export interface DescriptionSplitRequest extends DescriptionSplitSelection {
  contents?: { contentId: string; path: number[] }[];
  /** Contenus qui deviennent chacun un nouveau sous-élément, titré par leur nom (2026-12-04 : Éclater sans titres). */
  contentItems?: string[];
}

export interface DescriptionSplitChild {
  title: string;
  description: string | null;
  /** Chemin du titre d'origine : destination des contenus déplacés. */
  path: number[];
  /** Sous-éléments issus des sous-titres choisis. */
  children: DescriptionSplitChild[];
}

export interface DescriptionSplitPlan {
  /** Description qui reste sur l'élément d'origine (null si vide). */
  parentDescription: string | null;
  /** Sous-éléments à créer, dans l'ordre des titres. */
  children: DescriptionSplitChild[];
}

export function planDescriptionSplit(html: string | null | undefined, selection?: DescriptionSplitSelection): DescriptionSplitPlan {
  const { preContent, sections } = splitDescriptionSections(html);
  const chosen = selection?.paths ? new Set(selection.paths.map(descriptionPathKey)) : null;
  const isChosen = (path: number[]) => (chosen ? chosen.has(descriptionPathKey(path)) : path.length === 1);

  /** Un titre de ce sous-arbre (lui compris) est-il éclaté ? Sinon le sous-arbre reste tel quel dans le texte. */
  const anyChosen = (s: DescriptionSection, path: number[]): boolean =>
    isChosen(path) || s.subsections.some((sub, j) => anyChosen(sub, [...path, j]));

  /** Range un titre dans `holder` (élément d'origine ou sous-élément créé le plus proche au-dessus de lui). */
  type Holder = { own: string[]; children: DescriptionSplitChild[] };
  const place = (s: DescriptionSection, path: number[], holder: Holder) => {
    if (!anyChosen(s, path)) { holder.own.push(s.headingHtml + s.body); return; }
    const subsHolder: Holder = isChosen(path) ? { own: [s.intro], children: [] } : holder;
    if (!isChosen(path)) holder.own.push(s.headingHtml + s.intro);
    s.subsections.forEach((sub, j) => place(sub, [...path, j], subsHolder));
    if (isChosen(path)) {
      const description = subsHolder.own.filter(Boolean).join('');
      holder.children.push({ title: s.title || 'Sans titre', description: description || null, path, children: subsHolder.children });
    }
  };

  const root: Holder = { own: [preContent], children: [] };
  sections.forEach((s, i) => place(s, [i], root));
  const parentDescription = root.own.filter(Boolean).join('');
  return { parentDescription: parentDescription || null, children: root.children };
}
