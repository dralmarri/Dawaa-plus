import { store } from './store';
import type { DoseRecord, EmergencyContact } from '@/types';

/**
 * Missed-dose alert for the emergency contact.
 *
 * Nothing is ever sent automatically. When the last two logged doses were
 * both missed, the Home screen shows an alert, and the user can open a ready
 * WhatsApp or SMS message to the contact and press send there themselves.
 */

const HANDLED_KEY = 'dawaa_last_escalation';
const RECENT_MS = 48 * 60 * 60 * 1000;

export interface Escalation {
  key: string;
  medNames: string[];
  records: DoseRecord[];
}

function recordTime(r: DoseRecord): number {
  const [h, m] = (r.scheduledTime || '00:00').split(':').map(Number);
  const d = new Date(`${r.date}T00:00:00`);
  d.setHours(isNaN(h) ? 0 : h, isNaN(m) ? 0 : m, 0, 0);
  return d.getTime();
}

/** Pure check, used by the Home banner and by tests. */
export function findEscalation(
  records: DoseRecord[],
  opts: { enabled: boolean; hasContact: boolean; handledKey?: string | null; now?: Date },
): Escalation | null {
  if (!opts.enabled || !opts.hasContact) return null;
  const logged = records.filter((r) => r.status !== 'pending');
  if (logged.length < 2) return null;

  const sorted = [...logged].sort((a, b) => recordTime(b) - recordTime(a));
  const lastTwo = sorted.slice(0, 2);
  if (!lastTwo.every((r) => r.status === 'missed')) return null;

  const now = (opts.now ?? new Date()).getTime();
  if (now - recordTime(lastTwo[0]) > RECENT_MS) return null;

  const key = lastTwo.map((r) => r.id).sort().join(',');
  if (opts.handledKey && opts.handledKey === key) return null;

  return { key, medNames: [...new Set(lastTwo.map((r) => r.medicationName))], records: lastTwo };
}

/** Current alert from the saved settings and dose log, or null. */
export function currentEscalation(): Escalation | null {
  const settings = store.getSettings();
  let handled: string | null = null;
  try { handled = localStorage.getItem(HANDLED_KEY); } catch { /* ignore */ }
  return findEscalation(store.getDoseRecords() || [], {
    enabled: !!settings.escalationOnMissed,
    hasContact: !!settings.emergencyContact?.phone,
    handledKey: handled,
  });
}

export function markEscalationHandled(key: string) {
  try { localStorage.setItem(HANDLED_KEY, key); } catch { /* ignore */ }
}

export function escalationMessage(contact: EmergencyContact, medNames: string[], userName: string, isArabic: boolean): string {
  const who = userName || (isArabic ? 'المستخدم' : 'The user');
  const meds = medNames.join(isArabic ? '، ' : ', ');
  return isArabic
    ? `⚠️ تنبيه من تطبيق دواء+\n\nالسلام عليكم ${contact.name}،\n${who} فوّت جرعتين متتاليتين من الدواء: ${meds}.\nأرجو التواصل للاطمئنان.`
    : `⚠️ Alert from Dawaa+\n\nHello ${contact.name},\n${who} has missed 2 doses in a row: ${meds}.\nPlease check in.`;
}

/** Link that opens WhatsApp or the SMS app with the message ready; the user sends it. */
export function escalationUrl(contact: EmergencyContact, message: string): string {
  const clean = contact.phone.replace(/[^\d+]/g, '');
  const text = encodeURIComponent(message);
  if (contact.method === 'whatsapp') {
    return `https://wa.me/${clean.replace(/^\+/, '')}?text=${text}`;
  }
  return `sms:${clean}?&body=${text}`;
}
