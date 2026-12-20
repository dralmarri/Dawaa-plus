// Apple Watch electrocardiograms (ECG), read from the Health app on iPhone.
// Read-only: the native EcgPlugin (ios/App/App/EcgPlugin.swift) never writes
// to Health. Android and the web have no ECG source, so everything here
// reports "unavailable" there.

import { Capacitor, registerPlugin } from "@capacitor/core";

export type EcgClassification =
  | "notSet"
  | "sinusRhythm"
  | "atrialFibrillation"
  | "inconclusiveLowHeartRate"
  | "inconclusiveHighHeartRate"
  | "inconclusivePoorReading"
  | "inconclusiveOther"
  | "unrecognized"
  | "unknown";

export interface EcgReading {
  id: string;
  startDate: string; // ISO 8601
  endDate: string;
  classification: EcgClassification;
  symptomsStatus: "notSet" | "none" | "present" | "unknown";
  averageHeartRate?: number; // beats per minute
  samplingFrequency?: number; // Hz
  numberOfVoltageMeasurements: number;
  sourceName?: string;
  /** Lead I–like trace in microvolts, thinned to `voltageHz`. Only on the newest few. */
  voltages?: number[];
  voltageHz?: number;
}

interface EcgPluginApi {
  isAvailable(): Promise<{ available: boolean }>;
  requestAuthorization(): Promise<{ shown: boolean }>;
  getElectrocardiograms(opts: {
    days?: number;
    limit?: number;
    waveforms?: number;
    waveformHz?: number;
  }): Promise<{ readings: EcgReading[] }>;
}

const Ecg = registerPlugin<EcgPluginApi>("Ecg");

/** True only on iPhone, where the Health app can hold Apple Watch ECGs. */
export const ecgSupportedPlatform = () => Capacitor.getPlatform() === "ios";

export async function ecgAvailable(): Promise<boolean> {
  if (!ecgSupportedPlatform()) return false;
  try {
    const { available } = await Ecg.isAvailable();
    return available;
  } catch {
    // An app build without the native plugin.
    return false;
  }
}

/** Asks for read access (iOS shows its sheet only the first time) and reads recent ECGs. */
export async function loadEcgReadings(days = 30, waveforms = 3): Promise<EcgReading[]> {
  if (!ecgSupportedPlatform()) return [];
  await Ecg.requestAuthorization();
  const { readings } = await Ecg.getElectrocardiograms({ days, limit: 50, waveforms, waveformHz: 128 });
  return sortNewestFirst(readings || []);
}

export const sortNewestFirst = (list: EcgReading[]) =>
  [...list].sort((a, b) => b.startDate.localeCompare(a.startDate));

// ── Labels ─────────────────────────────────────────────────────────
export const ECG_LABELS: Record<EcgClassification, { ar: string; en: string; tone: "ok" | "alert" | "neutral" }> = {
  sinusRhythm: { ar: "نظم جيبي (طبيعي)", en: "Sinus rhythm", tone: "ok" },
  atrialFibrillation: { ar: "رجفان أذيني", en: "Atrial fibrillation", tone: "alert" },
  inconclusiveLowHeartRate: { ar: "غير حاسم: نبض منخفض", en: "Inconclusive: low heart rate", tone: "neutral" },
  inconclusiveHighHeartRate: { ar: "غير حاسم: نبض مرتفع", en: "Inconclusive: high heart rate", tone: "neutral" },
  inconclusivePoorReading: { ar: "غير حاسم: تسجيل ضعيف", en: "Inconclusive: poor recording", tone: "neutral" },
  inconclusiveOther: { ar: "غير حاسم", en: "Inconclusive", tone: "neutral" },
  unrecognized: { ar: "غير مصنّف", en: "Unclassified", tone: "neutral" },
  notSet: { ar: "بدون تصنيف", en: "Not classified", tone: "neutral" },
  unknown: { ar: "غير معروف", en: "Unknown", tone: "neutral" },
};

