/*
 * Calcul de la Frise chronologique (ChronologyView) — fonctions pures, sans React, testées dans chronology-utils.test.ts.
 * Spec SPOK « Frise chronologique [ChronologyView] » (espace Espaces › Planification), évolution cmxls0txg01297jqtbzywll4m.
 * - chronologySpan(item) : dates d'un élément sur la frise (règle de placement, reprise dans lib/businessRules.ts) :
 *   début = date de début, sinon échéance, sinon date de fin ; fin = date de fin, sinon échéance quand il y a une date
 *   de début. Début = fin → point, sinon segment. Aucune date → null (élément non placé, compté à part).
 * - layoutChronology(items, zoom) : position en pixels de chaque élément et de son étage. Les cartes alternent au-dessus
 *   et au-dessous de l'axe ; une carte qui en chevaucherait une autre du même côté (libellé compris) monte d'un étage.
 * - chronologyTicks(range, zoom) : graduations de l'axe (jour, semaine, mois ou année selon le zoom).
 * Le zoom ne fait que changer l'échelle (pixels par jour) : CHRONOLOGY_ZOOMS est la seule liste des niveaux.
 * Ne jamais modifier de dates ici : la frise se lit, le Gantt replanifie (décision Thomas 2026-12-18).
 */
import type { Item } from '@spok/shared';

const DAY_MS = 86_400_000;

/** Niveaux de zoom de la frise : seule source (boutons de la barre de vue, échelle, graduations). */
export const CHRONOLOGY_ZOOMS = [
  { id: 'day', label: 'Jour', pxPerDay: 48, tick: 'day' },
  { id: 'week', label: 'Semaine', pxPerDay: 14, tick: 'week' },
  { id: 'month', label: 'Mois', pxPerDay: 4, tick: 'month' },
  { id: 'year', label: 'Année', pxPerDay: 0.5, tick: 'year' },
] as const;

export type ChronologyZoom = (typeof CHRONOLOGY_ZOOMS)[number]['id'];

/** Largeur réservée au libellé d'une carte (px) : sert à éviter les chevauchements. */
export const CARD_WIDTH = 180;
/** Marge horizontale de part et d'autre de la frise (px). */
export const EDGE_PADDING = 120;

export interface ChronologySpan {
  start: number; // timestamp, jour à minuit UTC
  end: number;
  isPoint: boolean;
}

/** Jour (minuit UTC) d'une date ISO, ou null. */
function dayOf(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(t)) return null;
  return Math.floor(t / DAY_MS) * DAY_MS;
}

/** Dates d'un élément sur la frise (règle de placement) ; null si l'élément n'a aucune date. */
export function chronologySpan(item: Pick<Item, 'startDate' | 'endDate' | 'dueDate'>): ChronologySpan | null {
  const s = dayOf(item.startDate);
  const e = dayOf(item.endDate);
  const d = dayOf(item.dueDate);
  const start = s ?? d ?? e;
  if (start === null) return null;
  const rawEnd = e ?? (s !== null ? d : null) ?? start;
  const end = Math.max(start, rawEnd);
  return { start, end, isPoint: end === start };
}

export function zoomConfig(zoom: ChronologyZoom) {
  return CHRONOLOGY_ZOOMS.find((z) => z.id === zoom) ?? CHRONOLOGY_ZOOMS[2];
}

export interface ChronologyEntry {
  item: Item;
  span: ChronologySpan;
  x: number; // abscisse du début (px)
  width: number; // longueur du segment (0 pour un point)
  side: 'above' | 'below';
  level: number; // étage à partir de l'axe, 0 = le plus proche
}

export interface ChronologyLayout {
  entries: ChronologyEntry[];
  undated: Item[];
  rangeStart: number; // timestamp du bord gauche de la frise
  rangeEnd: number;
  width: number; // largeur totale (px)
  levelsAbove: number;
  levelsBelow: number;
  pxPerDay: number;
}

/** Abscisse (px) d'un timestamp sur la frise. */
export function xOf(t: number, rangeStart: number, pxPerDay: number): number {
  return EDGE_PADDING + ((t - rangeStart) / DAY_MS) * pxPerDay;
}

/**
 * Placement de tous les éléments : tri par date de début (puis titre), côtés alternés, étage le plus bas libre.
 * `today` (timestamp) est inclus dans la plage pour que le repère « aujourd'hui » soit toujours atteignable.
 */
