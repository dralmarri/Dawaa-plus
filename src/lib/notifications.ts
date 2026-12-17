import {
  LocalNotifications,
  PermissionStatus,
  type ActionPerformed,
  type LocalNotificationSchema,
  type Schedule,
} from '@capacitor/local-notifications';
import { store } from './store';
import { parseLead, inLabel, MED_LEAD_MAX, APPT_LEAD_MAX } from './reminderLead';
import type { Medication, Appointment } from '@/types';
import { formatConcentration } from "@/lib/concentration";
import { formatTime12, formatDate } from "@/lib/time";
import { formUnit, formatQty, siteLabel, AS_NEEDED, cycleOf, cycleDays, isCycleDay, cycleLabel } from "@/lib/medDisplay";
import { parseISO } from "date-fns";

// ─────────────────────────────────────────────────────────────────────────
// Notification design (Dec 2026 redesign)
//
//  • Daily medications: ONE notification per exact dose time that lists
//    every medication due at that time with its dose (e.g. "Lipitor 20mg —
//    1 pill · after meal"). Buttons: Taken / Snooze 10 min / Skip.
//    If the dose is not logged, a follow-up fires 30 minutes later.
//  • Interval medications (weekly / every 2 weeks / monthly): a heads-up the
//    evening before, a morning heads-up on the day (when the dose is later
//    in the day), the dose reminder itself with buttons, and two follow-ups
//    (+1h, +3h) until it is logged. The next two occurrences are always
//    scheduled so a 2-week injection is never forgotten even if the app is
//    not opened in between.
//  • Every notification belongs to a category (thread) so iOS stacks them
//    neatly: medications, periodic doses, appointments, measurements,
//    supply/expiry alerts.
//  • Medication reminders use the app's own chime (dawaa_chime.wav).
// ─────────────────────────────────────────────────────────────────────────

const MED_SOUND = 'dawaa_chime.wav';
const MED_CHANNEL = 'dawaa-medications';
const GENERAL_CHANNEL = 'dawaa-general';
const SMALL_ICON = 'ic_stat_dawaa';
const HINT_AR = '👆 اضغط مطولاً للتأكيد أو التأجيل';
const HINT_EN = '👆 Long-press to confirm or snooze';

export const ACTION_TYPE_DOSE = 'DAWAA_DOSE';
const ACTION_TYPE_MEASURE = 'DAWAA_MEASURE';
const ACTION_TYPE_APPT = 'DAWAA_APPT';

export const SNOOZE_MINUTES = 10;
const DAILY_FOLLOW_UP_MINUTES = 30;
const INTERVAL_FOLLOW_UPS_MINUTES = [60, 180];
const INTERVAL_EVE_HOUR = 20; // heads-up the evening before, 8 PM
const MORNING_HEADS_UP_HOUR = 9;
// iOS keeps at most 64 pending local notifications per app.
const IOS_PENDING_LIMIT = 60;

const THREAD = {
  daily: 'dawaa-meds',
  interval: 'dawaa-periodic',
  appointments: 'dawaa-appointments',
  measurements: 'dawaa-measurements',
  supply: 'dawaa-supply',
} as const;

export type DoseSlot = { m: string; t: string };
export type NotificationExtra = {
  kind: 'dose' | 'measure' | 'appointment' | 'supply';
  route?: string;
  doses?: DoseSlot[];
  date?: string; // yyyy-MM-dd for one-shot dose notifications
};

let scheduledIds: number[] = [];
let listenersRegistered = false;
let actionTypesLanguage: string | null = null;

export async function requestNotificationPermission(): Promise<boolean> {
  const status: PermissionStatus = await LocalNotifications.requestPermissions();
  return status.display === 'granted';
}

export async function getPermissionStatus(): Promise<string> {
  const status = await LocalNotifications.checkPermissions();
  return status.display;
}

// ── Helpers ──────────────────────────────────────────────────────────────

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addMinutes(d: Date, minutes: number): Date {
  return new Date(d.getTime() + minutes * 60 * 1000);
}

function atTime(date: Date, timeStr: string): Date | null {
  const [h, m] = timeStr.split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return null;
  const d = new Date(date);
  d.setHours(h, m, 0, 0);
  return d;
}

function parseMinutes(reminderBefore: string): number {
  return Math.min(MED_LEAD_MAX, Math.max(0, parseLead(reminderBefore, 5)));
}

function parseApptReminderMinutes(reminderBefore: string): number {
  return Math.min(APPT_LEAD_MAX, Math.max(0, parseLead(reminderBefore, 120)));
}

function getApptOffsetLabel(minutes: number, isArabic: boolean): string {
  return inLabel(minutes, isArabic);
}

/** Stable numeric ID from a key + suffix. */
function stableId(key: string, suffix: string): number {
  let hash = 0;
  const str = key + suffix;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % 1000000 + 10000; // avoid the fixed low ids
}

