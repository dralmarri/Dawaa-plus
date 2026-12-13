import type { ApplicationSite, Medication } from "@/types";

/** 0.5 → "½", 1.5 → "1½", 0.25 → "¼", 2 → "2". */
export function formatQty(n: number): string {
  if (!Number.isFinite(n)) return "";
  const whole = Math.floor(n + 1e-9);
  const frac = Math.round((n - whole) * 100) / 100;
  const fracSym: Record<number, string> = { 0.25: "¼", 0.5: "½", 0.75: "¾" };
  if (frac === 0) return String(whole);
  if (fracSym[frac]) return whole ? `${whole}${fracSym[frac]}` : fracSym[frac];
  return String(Math.round(n * 100) / 100);
}

/** Unit word for a dose of `qty` of this form, e.g. "حبة" / "pills". */
export function formUnit(form: string, qty: number, isArabic: boolean): string {
  const many = qty > 1;
  if (isArabic) {
    switch (form) {
      case 'Pills': return qty === 2 ? 'حبتان' : many ? 'حبات' : 'حبة';
      case 'Capsules': return many ? 'كبسولات' : 'كبسولة';
      case 'Liquid': return 'مل';
      case 'Injection': return many ? 'إبر' : 'إبرة';
      case 'Drops': return many ? 'قطرات' : 'قطرة';
      case 'Cream': return 'دهان';
      case 'Ointment': return 'دهان';
      case 'Inhaler': return many ? 'بخات' : 'بخة';
      case 'Patches': return many ? 'لصقات' : 'لصقة';
      case 'Gel': return 'دهان';
      case 'Spray': return many ? 'بخات' : 'بخة';
      case 'Suppository': return many ? 'تحاميل' : 'تحميلة';
      case 'Sachet': return many ? 'أكياس' : 'كيس';
      case 'Effervescent': return many ? 'أقراص' : 'قرص';
      case 'Lozenge': return many ? 'أقراص' : 'قرص';
      default: return '';
    }
  }
  switch (form) {
    case 'Pills': return many ? 'pills' : 'pill';
    case 'Capsules': return many ? 'capsules' : 'capsule';
    case 'Liquid': return 'ml';
    case 'Injection': return many ? 'injections' : 'injection';
    case 'Drops': return many ? 'drops' : 'drop';
    case 'Cream': return 'application';
    case 'Ointment': return 'application';
    case 'Inhaler': return many ? 'puffs' : 'puff';
    case 'Patches': return many ? 'patches' : 'patch';
    case 'Gel': return 'application';
    case 'Spray': return many ? 'sprays' : 'spray';
    case 'Suppository': return many ? 'suppositories' : 'suppository';
    case 'Sachet': return many ? 'sachets' : 'sachet';
    case 'Effervescent': return many ? 'tablets' : 'tablet';
    case 'Lozenge': return many ? 'lozenges' : 'lozenge';
    default: return '';
  }
}

/** "½ حبة" / "2 pills". "حبتان" stands alone in Arabic. */
export function doseAmount(med: Pick<Medication, "dosage" | "form">, isArabic: boolean): string {
  const qty = med.dosage > 0 ? med.dosage : 1;
  const unit = formUnit(med.form, qty, isArabic);
  if (isArabic && med.form === 'Pills' && qty === 2) return unit;
  return `${formatQty(qty)} ${unit}`.trim();
}

// ── Where it is used ──────────────────────────────────────────────
const SITE_LABELS: Record<ApplicationSite, { en: string; ar: string }> = {
  'Right eye': { en: 'Right eye', ar: 'العين اليمنى' },
  'Left eye': { en: 'Left eye', ar: 'العين اليسرى' },
  'Both eyes': { en: 'Both eyes', ar: 'العينان' },
  'Right ear': { en: 'Right ear', ar: 'الأذن اليمنى' },
  'Left ear': { en: 'Left ear', ar: 'الأذن اليسرى' },
  'Both ears': { en: 'Both ears', ar: 'الأذنان' },
  'Nose': { en: 'Nose', ar: 'الأنف' },
  'Mouth': { en: 'Mouth', ar: 'الفم' },
  'Skin': { en: 'Skin', ar: 'الجلد' },
};

const EYE_EAR: ApplicationSite[] = ['Right eye', 'Left eye', 'Both eyes', 'Right ear', 'Left ear', 'Both ears', 'Nose'];
const SITES_BY_FORM: Partial<Record<Medication["form"], ApplicationSite[]>> = {
  Drops: EYE_EAR,
  Ointment: ['Right eye', 'Left eye', 'Both eyes', 'Skin', 'Nose'],
  Cream: ['Skin'],
  Gel: ['Skin', 'Mouth', 'Right eye', 'Left eye', 'Both eyes'],
  Spray: ['Nose', 'Mouth', 'Skin'],
};

export function sitesForForm(form: Medication["form"]): ApplicationSite[] {
  return SITES_BY_FORM[form] ?? [];
}

export function siteLabel(site: string | undefined, isArabic: boolean): string {
  if (!site) return '';
  const l = SITE_LABELS[site as ApplicationSite];
  return l ? (isArabic ? l.ar : l.en) : site;
}

// ── Schedules ─────────────────────────────────────────────────────
export const AS_NEEDED = 'As needed';

