/*
 * « Ajouter à mon agenda » (décision Thomas 2026-12-25) : construit le lien qui ouvre Google Agenda ou Outlook sur un
 * événement prérempli (titre, dates, début de la description, lien vers l'élément). Copie ponctuelle, sans compte connecté
 * ni appel à l'API ; rien n'est modifié dans SPOK. Agendas : registre CALENDAR_PROVIDERS (@spok/shared).
 * - calendarSlot : dates de l'événement ; null = élément sans date (action grisée).
 * - calendarUrl : adresse à ouvrir pour un agenda. calendarAction : entrée de menu (sous-menu des agendas), la même dans
 *   le menu contextuel (itemMenuGroups) et la fiche (itemSheetActions) — ne pas la reconstruire ailleurs.
 * - Item partiel (sans startDate, ex. page Ma journée) : passer load, qui lit l'élément complet au clic.
 * Heure ou journée entière : la base ne dit pas si une heure a été choisie, et un raccourci comme « Aujourd'hui » enregistre
 * l'heure du clic. D'où hasChosenTime. Règle de gestion : add-to-calendar (businessRules).
 */
import { CALENDAR_PROVIDERS, getItemTypeDef, type CalendarProvider } from '@spok/shared';
import { CalendarPlus } from 'lucide-react';
import { itemAction } from '../constants/itemActions';
import type { ItemAction } from '../components/ui/ItemActionMenu';
import { addDays, addHours, isSameDay } from './dateUtils';
import { itemShareUrl } from './itemOpenMode';
import { htmlToText } from './sanitizeHtml';

type DateValue = string | Date | null;

export interface CalendarItem {
  title: string;
  type?: string;
  description?: string | null;
  startDate?: DateValue;
  endDate?: DateValue;
  dueDate?: DateValue;
}

/** end est exclu ; en journée entière, start et end sont des jours « AAAA-MM-JJ » (end = lendemain du dernier jour) */
export type CalendarSlot = { allDay: true; start: string; end: string } | { allDay: false; start: Date; end: Date };

export const ADD_TO_CALENDAR_HINT = 'Ouvre votre agenda avec un événement prérempli, à enregistrer là-bas. C\'est une copie : les changements faits ensuite dans SPOK n\'y sont pas reportés.';
export const NO_DATE_HINT = 'Cet élément n\'a pas de date : ajoutez un début ou une échéance pour l\'envoyer dans votre agenda.';

/** L'adresse a une longueur limitée côté Google et Outlook */
const DESCRIPTION_MAX = 500;

const toDate = (value: DateValue | undefined): Date | null => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};
const isLocalMidnight = (d: Date) => d.getHours() === 0 && d.getMinutes() === 0;
const isUtcMidnight = (d: Date) => d.getTime() % 86_400_000 === 0;
const isTimedType = (type?: string) => !!(type && getItemTypeDef(type)?.timed);
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Jour d'une date ; une date enregistrée à minuit UTC (import, MCP) désigne ce jour-là, quel que soit le fuseau */
const localDay = (d: Date) => (isUtcMidnight(d)
  ? new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  : new Date(d.getFullYear(), d.getMonth(), d.getDate()));

/**
 * Une heure a-t-elle été choisie ? Minuit = non. Type à l'heure près (réunion) : oui. Autres types : la fiche ne propose que
 * des minutes multiples de 5, et une durée en jours pleins (même heure au début et à la fin) n'a pas d'heure voulue.
 */
function hasChosenTime(type: string | undefined, start: Date, end: Date | null): boolean {
  if (isLocalMidnight(start)) return false;
  if (isTimedType(type)) return true;
  if (isUtcMidnight(start) || start.getMinutes() % 5 !== 0 || start.getSeconds() !== 0) return false;
  const wholeDays = !!end && !isSameDay(start, end) && start.getHours() === end.getHours() && start.getMinutes() === end.getMinutes();
  return !wholeDays;
}

export function calendarSlot(item: CalendarItem): CalendarSlot | null {
  const start = toDate(item.startDate);
  const end = toDate(item.endDate);
  if (start && hasChosenTime(item.type, start, end)) {
    return { allDay: false, start, end: end && end > start ? end : addHours(start, 1) };
  }
  const first = start ?? toDate(item.dueDate) ?? end;
  if (!first) return null;
  const firstDay = localDay(first);
  const endDay = start && end ? localDay(end) : firstDay;
  return { allDay: true, start: dayKey(firstDay), end: dayKey(addDays(endDay > firstDay ? endDay : firstDay, 1)) };
}

function eventBody(itemId: string, item: CalendarItem): string {
  // Retour à la ligne après chaque fin de bloc : sinon textContent colle les paragraphes
  const text = htmlToText((item.description ?? '').replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>|<br\s*\/?>/gi, '$&\n'))
    .replace(/[^\S\n]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  // Array.from : ne jamais couper un emoji en deux (encodeURIComponent échouerait)
  const chars = Array.from(text);
  const excerpt = chars.length > DESCRIPTION_MAX ? `${chars.slice(0, DESCRIPTION_MAX).join('').trimEnd()}…` : text;
  return [excerpt, `SPOK : ${itemShareUrl(itemId)}`].filter(Boolean).join('\n\n');
}

export function calendarUrl(provider: CalendarProvider, itemId: string, item: CalendarItem): string | null {
  const slot = calendarSlot(item);
  if (!slot) return null;
  // Heures en UTC : l'agenda les affiche dans le fuseau de l'utilisateur
  const iso = (v: string | Date) => (typeof v === 'string' ? v : v.toISOString().replace(/\.\d{3}/, ''));
  const body = eventBody(itemId, item);
  const params: Record<string, string> = provider.format === 'google'
    ? { text: item.title, dates: [slot.start, slot.end].map((v) => iso(v).replace(/[-:]/g, '')).join('/'), details: body }
    : { subject: item.title, startdt: iso(slot.start), enddt: iso(slot.end), ...(slot.allDay ? { allday: 'true' } : {}), body };
  // encodeURIComponent et non URLSearchParams : Outlook affiche les « + » à la place des espaces
  return provider.composeUrl + Object.entries(params).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join('');
}

async function openCalendar(provider: CalendarProvider, itemId: string, item: CalendarItem, load?: () => Promise<CalendarItem>) {
  let full = item;
  if (load) {
    try { full = await load(); } catch { window.alert('Impossible de lire cet élément. Réessayez.'); return; }
  }
  const url = calendarUrl(provider, itemId, full);
  if (url) window.open(url, '_blank', 'noopener,noreferrer');
  else window.alert(NO_DATE_HINT);
}

/** Entrée « Ajouter à mon agenda » et son sous-menu ; grisée avec sa raison si l'élément n'a aucune date. */
export function calendarAction(itemId: string, item: CalendarItem, load?: () => Promise<CalendarItem>): ItemAction {
  if (!load && !calendarSlot(item)) return itemAction('addToCalendar', () => {}, { disabled: true, hint: NO_DATE_HINT });
  return itemAction('addToCalendar', () => {}, {
    hint: ADD_TO_CALENDAR_HINT,
    submenu: CALENDAR_PROVIDERS.map((p) => ({
      id: `calendar-${p.id}`, label: p.label, icon: CalendarPlus, onClick: () => { void openCalendar(p, itemId, item, load); },
    })),
  });
}
