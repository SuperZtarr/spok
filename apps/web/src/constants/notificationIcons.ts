/* Icône et couleur de chaque type de notification dans la cloche (NotificationBell), seul module web qui les porte
   (2026-12-09). Les types eux-mêmes viennent du registre @spok/shared NOTIFICATION_TYPE_REGISTRY : le Record exige une
   entrée par type, un type ajouté au registre sans icône casse le typecheck. Ne pas recopier ailleurs. */
import { Bell, UserPlus, ClipboardList, MessageSquare, AtSign, Mail, Database, Bot, ShieldAlert, HelpCircle } from 'lucide-react';
import type { NotificationType } from '@spok/shared';

export const NOTIFICATION_ICONS: Record<NotificationType, { icon: typeof Bell; color: string }> = {
  INVITATION: { icon: UserPlus, color: 'text-blue-500' },
  ASSIGNMENT: { icon: ClipboardList, color: 'text-orange-500' },
  CONTRIBUTION: { icon: MessageSquare, color: 'text-green-500' },
  MENTION: { icon: AtSign, color: 'text-purple-500' },
  QUESTION_INVITE: { icon: HelpCircle, color: 'text-sky-500' },
  EMAIL_VERIFICATION: { icon: Mail, color: 'text-amber-500' },
  NEW_USER: { icon: UserPlus, color: 'text-teal-500' },
  AUDIT_ALERT: { icon: Database, color: 'text-orange-500' },
  MCP_ACCESS_REQUEST: { icon: Bot, color: 'text-violet-500' },
  MCP_ACCESS_DENIED: { icon: ShieldAlert, color: 'text-red-500' },
};