export function layoutChronology(items: Item[], zoom: ChronologyZoom, today: number = Date.now()): ChronologyLayout {
  const { pxPerDay } = zoomConfig(zoom);
  const dated: { item: Item; span: ChronologySpan }[] = [];
  const undated: Item[] = [];
  for (const item of items) {
    const span = chronologySpan(item);
    if (span) dated.push({ item, span });
    else undated.push(item);
  }
  dated.sort((a, b) => a.span.start - b.span.start || a.span.end - b.span.end || a.item.title.localeCompare(b.item.title));

  const todayDay = Math.floor(today / DAY_MS) * DAY_MS;
  const rangeStart = Math.min(todayDay, ...dated.map((d) => d.span.start));
  const rangeEnd = Math.max(todayDay, ...dated.map((d) => d.span.end));

  // Bord droit occupé par étage, de chaque côté
  const rightEdges: Record<'above' | 'below', number[]> = { above: [], below: [] };
  const entries: ChronologyEntry[] = dated.map(({ item, span }, i) => {
    const x = xOf(span.start, rangeStart, pxPerDay);
    const width = span.isPoint ? 0 : (span.end - span.start) / DAY_MS * pxPerDay;
    const occupiedTo = x + Math.max(width, CARD_WIDTH);
    // Côté préféré en alternance ; l'autre côté s'il offre un étage plus bas
    const preferred: 'above' | 'below' = i % 2 === 0 ? 'above' : 'below';
    const other = preferred === 'above' ? 'below' : 'above';
    const freeLevel = (side: 'above' | 'below') => {
      const edges = rightEdges[side];
      const idx = edges.findIndex((edge) => edge <= x);
      return idx === -1 ? edges.length : idx;
    };
    const lp = freeLevel(preferred);
    const lo = freeLevel(other);
    const side = lo < lp ? other : preferred;
    const level = Math.min(lp, lo);
    rightEdges[side][level] = occupiedTo + 8;
    return { item, span, x, width, side, level };
  });

  return {
    entries,
    undated,
    rangeStart,
    rangeEnd,
    width: xOf(rangeEnd, rangeStart, pxPerDay) + EDGE_PADDING + CARD_WIDTH,
    levelsAbove: rightEdges.above.length,
    levelsBelow: rightEdges.below.length,
    pxPerDay,
  };
}

export interface ChronologyTick {
  t: number;
  label: string;
  major: boolean; // début de mois (zoom jour/semaine) ou d'année (zoom mois)
}

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Graduations de l'axe entre rangeStart et rangeEnd (bornes élargies d'un pas). */
export function chronologyTicks(rangeStart: number, rangeEnd: number, zoom: ChronologyZoom): ChronologyTick[] {
  const { tick } = zoomConfig(zoom);
  const ticks: ChronologyTick[] = [];
  const d = new Date(rangeStart);
  // Point de départ aligné sur le pas
  if (tick === 'week') {
    const dow = (d.getUTCDay() + 6) % 7; // lundi = 0
    d.setUTCDate(d.getUTCDate() - dow);
  } else if (tick === 'month') {
    d.setUTCDate(1);
  } else if (tick === 'year') {
    d.setUTCMonth(0, 1);
  }
  let guard = 0;
  while (d.getTime() <= rangeEnd && guard++ < 5000) {
    const day = d.getUTCDate();
    const month = d.getUTCMonth();
    const year = d.getUTCFullYear();
    if (tick === 'day') {
      ticks.push({ t: d.getTime(), label: day === 1 ? `1 ${MONTHS[month]}` : String(day), major: day === 1 });
      d.setUTCDate(day + 1);
    } else if (tick === 'week') {
      ticks.push({ t: d.getTime(), label: `${day} ${MONTHS[month]}`, major: day <= 7 });
      d.setUTCDate(day + 7);
    } else if (tick === 'month') {
      ticks.push({ t: d.getTime(), label: month === 0 ? `${MONTHS[0]} ${year}` : MONTHS[month], major: month === 0 });
      d.setUTCMonth(month + 1);
    } else {
      ticks.push({ t: d.getTime(), label: String(year), major: true });
      d.setUTCFullYear(year + 1);
    }
  }
  return ticks;
}

/** Date courte lisible (« 18 déc. 2026 ») d'un timestamp. */
export function formatDay(t: number): string {
  const d = new Date(t);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
