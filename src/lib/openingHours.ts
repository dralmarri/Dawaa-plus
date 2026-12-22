/**
 * Minimal reader for OpenStreetMap `opening_hours` values.
 *
 * Handles the common forms used for pharmacies: "24/7", day ranges
 * ("Sa-Th 08:00-23:00; Fr 16:00-23:00"), several time ranges per day,
 * ranges past midnight ("09:00-02:00") and "off". Anything it doesn't
 * understand gives "unknown" rather than a guess.
 */

export type OpenState = "open" | "closed" | "unknown";

const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export function isAlwaysOpen(value?: string): boolean {
  if (!value) return false;
  const v = value.trim().toLowerCase();
  return v === "24/7" || /^mo-su 00:00-(24|23:59)(:00)?$/.test(v);
}

function parseDays(spec: string): number[] | null {
  const out = new Set<number>();
  for (const part of spec.split(",")) {
    const p = part.trim();
    if (!p) continue;
    const m = p.match(/^([A-Z][a-z])(?:-([A-Z][a-z]))?$/);
    if (!m) return null;
    const a = DAYS.indexOf(m[1]);
    const b = m[2] ? DAYS.indexOf(m[2]) : a;
    if (a < 0 || b < 0) return null;
    // Ranges can wrap, e.g. "Sa-Th"
    for (let i = a; ; i = (i + 1) % 7) {
      out.add(i);
      if (i === b) break;
    }
  }
  return [...out];
}

function toMinutes(t: string): number | null {
  const m = t.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59) return null;
  return h * 60 + min;
}

interface Interval { day: number; start: number; end: number }

function parseRules(value: string): Interval[] | null {
  const intervals: Interval[] = [];
  const rules = value.split(";").map((r) => r.trim()).filter(Boolean);
  for (const rule of rules) {
    // Public-holiday rules can't be judged without a holiday calendar
    if (/\bPH\b|\bSH\b/.test(rule)) continue;
    const m = rule.match(/^((?:[A-Z][a-z](?:-[A-Z][a-z])?)(?:\s*,\s*[A-Z][a-z](?:-[A-Z][a-z])?)*)?\s*(.*)$/);
    if (!m) return null;
    const days = m[1] ? parseDays(m[1]) : [0, 1, 2, 3, 4, 5, 6];
    if (!days) return null;
    const times = m[2].trim();
    if (times === "off" || times === "closed") {
      // A later "off" removes earlier hours for those days
      for (let i = intervals.length - 1; i >= 0; i--) {
        if (days.includes(intervals[i].day)) intervals.splice(i, 1);
      }
      continue;
    }
    if (!times) return null;
    for (const range of times.split(",")) {
      const [a, b] = range.trim().split("-");
      if (!a || !b) return null;
      const start = toMinutes(a.trim());
      const end = toMinutes(b.trim().replace(/\+$/, ""));
      if (start === null || end === null) return null;
      for (const day of days) intervals.push({ day, start, end });
    }
  }
  return intervals;
}

/** Whether a place is open at `now`, read from its opening_hours tag. */
export function openStateAt(value: string | undefined, now: Date = new Date()): OpenState {
  if (!value) return "unknown";
  if (isAlwaysOpen(value)) return "open";
  let intervals: Interval[] | null;
  try {
    intervals = parseRules(value);
  } catch {
    return "unknown";
  }
  if (!intervals || intervals.length === 0) return "unknown";
  const day = now.getDay();
  const minute = now.getHours() * 60 + now.getMinutes();
  const prevDay = (day + 6) % 7;
  for (const iv of intervals) {
    if (iv.end > iv.start) {
      if (iv.day === day && minute >= iv.start && minute < iv.end) return "open";
    } else {
      // Past midnight: open from start today, or until end if it began yesterday
      if (iv.day === day && minute >= iv.start) return "open";
      if (iv.day === prevDay && minute < iv.end) return "open";
    }
  }
  return "closed";
}
