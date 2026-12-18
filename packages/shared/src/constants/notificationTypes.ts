/* Registre des types de notification (décision Thomas 2026-12-09, avec l'élément SPOK cmx56dxdn039eyzo545crppbk).
   Raison d'être : chaque type était recopié dans 5 endroits (enum Prisma, type shared, icônes de la cloche, libellés du
   profil, schéma et défauts de la route /user/notification-preferences) ; la route n'en acceptait que 4 sur 9.
   Une entrée par type : libellé (Profil › Notifications), canal par défaut (all = notification + mail, in_app =
   notification seule, none = rien), adminOnly (réservé aux administrateurs : masqué du profil des autres).
   Dérivés : NotificationType, DEFAULT_NOTIFICATION_PREFERENCES, schéma zod de l'API, liste du profil.
   Icône et couleur (React) : un seul module web, constants/notificationIcons.ts.
   L'enum Prisma NotificationType reste la source des valeurs stockées ; un test API vérifie qu'il correspond. */

export type NotificationChannel = 'all' | 'in_app' | 'none';

export const NOTIFICATION_CHANNELS = [
  { value: 'all', label: 'App + Email' },
  { value: 'in_app', label: 'App seule' },
  { value: 'none', label: 'Désactivé' },
] as const satisfies ReadonlyArray<{ value: NotificationChannel; label: string }>;

export const NOTIFICATION_TYPE_REGISTRY = [
  { type: 'INVITATION', label: 'Invitations', defaultChannel: 'all', adminOnly: false },
  { type: 'ASSIGNMENT', label: 'Assignations', defaultChannel: 'all', adminOnly: false },
  { type: 'CONTRIBUTION', label: 'Contributions', defaultChannel: 'in_app', adminOnly: false },
  { type: 'MENTION', label: 'Mentions', defaultChannel: 'all', adminOnly: false },
  { type: 'QUESTION_INVITE', label: 'Invitations à répondre à une question', defaultChannel: 'all', adminOnly: false },
  { type: 'EMAIL_VERIFICATION', label: 'Vérification email', defaultChannel: 'in_app', adminOnly: false },
  { type: 'NEW_USER', label: 'Nouveaux utilisateurs', defaultChannel: 'in_app', adminOnly: true },
  { type: 'AUDIT_ALERT', label: 'Alertes audit', defaultChannel: 'in_app', adminOnly: true },
  { type: 'MCP_ACCESS_REQUEST', label: "Demandes d'accès Claude (MCP)", defaultChannel: 'in_app', adminOnly: true },
  { type: 'MCP_ACCESS_DENIED', label: "Tentatives d'accès Claude refusées", defaultChannel: 'in_app', adminOnly: true },
] as const satisfies ReadonlyArray<{ type: string; label: string; defaultChannel: NotificationChannel; adminOnly: boolean }>;

export type NotificationType = (typeof NOTIFICATION_TYPE_REGISTRY)[number]['type'];
export type NotificationPreferences = Record<NotificationType, NotificationChannel>;

export const NOTIFICATION_TYPES = NOTIFICATION_TYPE_REGISTRY.map((t) => t.type) as [NotificationType, ...NotificationType[]];

export const DEFAULT_NOTIFICATION_PREFERENCES = Object.fromEntries(
  NOTIFICATION_TYPE_REGISTRY.map((t) => [t.type, t.defaultChannel]),
) as NotificationPreferences;

/** Types réglables dans le profil : les types réservés aux admins ne sont montrés qu'aux admins */
export function notificationTypesFor(isAdmin: boolean) {
  return NOTIFICATION_TYPE_REGISTRY.filter((t) => isAdmin || !t.adminOnly);
}
