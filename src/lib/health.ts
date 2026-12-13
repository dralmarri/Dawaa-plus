// Shared health classification helpers (blood pressure, blood sugar).
// Kept pure so they can be unit tested.

export type BPLevel = "low" | "normal" | "elevated" | "stage1" | "stage2" | "crisis";

/**
 * Blood pressure category (ACC/AHA 2017). The higher of the two numbers
 * decides the category, so 185/85 is a crisis and 145/70 is stage 2.
 */
export function bpLevel(sys: number, dia: number): BPLevel {
  if (sys > 180 || dia > 120) return "crisis";
  if (sys >= 140 || dia >= 90) return "stage2";
  if (sys >= 130 || dia >= 80) return "stage1";
  if (sys < 90 || dia < 60) return "low";
  if (sys >= 120) return "elevated";
  return "normal";
}

export const BP_LABELS: Record<BPLevel, { ar: string; en: string; color: string; emoji: string }> = {
  low: { ar: "منخفض", en: "Low", color: "text-info", emoji: "🔵" },
  normal: { ar: "طبيعي", en: "Normal", color: "text-success", emoji: "🟢" },
  elevated: { ar: "مرتفع قليلاً", en: "Elevated", color: "text-warning", emoji: "🟡" },
  stage1: { ar: "ضغط مرتفع - مرحلة 1", en: "High - Stage 1", color: "text-warning", emoji: "🟠" },
  stage2: { ar: "ضغط مرتفع - مرحلة 2", en: "High - Stage 2", color: "text-destructive", emoji: "🔴" },
  crisis: { ar: "أزمة ضغط! راجع الطبيب فوراً", en: "Hypertensive crisis!", color: "text-destructive", emoji: "🚨" },
};

/** Plausible ranges for a home blood pressure reading. */
export const BP_LIMITS = {
  systolic: { min: 50, max: 300 },
  diastolic: { min: 30, max: 200 },
  heartRate: { min: 25, max: 250 },
};

// ── Blood sugar ────────────────────────────────────────────────────
export type SugarUnit = "mg/dL" | "mmol/L";
export const MGDL_PER_MMOL = 18.016;

export const toMgdl = (value: number, unit: SugarUnit) =>
  unit === "mmol/L" ? value * MGDL_PER_MMOL : value;

/** Shows a stored mg/dL value in the chosen unit. */
export const formatSugar = (mgdl: number, unit: SugarUnit) =>
  unit === "mmol/L" ? (Math.round((mgdl / MGDL_PER_MMOL) * 10) / 10).toString() : Math.round(mgdl).toString();

const SUGAR_UNIT_KEY = "dawaa_sugar_unit";
export const getSugarUnit = (): SugarUnit => {
  try {
    return localStorage.getItem(SUGAR_UNIT_KEY) === "mmol/L" ? "mmol/L" : "mg/dL";
  } catch {
    return "mg/dL";
  }
};
export const setSugarUnit = (u: SugarUnit) => {
  try { localStorage.setItem(SUGAR_UNIT_KEY, u); } catch { /* ignore */ }
};

export type SugarLevel = "veryLow" | "low" | "normal" | "high" | "veryHigh";

/** Blood sugar level from a mg/dL value (ADA guidance). */
export function sugarLevel(mgdl: number, fastingOrBeforeMeal: boolean): SugarLevel {
  if (mgdl < 54) return "veryLow";
  if (mgdl < 70) return "low";
  if (mgdl >= 300) return "veryHigh";
  if (mgdl > (fastingOrBeforeMeal ? 130 : 180)) return "high";
  return "normal";
}

/** Plausible meter range, in mg/dL. */
export const SUGAR_LIMITS_MGDL = { min: 20, max: 700 };
