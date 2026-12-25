/* Tests de « Ajouter à mon agenda » (calendarLinks.ts) : dates et heures de l'événement, liens Google et Outlook,
 * caractères spéciaux, registre des agendas, entrée de menu (grisée sans date, présente en lecture seule).
 * Dates construites en heure locale : résultats identiques quel que soit le fuseau de la machine. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { CALENDAR_PROVIDERS } from '@spok/shared';
import { calendarAction, calendarSlot, calendarUrl, NO_DATE_HINT } from './calendarLinks';
import { buildItemMenuGroups } from './itemMenuGroups';

const at = (d: number, h = 0, m = 0) => new Date(2027, 0, d, h, m).toISOString();
const [google, outlookPro] = CALENDAR_PROVIDERS;
const query = (url: string | null) => new URL(url!).searchParams;

afterEach(() => vi.restoreAllMocks());

describe('calendarSlot', () => {
  it('réunion : heures gardées ; sans fin, ou fin avant le début, une heure', () => {
    expect(calendarSlot({ title: 'R', type: 'MEETING', startDate: at(5, 14, 7), endDate: at(5, 15, 30) }))
      .toEqual({ allDay: false, start: new Date(at(5, 14, 7)), end: new Date(at(5, 15, 30)) });
    for (const endDate of [null, at(5, 9)]) {
      expect(calendarSlot({ title: 'R', type: 'MEETING', startDate: at(5, 14), endDate })).toMatchObject({ allDay: false, end: new Date(at(5, 15)) });
    }
  });
  it('tâche : heure choisie gardée', () => {
    expect(calendarSlot({ title: 'T', type: 'TASK', startDate: at(5, 9, 30), endDate: at(5, 11) })).toMatchObject({ allDay: false });
  });
  it('tâche : heure du clic (raccourci « Aujourd\'hui ») ou durée en jours pleins = journée entière', () => {
    expect(calendarSlot({ title: 'T', type: 'TASK', startDate: at(5, 14, 37) })).toEqual({ allDay: true, start: '2027-01-05', end: '2027-01-06' });
    expect(calendarSlot({ title: 'T', type: 'TASK', startDate: at(5, 14, 35), endDate: at(7, 14, 35) })).toEqual({ allDay: true, start: '2027-01-05', end: '2027-01-08' });
  });
  it('plage de jours : fin incluse dans SPOK, exclue dans l\'agenda, y compris en fin de mois', () => {
    expect(calendarSlot({ title: 'P', type: 'PERIOD', startDate: at(28), endDate: at(31) })).toEqual({ allDay: true, start: '2027-01-28', end: '2027-02-01' });
  });
  it('minuit UTC : le jour enregistré', () => {
    expect(calendarSlot({ title: 'T', type: 'TASK', startDate: '2027-01-05T00:00:00.000Z' })).toMatchObject({ allDay: true, start: '2027-01-05' });
  });
  it('échéance seule : ce jour-là ; aucune date ou date illisible : null', () => {
    expect(calendarSlot({ title: 'T', type: 'TASK', dueDate: at(9, 14, 30) })).toEqual({ allDay: true, start: '2027-01-09', end: '2027-01-10' });
    expect(calendarSlot({ title: 'T' })).toBeNull();
    expect(calendarSlot({ title: 'T', dueDate: 'xx' })).toBeNull();
  });
});

describe('calendarUrl', () => {
  const item = { title: 'Café & thé + 100 % #1', type: 'MEETING', description: '<p>Un</p><p>Deux &amp; trois</p>', startDate: at(5, 14), endDate: at(5, 15) };

  it('Google : titre, heures UTC, description et lien', () => {
    const q = query(calendarUrl(google, 'i1', item));
    const compact = (iso: string) => iso.replace(/\.\d{3}/, '').replace(/[-:]/g, '');
    expect(q.get('text')).toBe(item.title);
    expect(q.get('dates')).toBe(`${compact(item.startDate)}/${compact(item.endDate)}`);
    expect(q.get('details')).toBe(`Un\nDeux & trois\n\nSPOK : ${window.location.origin}/items/i1`);
  });
  it('Outlook : espaces jamais écrits « + », journée entière signalée', () => {
    const url = calendarUrl(outlookPro, 'i1', { ...item, type: 'TASK', startDate: at(5), endDate: null })!;
    expect(url).not.toContain('+');
    const q = query(url);
    expect([q.get('subject'), q.get('startdt'), q.get('enddt'), q.get('allday')]).toEqual([item.title, '2027-01-05', '2027-01-06', 'true']);
    expect(query(calendarUrl(outlookPro, 'i1', item)).has('allday')).toBe(false);
  });
  it('description longue coupée sans casser un emoji', () => {
    const q = query(calendarUrl(google, 'i1', { ...item, description: '😀'.repeat(900) }));
    expect(q.get('details')).toContain(`${'😀'.repeat(500)}…`);
  });
  it('registre : identifiants et libellés uniques, adresses https prêtes à compléter', () => {
    for (const key of ['id', 'label', 'composeUrl'] as const) expect(new Set(CALENDAR_PROVIDERS.map((p) => p[key])).size).toBe(CALENDAR_PROVIDERS.length);
    for (const p of CALENDAR_PROVIDERS) expect(p.composeUrl).toMatch(/^https:\/\/.+\?.+/);
  });
});

describe('entrée de menu', () => {
  const find = (item: object, canEdit = true) => buildItemMenuGroups('i1', {}, { item, canEdit }).flatMap((g) => g.actions).find((a) => a.id === 'addToCalendar');

  it('un choix par agenda, aussi en lecture seule ; le clic ouvre un nouvel onglet', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const action = find({ title: 'T', type: 'TASK', dueDate: at(9) }, false)!;
    expect(action.submenu?.map((s) => s.label)).toEqual(CALENDAR_PROVIDERS.map((p) => p.label));
    action.submenu![0].onClick();
    expect(open).toHaveBeenCalledWith(expect.stringContaining('https://calendar.google.com/'), '_blank', 'noopener,noreferrer');
  });
  it('sans date : grisée, avec la raison ; élément inconnu de la vue : absente', () => {
    expect(find({ title: 'T', type: 'TASK' })).toMatchObject({ disabled: true, hint: NO_DATE_HINT });
    expect(find({ type: 'TASK' })).toBeUndefined();
  });
  it('item partiel : l\'élément complet est lu au clic', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    calendarAction('i1', { title: 'T' }, async () => ({ title: 'Complet', dueDate: at(9) })).submenu![0].onClick();
    await vi.waitFor(() => expect(open).toHaveBeenCalledWith(expect.stringContaining('text=Complet'), '_blank', 'noopener,noreferrer'));
  });
});