export const WEEKDAYS: { day: number; en: string; ar: string }[] = [
  { day: 0, en: 'Sun', ar: 'أحد' },
  { day: 1, en: 'Mon', ar: 'اثنين' },
  { day: 2, en: 'Tue', ar: 'ثلاثاء' },
  { day: 3, en: 'Wed', ar: 'أربعاء' },
  { day: 4, en: 'Thu', ar: 'خميس' },
  { day: 5, en: 'Fri', ar: 'جمعة' },
  { day: 6, en: 'Sat', ar: 'سبت' },
];

export function weekdaysLabel(days: number[] | undefined, isArabic: boolean): string {
  if (!days?.length) return '';
  return [...days].sort((a, b) => a - b)
    .map((d) => WEEKDAYS.find((w) => w.day === d)?.[isArabic ? 'ar' : 'en'] ?? '')
    .filter(Boolean)
    .join(isArabic ? '، ' : ', ');
}

export const INTERVAL_HOURS = [2, 3, 4, 6, 8, 12] as const;

const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
const toHHMM = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** First dose 08:00 every 8 h → ["08:00", "16:00", "00:00"]. */
export function buildIntervalTimes(firstTime: string, everyHours: number): string[] {
  const start = toMin(firstTime || '08:00');
  const count = Math.max(1, Math.floor(24 / everyHours));
  return Array.from({ length: count }, (_, i) => toHHMM(start + i * everyHours * 60));
}

/** Reads the interval back from saved times; falls back to 8 h. */
export function deriveIntervalHours(times: string[]): number {
  if (times.length < 2) return 8;
  const diff = ((toMin(times[1]) - toMin(times[0])) + 1440) % 1440;
  const h = diff / 60;
  return (INTERVAL_HOURS as readonly number[]).includes(h) ? h : 8;
}

// ── Repeating cycles (every N days / weeks / months) ────────────────
export type Cycle = { days: number } | { months: number };

/** Frequencies with a cycle longer than a day, and the "Every N days" one. */
export const CYCLE_FREQUENCIES = ["Every week", "Every 2 weeks", "Every month", "Every 3 months", "Every 6 months", "Every N days"];
export const EVERY_N_DAYS = "Every N days";

/** "Every 10 days" ↔ 10. */
export const everyNDays = (n: number) => `Every ${n} days`;
export const parseEveryNDays = (frequency: string): number | null => {
  const m = /^Every (\d+) days$/.exec(frequency);
  return m ? Number(m[1]) : null;
};

export function cycleOf(frequency: string): Cycle | null {
  switch (frequency) {
    case "Every week": case "weekly": return { days: 7 };
    case "Every 2 weeks": case "every_two_weeks": return { days: 14 };
    case "Every month": case "monthly": return { months: 1 };
    case "Every 3 months": return { months: 3 };
    case "Every 6 months": return { months: 6 };
  }
  const n = parseEveryNDays(frequency);
  return n && n > 0 ? { days: n } : null;
}

/** Average length of one cycle in days. */
export const cycleDays = (c: Cycle) => ("days" in c ? c.days : c.months * 30.44);

/** True when `target` is a dose day of a cycle that began on `start`. */
export function isCycleDay(c: Cycle, start: Date, target: Date): boolean {
  const s = new Date(start); s.setHours(0, 0, 0, 0);
  const t = new Date(target); t.setHours(0, 0, 0, 0);
  if (t < s) return false;
  if ("days" in c) {
    const diff = Math.round((t.getTime() - s.getTime()) / 86400000);
    return diff % c.days === 0;
  }
  const months = (t.getFullYear() - s.getFullYear()) * 12 + (t.getMonth() - s.getMonth());
  if (months % c.months !== 0) return false;
  // A start on the 31st falls on the last day of shorter months.
  const lastDay = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return t.getDate() === Math.min(s.getDate(), lastDay);
}

/** Next dose day on or after `from`. */
export function nextCycleDay(c: Cycle, start: Date, from: Date): Date {
  const f = new Date(from); f.setHours(0, 0, 0, 0);
  const s = new Date(start); s.setHours(0, 0, 0, 0);
  if (f <= s) return s;
  if ("days" in c) {
    const diff = Math.round((f.getTime() - s.getTime()) / 86400000);
    const steps = Math.ceil(diff / c.days);
    return new Date(s.getFullYear(), s.getMonth(), s.getDate() + steps * c.days);
  }
  for (let k = 0; k < 2000; k += c.months) {
    const y = s.getFullYear();
    const m = s.getMonth() + k;
    const lastDay = new Date(y, m + 1, 0).getDate();
    const d = new Date(y, m, Math.min(s.getDate(), lastDay));
    if (d >= f) return d;
  }
  return f;
}

/** Arabic or English label for a cycle frequency, or null. */
export function cycleLabel(frequency: string, isArabic: boolean): string | null {
  const n = parseEveryNDays(frequency);
  if (n) {
    if (!isArabic) return `Every ${n} days`;
    if (n === 2) return "كل يومين";
    return n <= 10 ? `كل ${n} أيام` : `كل ${n} يوماً`;
  }
  switch (frequency) {
    case "Every 3 months": return isArabic ? "كل 3 أشهر" : "Every 3 months";
    case "Every 6 months": return isArabic ? "كل 6 أشهر" : "Every 6 months";
  }
  return null;
}
