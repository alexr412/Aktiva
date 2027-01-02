import type { Timestamp } from 'firebase/firestore';
import { detectDevice, type DeviceInfo } from '@/lib/device-detection';

export const SUPPORT_CATEGORIES = {
  bug: 'Fehler',
  feedback: 'Feedback & Ideen',
  account: 'Konto & Profil',
  safety: 'Sicherheit & Missbrauch',
  other: 'Sonstiges',
} as const;

export const SUPPORT_STATUSES = {
  open: 'Offen',
  in_progress: 'In Bearbeitung',
  resolved: 'Gelöst',
  closed: 'Geschlossen',
} as const;

export const ACTIVE_SUPPORT_STATUSES = ['open', 'in_progress'] as const;

export type SupportCategory = keyof typeof SUPPORT_CATEGORIES;
export type SupportStatus = keyof typeof SUPPORT_STATUSES;
export type SupportPlatform = 'android' | 'ios' | 'web';
export type SupportConfirmationEmail = 'sent' | 'unavailable' | 'unverified';

export interface SupportTicket {
  id: string;
  userId: string;
  category: SupportCategory;
  subject: string;
  message: string;
  status: SupportStatus;
  createdAt: Timestamp | null;
  platform?: SupportPlatform;
  appVersion?: string;
}

export function getSupportPlatform(device: Pick<DeviceInfo, 'isAndroid' | 'isIOS'> = detectDevice()): SupportPlatform {
  if (device.isAndroid) return 'android';
  if (device.isIOS) return 'ios';
  return 'web';
}

export function formatSupportTicketNumber(ticketId: string): string {
  return /^\d{8}$/.test(ticketId) ? `#${ticketId}` : ticketId;
}
