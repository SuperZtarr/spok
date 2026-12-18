/* Types notification : Notification (ligne renvoyée par l'API). Types de notification, canaux et préférences par
   défaut : registre constants/notificationTypes.ts (seule source, 2026-12-09). */
import type { NotificationType } from '../constants/notificationTypes.js';

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message?: string | null;
  link?: string | null;
  read: boolean;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}