const FORM_EMOJI: Record<string, string> = {
  Pills: '💊', Capsules: '💊', Liquid: '🥄', Injection: '💉',
  Drops: '💧', Cream: '🧴', Ointment: '🧴', Inhaler: '🌬️', Patches: '🩹',
  Gel: '🧴', Spray: '💨', Suppository: '💊', Sachet: '🥄', Effervescent: '🥤', Lozenge: '🍬',
};

function mealLabel(meal: Medication['mealRelation'], isArabic: boolean): string {
  switch (meal) {
    case 'Before meal': return isArabic ? 'قبل الأكل' : 'before meal';
    case 'After meal': return isArabic ? 'بعد الأكل' : 'after meal';
    case 'With meal': return isArabic ? 'مع الأكل' : 'with meal';
    default: return '';
  }
}

function medName(med: Medication): string {
  // Latin units (mg, %, IU) read the same as on the box in both languages.
  return med.concentration ? `${med.name} ${formatConcentration(med.concentration, false)}` : med.name;
}

/** "1 pill · after meal" */
export function doseDetail(med: Medication, isArabic: boolean): string {
  const qty = med.dosage > 0 ? med.dosage : 1;
  if (isArabic && med.form === 'Pills' && qty === 2) {
    return ['حبتان', siteLabel(med.applicationSite, true), mealLabel(med.mealRelation, true)]
      .filter(Boolean).join(' · ');
  }
  const parts = [`${formatQty(qty)} ${formUnit(med.form, qty, isArabic)}`.trim()];
  const site = siteLabel(med.applicationSite, isArabic);
  if (site) parts.push(site);
  const meal = mealLabel(med.mealRelation, isArabic);
  if (meal) parts.push(meal);
  return parts.join(' · ');
}

function intervalLabel(frequency: string, isArabic: boolean): string {
  switch (frequency) {
    case 'Every week':
    case 'weekly':
      return isArabic ? 'أسبوعية' : 'weekly';
    case 'Every 2 weeks':
    case 'every_two_weeks':
      return isArabic ? 'كل أسبوعين' : 'every 2 weeks';
    case 'Every month':
    case 'monthly':
      return isArabic ? 'شهرية' : 'monthly';
    case 'Specific days':
    case 'specific_days':
      return isArabic ? 'في أيام محددة' : 'on set days';
    default:
      return cycleLabel(frequency, isArabic) ?? (isArabic ? 'مجدولة' : 'scheduled');
  }
}

/** "حقنة" / "injection" for injections, otherwise "جرعة" / "dose". */
function doseNoun(med: Medication, isArabic: boolean): string {
  if (med.form === 'Injection') return isArabic ? 'إبرة' : 'injection';
  return isArabic ? 'جرعة' : 'dose';
}

const DAILY_FREQS = new Set([
  'Once daily', 'Twice daily', 'Three times daily', 'Four times daily', 'Every X hours',
  'once_daily', 'twice_daily', 'three_times_daily', 'four_times_daily', 'every_x_hours', 'daily',
]);

function isTemporaryMedicationExpired(med: Medication, date: Date): boolean {
  if (med.isChronic || !med.durationDays || !med.createdAt) return false;
  const created = new Date(med.createdAt);
  created.setHours(0, 0, 0, 0);
  const end = new Date(created);
  end.setDate(end.getDate() + med.durationDays);
  const target = new Date(date);
  target.setHours(0, 0, 0, 0);
  return target > end;
}

function isMedicationScheduledOnDate(med: Medication, date: Date): boolean {
  if (isTemporaryMedicationExpired(med, date)) return false;
  if (med.frequency === AS_NEEDED) return false;
  if (DAILY_FREQS.has(med.frequency)) return true;
  if (med.frequency === 'Specific days' || med.frequency === 'specific_days') {
    // Older entries saved without days keep their old every-day behaviour.
    return med.daysOfWeek?.length ? med.daysOfWeek.includes(date.getDay()) : true;
  }
  if (!med.startDate) return false;

  const target = new Date(date);
  target.setHours(0, 0, 0, 0);
  // "yyyy-MM-dd" read as a local date, so it doesn't shift a day west of UTC.
  const start = parseISO(med.startDate);
  start.setHours(0, 0, 0, 0);
  if (target < start) return false;

  const cycle = cycleOf(med.frequency);
  return cycle ? isCycleDay(cycle, start, target) : true;
}

function compareTime(a: string, b: string): number {
  const [aH = 0, aM = 0] = a.split(':').map(Number);
  const [bH = 0, bM = 0] = b.split(':').map(Number);
  return (aH * 60 + aM) - (bH * 60 + bM);
}

// Doses the user explicitly skipped from a notification ("date|medId|time").
// Kept separately because an auto-missed dose should still get a follow-up,
// while a skipped one should not.
const SKIPPED_KEY = 'dawaa_skipped_doses_v1';

