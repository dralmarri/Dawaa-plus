/**
 * Reminder lead time: how long before a dose or appointment the reminder fires.
 * Stored as text for compatibility with older app versions:
 *  - medicines (settings.reminderBefore): plain minutes, e.g. "45"
 *  - appointments (appointment.reminderBefore): "At time" | "N minutes" | "1 day"
 */

export const MED_LEAD_MAX = 12 * 60;      // 12 hours
export const APPT_LEAD_MAX = 14 * 24 * 60; // 14 days

export function parseLead(value: string | undefined | null, fallback: number): number {
  const v = (value ?? '').trim();
  if (!v) return fallback;
  if (/^\d+$/.test(v)) return Number(v);
  if (v === 'At time') return 0;
  const m = v.match(/^(\d+)\s*(minute|minutes|hour|hours|day|days)$/i);
  if (!m) return fallback;
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit.startsWith('day')) return n * 1440;
  if (unit.startsWith('hour')) return n * 60;
  return n;
}

export function medLeadToStore(minutes: number): string {
  return String(Math.max(0, Math.min(MED_LEAD_MAX, Math.round(minutes))));
}

export function apptLeadToStore(minutes: number): string {
  const m = Math.max(0, Math.min(APPT_LEAD_MAX, Math.round(minutes)));
  if (m === 0) return 'At time';
  if (m === 1440) return '1 day';
  return `${m} minutes`;
}

function arMinutes(n: number): string {
  if (n === 1) return 'دقيقة';
  if (n === 2) return 'دقيقتين';
  if (n <= 10) return `${n} دقائق`;
  return `${n} دقيقة`;
}
function arHours(n: number): string {
  if (n === 1) return 'ساعة';
  if (n === 2) return 'ساعتين';
  if (n <= 10) return `${n} ساعات`;
  return `${n} ساعة`;
}
function arDays(n: number): string {
  if (n === 1) return 'يوم';
  if (n === 2) return 'يومين';
  if (n <= 10) return `${n} أيام`;
  return `${n} يوماً`;
}

/** Duration in words, e.g. "ساعة و30 دقيقة" / "1 hour 30 minutes". */
export function durationLabel(minutes: number, isArabic: boolean): string {
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  if (isArabic) {
    const parts = [d ? arDays(d) : '', h ? arHours(h) : '', m ? arMinutes(m) : ''].filter(Boolean);
    return parts.join(' و');
  }
  const en = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  return [d ? en(d, 'day') : '', h ? en(h, 'hour') : '', m ? en(m, 'minute') : ''].filter(Boolean).join(' ');
}

/** "في الوقت" / "قبل 45 دقيقة" — for pickers and lists. */
export function leadLabel(minutes: number, isArabic: boolean): string {
  if (minutes <= 0) return isArabic ? 'في الوقت' : 'At the time';
  return isArabic ? `قبل ${durationLabel(minutes, true)}` : `${durationLabel(minutes, false)} before`;
}

/** "الآن" / "بعد 45 دقيقة" — for notification titles. */
export function inLabel(minutes: number, isArabic: boolean): string {
  if (minutes <= 0) return isArabic ? 'الآن' : 'now';
  return isArabic ? `بعد ${durationLabel(minutes, true)}` : `in ${durationLabel(minutes, false)}`;
}
