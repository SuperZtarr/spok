/*
 * Registre des agendas vers lesquels on envoie un élément (« Ajouter à mon agenda », 2026-12-25) — source unique : libellé,
 * adresse du formulaire de création prérempli, et format des paramètres. Le sous-menu et les liens en dérivent.
 * Google et Outlook n'attendent pas les mêmes noms de paramètres (format) ; Outlook professionnel et Outlook.com n'ont
 * pas la même adresse, un compte de l'un ne s'ouvre pas sur l'autre : d'où trois entrées.
 * Ajouter un agenda = une entrée ici ; un nouveau format = aussi un cas dans apps/web/src/lib/calendarLinks.ts.
 */
export const CALENDAR_PROVIDERS = [
  { id: 'google', label: 'Google Agenda (Gmail)', format: 'google', composeUrl: 'https://calendar.google.com/calendar/render?action=TEMPLATE' },
  { id: 'outlook-pro', label: 'Outlook professionnel', format: 'outlook', composeUrl: 'https://outlook.cloud.microsoft/calendar/deeplink/compose?path=/calendar/action/compose&rru=addevent' },
  { id: 'outlook-perso', label: 'Outlook.com (personnel)', format: 'outlook', composeUrl: 'https://outlook.live.com/calendar/action/compose?path=/calendar/action/compose&rru=addevent' },
] as const;

export type CalendarProvider = (typeof CALENDAR_PROVIDERS)[number];
export type CalendarProviderId = CalendarProvider['id'];