export function rememberSkippedDose(date: string, medId: string, time: string) {
  try {
    const cutoff = ymd(addMinutes(new Date(), -3 * 24 * 60));
    const list: string[] = JSON.parse(localStorage.getItem(SKIPPED_KEY) || '[]')
      .filter((k: string) => k.slice(0, 10) >= cutoff);
    const key = `${date}|${medId}|${time}`;
    if (!list.includes(key)) list.push(key);
    localStorage.setItem(SKIPPED_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

function getSkippedDoses(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SKIPPED_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

// ── Registration ─────────────────────────────────────────────────────────

async function ensureChannels() {
  try {
    await LocalNotifications.createChannel({
      id: MED_CHANNEL,
      name: 'Medication Reminders',
      description: 'Medication doses, periodic injections and follow-ups',
      importance: 5,
      visibility: 1,
      vibration: true,
      sound: MED_SOUND,
    });
    await LocalNotifications.createChannel({
      id: GENERAL_CHANNEL,
      name: 'Appointments & Health',
      description: 'Appointments, measurements, stock and expiry alerts',
      importance: 4,
      visibility: 1,
      vibration: true,
      sound: 'default',
    });
  } catch {
    // iOS / web: channels not supported
  }
}

async function registerActionTypes(isArabic: boolean) {
  const lang = isArabic ? 'ar' : 'en';
  if (actionTypesLanguage === lang) return;
  try {
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: ACTION_TYPE_DOSE,
          actions: [
            { id: 'taken', title: isArabic ? '✅ تم أخذها' : '✅ Taken', foreground: true },
            { id: 'snooze', title: isArabic ? `⏰ ذكّرني بعد ${SNOOZE_MINUTES} دقائق` : `⏰ Snooze ${SNOOZE_MINUTES} min`, foreground: true },
            { id: 'skip', title: isArabic ? 'تخطي هذه الجرعة' : 'Skip this dose', destructive: true, foreground: true },
          ],
        },
        {
          id: ACTION_TYPE_MEASURE,
          actions: [
            { id: 'open', title: isArabic ? '📝 سجّل القراءة الآن' : '📝 Log reading now', foreground: true },
            { id: 'snooze', title: isArabic ? '⏰ ذكّرني بعد 15 دقيقة' : '⏰ Remind me in 15 min', foreground: true },
          ],
        },
        {
          id: ACTION_TYPE_APPT,
          actions: [
            { id: 'open', title: isArabic ? '📅 عرض الموعد' : '📅 View appointment', foreground: true },
          ],
        },
      ],
    });
    actionTypesLanguage = lang;
  } catch {
    // web: not supported
  }
}

async function registerListeners() {
  if (listenersRegistered) return;
  listenersRegistered = true;
  await ensureChannels();
}

// ── Scheduling ───────────────────────────────────────────────────────────

type Pending = LocalNotificationSchema & { _priority: number; _at?: number };

function base(
  id: number,
  title: string,
  body: string,
  schedule: Schedule,
  opts: {
    thread: string;
    medSound?: boolean;
    actionTypeId?: string;
    extra?: NotificationExtra;
    summary?: string;
    priority: number;
  },
): Pending {
  return {
    id,
    title,
    body,
    largeBody: body,
    schedule,
    sound: opts.medSound ? MED_SOUND : 'default',
    smallIcon: SMALL_ICON,
    channelId: opts.medSound ? MED_CHANNEL : GENERAL_CHANNEL,
    threadIdentifier: opts.thread,
    group: opts.thread,
    summaryArgument: opts.summary,
    actionTypeId: opts.actionTypeId,
    extra: opts.extra,
    _priority: opts.priority,
    _at: schedule.at ? schedule.at.getTime() : undefined,
  };
}

// Re-planning is not safe to run twice at once: each run reads pending
// notifications, cancels them and schedules a fresh set from the store. When
// several doses are logged together (the group "Taken" button), overlapping
// runs could finish out of order, so a run that saw only the first dose as
// taken re-armed the follow-up for the others. Runs are therefore queued: a
// request made while one is in progress triggers exactly one more run after it.
let scheduleRun: Promise<number | undefined> | null = null;
let scheduleAgain = false;

export function scheduleMedicationNotifications(): Promise<number | undefined> {
  if (scheduleRun) {
    scheduleAgain = true;
    return scheduleRun;
  }
  scheduleRun = (async () => {
    try {
      let result: number | undefined;
      let error: unknown = null;
      do {
        scheduleAgain = false;
        try {
          result = await planAllNotifications();
          error = null;
        } catch (e) {
          error = e;
        }
      } while (scheduleAgain);
      if (error) throw error;
      return result;
    } finally {
      scheduleRun = null;
    }
  })();
  return scheduleRun;
}