export const ecgLabel = (c: string, isRTL: boolean) => {
  const l = ECG_LABELS[c as EcgClassification] ?? ECG_LABELS.unknown;
  return isRTL ? l.ar : l.en;
};

export const ecgTone = (c: string) => (ECG_LABELS[c as EcgClassification] ?? ECG_LABELS.unknown).tone;

export const symptomsLabel = (s: EcgReading["symptomsStatus"], isRTL: boolean) =>
  s === "present" ? (isRTL ? "مع أعراض" : "Symptoms noted") : s === "none" ? (isRTL ? "بدون أعراض" : "No symptoms") : "—";

/** "yyyy-MM-dd" and "HH:mm" in the phone's own time zone. */
export function ecgLocalDateTime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return { date: iso, time: "" };
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

// ── ECG strip (SVG) ────────────────────────────────────────────────
// Drawn on standard ECG paper: 25 mm/s and 10 mm/mV, so a doctor can read it
// at a glance. `pxPerMm` sets the size; rows split the trace into strips.

export interface EcgStripOptions {
  secondsPerRow?: number; // default 10
  pxPerMm?: number; // default 2.4
  mmPerRowHeight?: number; // default 30 (3 mV of room)
}

export function ecgStripSVG(voltages: number[], hz: number, opts: EcgStripOptions = {}): string {
  if (!voltages?.length || !hz || hz <= 0) return "";
  const secondsPerRow = opts.secondsPerRow ?? 10;
  const pxPerMm = opts.pxPerMm ?? 2.4;
  const rowMm = opts.mmPerRowHeight ?? 30;
  const perRow = Math.max(1, Math.round(secondsPerRow * hz));
  const rows = Math.max(1, Math.ceil(voltages.length / perRow));
  const widthMm = secondsPerRow * 25;
  const w = widthMm * pxPerMm;
  const rowH = rowMm * pxPerMm;
  const h = rows * rowH;

  // Paper grid: thin line every 1 mm, bold every 5 mm.
  const grid: string[] = [];
  for (let mm = 0; mm <= widthMm; mm++) {
    const x = (mm * pxPerMm).toFixed(1);
    grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="${h.toFixed(1)}" stroke="${mm % 5 === 0 ? "#f4a3a3" : "#fbe1e1"}" stroke-width="${mm % 5 === 0 ? 0.8 : 0.4}"/>`);
  }
  const totalMmH = rows * rowMm;
  for (let mm = 0; mm <= totalMmH; mm++) {
    const y = (mm * pxPerMm).toFixed(1);
    grid.push(`<line x1="0" y1="${y}" x2="${w.toFixed(1)}" y2="${y}" stroke="${mm % 5 === 0 ? "#f4a3a3" : "#fbe1e1"}" stroke-width="${mm % 5 === 0 ? 0.8 : 0.4}"/>`);
  }

  const pxPerSample = (25 * pxPerMm) / hz; // 25 mm per second
  const pxPerMicrovolt = (10 * pxPerMm) / 1000; // 10 mm per mV
  const traces: string[] = [];
  for (let r = 0; r < rows; r++) {
    const slice = voltages.slice(r * perRow, (r + 1) * perRow);
    if (!slice.length) continue;
    const baseline = r * rowH + rowH / 2;
    const pts = slice
      .map((v, i) => {
        const y = Math.min(r * rowH + rowH, Math.max(r * rowH, baseline - v * pxPerMicrovolt));
        return `${(i * pxPerSample).toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
    traces.push(`<polyline points="${pts}" fill="none" stroke="#111827" stroke-width="1.1" stroke-linejoin="round"/>`);
  }

  return `<svg width="${w.toFixed(0)}" height="${h.toFixed(0)}" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" xmlns="http://www.w3.org/2000/svg" style="background:#fff;display:block;max-width:100%;height:auto;">${grid.join("")}${traces.join("")}</svg>`;
}
