/* Constantes du Gantt : hauteurs de lignes, largeurs de colonnes, niveaux de zoom.
 * ZOOM_CONFIGS / ZOOM_ORDER = source unique des échelles : boutons, liste déroulante, « Tout le projet » et texte
 * d'aide (zoomLevelsText) en dérivent — ne jamais énumérer les échelles à la main ailleurs.
 * Décennies (2026-12-03) : une colonne par année, entêtes Décennie + Année, ~10 ans visibles.
 * RELATION_TYPES : dérivé de la source unique constants/relationTypes.ts — ne pas redéfinir ici. */
import type { LucideIcon } from 'lucide-react';
import { RELATION_TYPE_LIST } from '../../constants/relationTypes';

// Zoom level configuration
export type ZoomLevel = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'multiyear' | 'decade';

export interface ZoomConfig {
  label: string;
  days: number;
  dayWidth: number;
  navStep: number; // days to navigate
  showDayNumbers: boolean;
  showWeekdays: boolean;
  snapDays: number; // granularité du snap D&D
}

export const ZOOM_CONFIGS: Record<ZoomLevel, ZoomConfig> = {
  day:     { label: 'Jour',      days: 7,   dayWidth: 80, navStep: 1,  showDayNumbers: true,  showWeekdays: true,  snapDays: 1  },
  week:    { label: 'Semaine',   days: 42,  dayWidth: 40, navStep: 1,  showDayNumbers: true,  showWeekdays: true,  snapDays: 1  },
  month:   { label: 'Mois',      days: 90,  dayWidth: 20, navStep: 7,  showDayNumbers: true,  showWeekdays: false, snapDays: 1  },
  quarter: { label: 'Trimestre', days: 180, dayWidth: 8,  navStep: 7,  showDayNumbers: false, showWeekdays: false, snapDays: 7  },
  year:    { label: 'Année',     days: 365, dayWidth: 4,  navStep: 30, showDayNumbers: false, showWeekdays: false, snapDays: 30 },
  multiyear: { label: 'Multi-années', days: 1095, dayWidth: 2, navStep: 90, showDayNumbers: false, showWeekdays: false, snapDays: 90 },
  decade:  { label: 'Décennies', days: 3650, dayWidth: 0.33, navStep: 365, showDayNumbers: false, showWeekdays: false, snapDays: 365 },
};

export const ZOOM_ORDER: ZoomLevel[] = ['day', 'week', 'month', 'quarter', 'year', 'multiyear', 'decade'];

/** « Jour, Semaine, … ou Décennies » — texte d'aide dérivé de ZOOM_ORDER. */
export function zoomLevelsText(): string {
  const labels = ZOOM_ORDER.map((l) => ZOOM_CONFIGS[l].label);
  return `${labels.slice(0, -1).join(', ')} ou ${labels[labels.length - 1]}`;
}

// Types de relation proposés (source unique : constants/relationTypes.ts)
export const RELATION_TYPES: { id: string; label: string; Icon: LucideIcon; description: string; color: string }[] =
  RELATION_TYPE_LIST.map((m) => ({ id: m.id, label: m.label, Icon: m.Icon, description: m.description, color: m.textClass }));