async function planAllNotifications(): Promise<number | undefined> {
  // Cancel ALL previously scheduled notifications (including stale ones from previous app versions)
  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications && pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map(n => ({ id: n.id })),
      });
    }
  } catch {
    // ignore cancel errors
  }
  scheduledIds = [];

  const status = await LocalNotifications.checkPermissions();
  if (status.display !== 'granted') return;

  const settings = store.getSettings();
  // The "medication reminders" switch only silences medication reminders
  // (doses, low stock, expiry). Measurement and appointment reminders have
  // their own switches and must keep working.
  const medicationRemindersOn = !!settings.notifications;

  const isArabic = settings.language === 'ar';
  await registerActionTypes(isArabic);

  const medications = medicationRemindersOn ? store.getMedications() : [];
  const reminderMinutes = parseMinutes(settings.reminderBefore);
  const now = new Date();
  const todayStr = ymd(now);

  // Doses already handled: taken (any day) or explicitly skipped.
  const handled = new Set<string>();
  try {
    (store.getDoseRecords() || []).forEach((r) => {
      if (r.status === 'taken') handled.add(`${r.date}|${r.medicationId}|${r.scheduledTime}`);
    });
  } catch {
    // ignore
  }
  getSkippedDoses().forEach(k => handled.add(k));
  const isHandled = (date: string, medId: string, time: string) => handled.has(`${date}|${medId}|${time}`);

  const notifications: Pending[] = [];

  // ════════════ 1) Daily medications — grouped by exact dose time ════════════
  const dailyMeds = medications.filter(m => DAILY_FREQS.has(m.frequency) && !isTemporaryMedicationExpired(m, now));
  const byTime = new Map<string, Medication[]>();
  dailyMeds.forEach(med => {
    med.times.forEach(t => {
      if (!atTime(now, t)) return;
      if (!byTime.has(t)) byTime.set(t, []);
      if (!byTime.get(t)!.some(m => m.id === med.id)) byTime.get(t)!.push(med);
    });
  });

  [...byTime.keys()].sort(compareTime).forEach(timeStr => {
    const meds = byTime.get(timeStr)!;
    const doses: DoseSlot[] = meds.map(m => ({ m: m.id, t: timeStr }));
    const timeLabel = formatTime12(timeStr, isArabic);
    const lines = meds.map(m => `${FORM_EMOJI[m.form] || '💊'} ${medName(m)} — ${doseDetail(m, isArabic)}`);
    const single = meds.length === 1 ? meds[0] : null;

    let title: string;
    if (reminderMinutes > 0) {
      title = single
        ? `⏰ ${getApptOffsetLabel(reminderMinutes, isArabic)}: ${medName(single)}`
        : (isArabic ? `⏰ ${getApptOffsetLabel(reminderMinutes, true)}: موعد ${meds.length} أدوية` : `⏰ ${getApptOffsetLabel(reminderMinutes, false)}: ${meds.length} medications due`);
    } else {
      title = single
        ? (isArabic ? `💊 حان وقت ${medName(single)}` : `💊 Time for ${medName(single)}`)
        : (isArabic ? `💊 حان وقت أدويتك (${meds.length})` : `💊 Time for your medications (${meds.length})`);
    }
    const header = isArabic ? `جرعة الساعة ${timeLabel}` : `${timeLabel} dose`;
    const body = single
      ? `${doseDetail(single, isArabic)}\n${header}\n${isArabic ? HINT_AR : HINT_EN}`
      : `${lines.join('\n')}\n${header}\n${isArabic ? HINT_AR : HINT_EN}`;

    const extraFor = (date?: string): NotificationExtra => ({ kind: 'dose', route: '/', doses, date });
    const allTakenToday = doses.every(d => isHandled(todayStr, d.m, d.t));

    const doseAtToday = atTime(now, timeStr)!;
    const notifyToday = addMinutes(doseAtToday, -reminderMinutes);
    const opts = {
      thread: THREAD.daily, medSound: true, actionTypeId: ACTION_TYPE_DOSE,
      extra: extraFor(), summary: isArabic ? 'تذكير دواء' : 'medication reminder', priority: 0,
    };
    const hour = notifyToday.getHours();
    const minute = notifyToday.getMinutes();

    if (allTakenToday && notifyToday.getTime() > now.getTime()) {
      // Already logged before today's reminder. iOS cannot start a calendar
      // repeat "from tomorrow", so repeat weekly on every OTHER weekday and
      // add a one-shot for this weekday next week (re-planned on every app open).
      const todayWeekday = now.getDay() + 1; // Capacitor weekday: 1 = Sunday
      for (let wd = 1; wd <= 7; wd++) {
        if (wd === todayWeekday) continue;
        const wid = stableId('daily', `${timeStr}-wd${wd}`);
        scheduledIds.push(wid);
        notifications.push(base(wid, title, body, { on: { weekday: wd, hour, minute }, allowWhileIdle: true }, opts));
      }
      const nid = stableId('daily', `${timeStr}-next-week`);
      scheduledIds.push(nid);
      notifications.push(base(nid, title, body, { at: addMinutes(notifyToday, 7 * 24 * 60), allowWhileIdle: true }, opts));
    } else {
      const id = stableId('daily', timeStr);
      scheduledIds.push(id);
      // Calendar trigger: fires every day at exactly this time.
      notifications.push(base(id, title, body, { on: { hour, minute }, allowWhileIdle: true }, opts));
    }

    // Follow-up 30 minutes after the dose time if it has not been logged.
    let followDate = new Date(now);
    let followAt = addMinutes(doseAtToday, DAILY_FOLLOW_UP_MINUTES);
    if (allTakenToday || followAt.getTime() <= now.getTime()) {
      followDate = addMinutes(now, 24 * 60);
      followAt = addMinutes(followAt, 24 * 60);
    }
    const followDateStr = ymd(followDate);
    const pendingMeds = meds.filter(m => !isHandled(followDateStr, m.id, timeStr));
    if (pendingMeds.length > 0) {
      const fid = stableId('daily-follow', timeStr);
      scheduledIds.push(fid);
      const names = pendingMeds.map(m => medName(m)).join(isArabic ? '، ' : ', ');
      notifications.push(base(fid,
        isArabic ? `⚠️ لم تسجّل جرعة ${timeLabel} بعد` : `⚠️ ${timeLabel} dose not logged yet`,
        isArabic ? `هل أخذت: ${names}؟\n${HINT_AR}` : `Did you take: ${names}?\n${HINT_EN}`,
        { at: followAt, allowWhileIdle: true },
        {
          thread: THREAD.daily, medSound: true, actionTypeId: ACTION_TYPE_DOSE,
          extra: { kind: 'dose', route: '/', doses: pendingMeds.map(m => ({ m: m.id, t: timeStr })), date: followDateStr },
          priority: 1,
        }));
    }
  });

  // ════════════ 2) Interval medications (weekly / 2 weeks / monthly) ════════════
  const intervalMeds = medications.filter(m => !DAILY_FREQS.has(m.frequency) && m.frequency !== AS_NEEDED);
  intervalMeds.forEach(med => {
    const emoji = FORM_EMOJI[med.form] || '💊';
    const noun = doseNoun(med, isArabic);
    const freq = intervalLabel(med.frequency, isArabic);
    const name = medName(med);
    const detail = doseDetail(med, isArabic);

    med.times.forEach(timeStr => {
      // Next two occurrences (skip today's if already logged).
      const occurrences: Date[] = [];
      const cursor = new Date(now);
      cursor.setHours(0, 0, 0, 0);
      for (let i = 0; i <= 400 && occurrences.length < 2; i++) {
        if (isMedicationScheduledOnDate(med, cursor)) {
          const dStr = ymd(cursor);
          const doseAt = atTime(cursor, timeStr);
          const lastFollow = doseAt ? addMinutes(doseAt, INTERVAL_FOLLOW_UPS_MINUTES[INTERVAL_FOLLOW_UPS_MINUTES.length - 1]) : null;
          if (doseAt && !isHandled(dStr, med.id, timeStr) && lastFollow!.getTime() > now.getTime()) {
            occurrences.push(new Date(cursor));
          }
        }
        cursor.setDate(cursor.getDate() + 1);
      }

      occurrences.forEach((day, occIdx) => {
        const dStr = ymd(day);
        const doseAt = atTime(day, timeStr)!;
        const timeLabel = formatTime12(timeStr, isArabic);
        const extra: NotificationExtra = { kind: 'dose', route: '/', doses: [{ m: med.id, t: timeStr }], date: dStr };
        const key = `${med.id}|${timeStr}|${dStr}`;
        const push = (suffix: string, at: Date, title: string, body: string, withActions: boolean, priority: number) => {
          if (at.getTime() <= now.getTime()) return;
          const id = stableId(key, suffix);
          scheduledIds.push(id);
          notifications.push(base(id, title, body, { at, allowWhileIdle: true }, {
            thread: THREAD.interval, medSound: true,
            actionTypeId: withActions ? ACTION_TYPE_DOSE : undefined,
            extra, summary: isArabic ? 'جرعة دورية' : 'periodic dose', priority,
          }));
        };

        // a) Evening before (8 PM)
        const eve = new Date(day);
        eve.setDate(eve.getDate() - 1);
        eve.setHours(INTERVAL_EVE_HOUR, 0, 0, 0);
        push('eve', eve,
          isArabic ? `📅 غداً موعد ${noun} ${name}` : `📅 Tomorrow: ${name} ${noun}`,
          isArabic
            ? `${emoji} ${noun} ${freq} — ${detail}\nغداً الساعة ${timeLabel}. جهّزها من الآن حتى لا تنساها.`
            : `${emoji} ${freq} ${noun} — ${detail}\nTomorrow at ${timeLabel}. Get it ready now so you don't forget.`,
          false, 2 + occIdx);

        // b) Morning of the day, if the dose is later in the day
        if (doseAt.getHours() >= MORNING_HEADS_UP_HOUR + 2) {
          const morning = new Date(day);
          morning.setHours(MORNING_HEADS_UP_HOUR, 0, 0, 0);
          push('morning', morning,
            isArabic ? `📌 اليوم موعد ${noun} ${name}` : `📌 Today: ${name} ${noun}`,
            isArabic
              ? `${emoji} ${noun} ${freq} — الساعة ${timeLabel}\n${detail}`
              : `${emoji} ${freq} ${noun} — at ${timeLabel}\n${detail}`,
            false, 2 + occIdx);
        }

        // c) The dose itself
        push('dose', addMinutes(doseAt, -reminderMinutes),
          isArabic ? `${emoji} الآن: ${noun} ${name}` : `${emoji} Now: ${name} ${noun}`,
          isArabic
            ? `${noun} ${freq} — ${detail}\nالموعد ${timeLabel}\n${HINT_AR}`
            : `${freq} ${noun} — ${detail}\nDue at ${timeLabel}\n${HINT_EN}`,
          true, 1 + occIdx);

        // d) Follow-ups until it is logged
        INTERVAL_FOLLOW_UPS_MINUTES.forEach((mins, i) => {
          push(`follow-${i}`, addMinutes(doseAt, mins),
            isArabic ? `⚠️ لم تسجّل ${noun} ${name} اليوم` : `⚠️ ${name} ${noun} not logged today`,
            isArabic
              ? `كان موعدها الساعة ${timeLabel} (${noun} ${freq}).\n${HINT_AR}`
              : `It was due at ${timeLabel} (${freq} ${noun}).\n${HINT_EN}`,
            true, 2 + occIdx);
        });
      });
    });
  });

  // ════════════ 3) Measurements (blood pressure / blood sugar) ════════════
  const measurement = (
    enabled: boolean | undefined,
    custom: string[] | undefined,
    defaults: string[],
    keyPrefix: string,
    route: string,
    titleAr: string, titleEn: string,
    bodyAr: string, bodyEn: string,
  ) => {
    if (!enabled) return;
    const times = custom && custom.length > 0 ? custom : defaults;
    times.forEach((t) => {
      const [h, m] = t.split(':').map(Number);
      if (isNaN(h) || isNaN(m)) return;
      const id = stableId(keyPrefix, t);
      scheduledIds.push(id);
      const timeLabel = formatTime12(t, isArabic);
      notifications.push(base(id,
        isArabic ? titleAr : titleEn,
        isArabic ? `${bodyAr}\nموعد القياس ${timeLabel}` : `${bodyEn}\nScheduled for ${timeLabel}`,
        { on: { hour: h, minute: m }, allowWhileIdle: true },
        {
          thread: THREAD.measurements, actionTypeId: ACTION_TYPE_MEASURE,
          extra: { kind: 'measure', route }, priority: 3,
        }));
    });
  };

  measurement(settings.bpReminders, settings.bpCustomTimes, ['10:00', '21:00'], 'bp-time', '/blood-pressure',
    '🩺 وقت قياس ضغط الدم', '🩺 Time to check your blood pressure',
    'اجلس مرتاحاً 5 دقائق ثم قِس الضغط وسجّل القراءة.',
    'Sit and rest for 5 minutes, then measure and log your reading.');

  measurement(settings.bloodSugarReminders, settings.bloodSugarCustomTimes, ['08:00', '21:00'], 'bs-time', '/blood-sugar',
    '🩸 وقت قياس السكر', '🩸 Time to check your blood sugar',
    'قِس مستوى السكر وسجّل القراءة لمتابعة معدلاتك.',
    'Measure your blood sugar and log it to track your trends.');

  // ════════════ 4) Low stock (≤20% of a 2-month supply) — daily 9 AM ════════════
  const lowStockMeds = medications.filter(med => {
    const timesPerDay = med.times.length || 1;
    let twoMonthSupply: number;
    const cycle = cycleOf(med.frequency);
    if (cycle) twoMonthSupply = timesPerDay * Math.max(1, 60 / cycleDays(cycle));
    else if (med.frequency === 'Specific days') twoMonthSupply = timesPerDay * (med.daysOfWeek?.length || 7) * 9;
    else twoMonthSupply = timesPerDay * 60;
    twoMonthSupply *= med.dosage > 0 ? med.dosage : 1;
    return med.stock > 0 && (med.stock / twoMonthSupply) <= 0.2;
  });

  if (lowStockMeds.length > 0) {
    const stockId = 9999;
    scheduledIds.push(stockId);
    const lines = lowStockMeds.map(m =>
      `• ${medName(m)} — ${isArabic ? 'متبقي' : 'left'} ${formatQty(m.stock)} ${formUnit(m.form, m.stock, isArabic)}`);
    notifications.push(base(stockId,
      isArabic
        ? (lowStockMeds.length === 1 ? `📦 ${medName(lowStockMeds[0])} قارب على النفاد` : `📦 ${lowStockMeds.length} أدوية قاربت على النفاد`)
        : (lowStockMeds.length === 1 ? `📦 ${medName(lowStockMeds[0])} is running low` : `📦 ${lowStockMeds.length} medications running low`),
      `${lines.join('\n')}\n${isArabic ? 'اطلب إعادة الصرف قبل أن ينفد.' : 'Refill before you run out.'}`,
      { on: { hour: 9, minute: 0 }, allowWhileIdle: true },
      { thread: THREAD.supply, extra: { kind: 'supply', route: '/medications' }, priority: 4 }));
  }

  // ════════════ 5) Expiry (≤30 days / expired) — daily 9:05 AM ════════════
  const today0 = new Date(); today0.setHours(0, 0, 0, 0);
  const expiryInfo = medications
    .filter(med => !!med.expiryDate)
    .map(med => {
      const exp = new Date(med.expiryDate!);
      exp.setHours(0, 0, 0, 0);
      return { med, days: Math.floor((exp.getTime() - today0.getTime()) / 86400000) };
    })
    .filter(x => x.days <= 30)
    .sort((a, b) => a.days - b.days);

  if (expiryInfo.length > 0) {
    const expId = 9998;
    scheduledIds.push(expId);
    const lines = expiryInfo.map(({ med, days }) => {
      const when = days < 0
        ? (isArabic ? 'منتهي الصلاحية' : 'expired')
        : days === 0
          ? (isArabic ? 'ينتهي اليوم' : 'expires today')
          : (isArabic ? `ينتهي بعد ${days} يوم` : `expires in ${days} days`);
      return `• ${medName(med)} — ${when}`;
    });
    const anyExpired = expiryInfo.some(x => x.days < 0);
    notifications.push(base(expId,
      isArabic
        ? (anyExpired ? '⛔ لديك دواء منتهي الصلاحية' : '⏳ دواء قارب على انتهاء الصلاحية')
        : (anyExpired ? '⛔ You have an expired medication' : '⏳ Medication expiring soon'),
      `${lines.join('\n')}${anyExpired ? (isArabic ? '\nلا تستخدم الدواء المنتهي واستبدله.' : '\nDo not use expired medicine — replace it.') : ''}`,
      { on: { hour: 9, minute: 5 }, allowWhileIdle: true },
      { thread: THREAD.supply, extra: { kind: 'supply', route: '/medications' }, priority: 4 }));
  }

  // ════════════ 6) Appointments ════════════
  const appointments: Appointment[] = store.getAppointments() || [];
  appointments.filter(a => !a.completed).forEach((appt) => {
    const [aH, aM] = appt.time.split(':').map(Number);
    if (isNaN(aH) || isNaN(aM)) return;
    const apptDate = new Date(appt.date);
    apptDate.setHours(aH, aM, 0, 0);
    if (isNaN(apptDate.getTime()) || apptDate.getTime() <= now.getTime()) return;

    const timeLabel = formatTime12(appt.time, isArabic);
    const who = appt.doctorName ? (isArabic ? `د. ${appt.doctorName}` : `Dr. ${appt.doctorName}`) : '';
    const what = [appt.specialty, who].filter(Boolean).join(' — ');
    const where = appt.location ? `\n📍 ${appt.location}` : '';
    const notes = appt.notes ? `\n📝 ${appt.notes}` : '';
    const extra: NotificationExtra = { kind: 'appointment', route: '/appointments' };
    const push = (suffix: string, at: Date, title: string, body: string, priority: number) => {
      if (at.getTime() <= now.getTime()) return;
      const id = stableId(appt.id, suffix);
      scheduledIds.push(id);
      notifications.push(base(id, title, body, { at, allowWhileIdle: true }, {
        thread: THREAD.appointments, actionTypeId: ACTION_TYPE_APPT, extra,
        summary: isArabic ? 'موعد' : 'appointment', priority,
      }));
    };

    // a) Evening before, 8 PM
    const dayBefore = new Date(apptDate);
    dayBefore.setDate(dayBefore.getDate() - 1);
    dayBefore.setHours(20, 0, 0, 0);
    push('day-before', dayBefore,
      isArabic ? `📅 غداً: موعد ${appt.specialty}` : `📅 Tomorrow: ${appt.specialty} appointment`,
      isArabic
        ? `${what}\n🕒 غداً الساعة ${timeLabel}${where}${notes}`
        : `${what}\n🕒 Tomorrow at ${timeLabel}${where}${notes}`,
      3);

    // b) Morning of the day, for appointments after 11 AM
    if (aH >= 11) {
      const morning = new Date(apptDate);
      morning.setHours(8, 0, 0, 0);
      push('morning', morning,
        isArabic ? `📌 اليوم: موعد ${appt.specialty} الساعة ${timeLabel}` : `📌 Today: ${appt.specialty} at ${timeLabel}`,
        `${what}${where}${notes}`,
        3);
    }

    // c) User-chosen reminder (presets or any custom lead time)
    const chosenMinutes = parseApptReminderMinutes(appt.reminderBefore || '120 minutes');
    if (chosenMinutes !== 1440) {
      const offsetLabel = getApptOffsetLabel(chosenMinutes, isArabic);
      const dayLabel = chosenMinutes >= 12 * 60 ? `${formatDate(apptDate, 'EEEE d MMMM', isArabic)} ` : '';
      push('chosen-before', addMinutes(apptDate, -chosenMinutes),
        chosenMinutes === 0
          ? (isArabic ? `🏥 حان موعد ${appt.specialty} الآن` : `🏥 ${appt.specialty} appointment now`)
          : (isArabic ? `🏥 موعد ${appt.specialty} ${offsetLabel}` : `🏥 ${appt.specialty} appointment ${offsetLabel}`),
        isArabic
          ? `${what}\n🕒 ${dayLabel}الساعة ${timeLabel}${where}`
          : `${what}\n🕒 ${dayLabel}at ${timeLabel}${where}`,
        2);
    }
  });

  // ── Respect the iOS pending-notification limit: keep repeating reminders and
  //    the soonest / most important one-shots.
  let finalList = notifications;
  if (finalList.length > IOS_PENDING_LIMIT) {
    finalList = [...notifications]
      .sort((a, b) => (a._at ?? 0) - (b._at ?? 0) || a._priority - b._priority)
      .slice(0, IOS_PENDING_LIMIT);
  }

  if (finalList.length > 0) {
    const clean = finalList.map(({ _priority, _at, ...n }) => n);
    await LocalNotifications.schedule({ notifications: clean });
  }

  return finalList.length;
}

/** One-shot copy of a notification, `minutes` from now (used by Snooze). */
export async function snoozeNotification(n: LocalNotificationSchema, minutes: number) {
  const settings = store.getSettings();
  const isArabic = settings.language === 'ar';
  const at = addMinutes(new Date(), minutes);
  const extra = n.extra as NotificationExtra | undefined;
  const title = n.title.startsWith('⏰')
    ? n.title
    : `⏰ ${isArabic ? 'تذكير مؤجل' : 'Snoozed'}: ${n.title.replace(/^\S+\s/, '')}`;
  const isMed = extra?.kind === 'dose';
  await LocalNotifications.schedule({
    notifications: [{
      id: stableId(String(n.id), `snooze-${at.getTime()}`),
      title,
      body: n.body,
      largeBody: n.body,
      schedule: { at, allowWhileIdle: true },
      sound: isMed ? MED_SOUND : 'default',
      smallIcon: SMALL_ICON,
      channelId: isMed ? MED_CHANNEL : GENERAL_CHANNEL,
      threadIdentifier: n.threadIdentifier,
      group: n.group,
      actionTypeId: n.actionTypeId,
      extra: isMed && extra && !extra.date ? { ...extra, date: ymd(new Date()) } : extra,
    }],
  });
}

/**
 * Clear dose reminders already showing in the notification centre once every
 * dose they ask about is logged (taken or skipped), so the user is not left
 * with an earlier reminder, a snoozed copy or a follow-up for doses they have
 * just confirmed with the group button.
 */
export async function removeDeliveredHandledDoseNotifications(alsoIds: number[] = []) {
  try {
    const handled = new Set<string>();
    (store.getDoseRecords() || []).forEach((r) => {
      if (r.status === 'taken') handled.add(`${r.date}|${r.medicationId}|${r.scheduledTime}`);
    });
    getSkippedDoses().forEach(k => handled.add(k));
    const today = ymd(new Date());

    const { notifications } = await LocalNotifications.getDeliveredNotifications();
    const toRemove = (notifications || []).filter((n) => {
      if (alsoIds.includes(n.id)) return true;
      const extra = (n.extra || {}) as NotificationExtra;
      if (extra.kind !== 'dose' || !extra.doses?.length) return false;
      const date = extra.date || today;
      return extra.doses.every(d => handled.has(`${date}|${d.m}|${d.t}`));
    });
    if (toRemove.length > 0) {
      await LocalNotifications.removeDeliveredNotifications({ notifications: toRemove });
    }
  } catch {
    // web / not supported
  }
}

let actionHandler: ((a: ActionPerformed) => void) | null = null;
let actionListenerAdded = false;

/**
 * Register the handler for notification taps / buttons. Call once, as early as
 * possible, so a cold launch from a notification button is not lost (the
 * native plugin retains the event until a listener is attached).
 */
export async function registerNotificationActionHandler(handler: (a: ActionPerformed) => void) {
  actionHandler = handler;
  if (actionListenerAdded) return;
  actionListenerAdded = true;
  try {
    await LocalNotifications.addListener('localNotificationActionPerformed', (a) => {
      actionHandler?.(a);
    });
  } catch {
    // web
  }
}

export async function startNotificationLoop() {
  await registerListeners();
  await scheduleMedicationNotifications();
}

/** Re-plan reminders after a dose was logged (removes today's follow-ups). */
export async function cancelDoseNotification(_medicationId: string, _timeStr: string) {
  try {
    await scheduleMedicationNotifications();
  } catch {
    // ignore
  }
}

/**
 * Remove reminders for a deleted medication by re-planning everything from
 * the current medication list.
 */
export async function cancelMedicationNotifications(_medicationId: string, _times: string[]) {
  try {
    await scheduleMedicationNotifications();
  } catch {
    // ignore
  }
}

export async function rescheduleAllNotifications() {
  await scheduleMedicationNotifications();
}
