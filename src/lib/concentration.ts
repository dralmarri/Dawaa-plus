import type { Medication } from "@/types";

/**
 * Medication strength ("concentration") helpers.
 *
 * Stored in the existing free-text `concentration` field as "<number> <unit>",
 * e.g. "500 mg", "0.1 %", "100 IU/ml". Older entries hold only a number,
 * which always meant milligrams, so they still read as mg. No schema change.
 */

export type ConcentrationUnit =
  | "mg" | "mcg" | "g" | "IU"
  | "mg/ml" | "mg/5ml" | "IU/ml"
  | "%"
  | "mcg/dose" | "mg/dose"
  | "mcg/h";

const UNIT_LABELS: Record<ConcentrationUnit, { en: string; ar: string }> = {
  mg: { en: "mg", ar: "ملغ" },
  mcg: { en: "mcg", ar: "ميكروغرام" },
  g: { en: "g", ar: "غرام" },
  IU: { en: "IU", ar: "وحدة دولية" },
  "mg/ml": { en: "mg/ml", ar: "ملغ/مل" },
  "mg/5ml": { en: "mg/5ml", ar: "ملغ/5 مل" },
  "IU/ml": { en: "IU/ml", ar: "وحدة/مل" },
  "%": { en: "%", ar: "%" },
  "mcg/dose": { en: "mcg/dose", ar: "ميكروغرام/بخة" },
  "mg/dose": { en: "mg/dose", ar: "ملغ/بخة" },
  "mcg/h": { en: "mcg/hour", ar: "ميكروغرام/ساعة" },
};

const ALL_UNITS = Object.keys(UNIT_LABELS) as ConcentrationUnit[];

/** Units that make sense for each form; the first one is the default. */
const UNITS_BY_FORM: Record<Medication["form"], ConcentrationUnit[]> = {
  Pills: ["mg", "mcg", "g", "IU"],
  Capsules: ["mg", "mcg", "g", "IU"],
  Effervescent: ["mg", "g", "IU"],
  Lozenge: ["mg", "mcg"],
  Suppository: ["mg", "g"],
  Sachet: ["mg", "g", "IU"],
  Liquid: ["mg/5ml", "mg/ml", "%", "IU/ml"],
  Injection: ["mg/ml", "IU/ml", "mg", "IU", "mcg"],
  Drops: ["%", "mg/ml", "IU/ml"],
  Cream: ["%"],
  Ointment: ["%"],
  Gel: ["%"],
  Inhaler: ["mcg/dose", "mg/dose"],
  Spray: ["mcg/dose", "mg/dose", "%"],
  Patches: ["mcg/h", "mg"],
};

export function unitsForForm(form: Medication["form"]): ConcentrationUnit[] {
  return UNITS_BY_FORM[form] ?? ALL_UNITS;
}

export function unitLabel(unit: string, isArabic: boolean): string {
  const l = UNIT_LABELS[unit as ConcentrationUnit];
  return l ? (isArabic ? l.ar : l.en) : unit;
}

/** Turns Arabic-Indic digits and the Arabic decimal comma into a plain number string. */
export function normalizeNumber(input: string): string {
  return input
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, ".");
}

const NUM = "\\d+(?:\\.\\d+)?";
/** One number, or a combination such as "875/125" (two active ingredients). */
const VALUE_RE = new RegExp(`^${NUM}(?:\\s*/\\s*${NUM})*$`);

/** A valid strength is a positive number or a combination like 875/125, or empty. */
export function isValidConcentrationValue(input: string): boolean {
  const v = normalizeNumber(input);
  if (v === "") return true;
  return VALUE_RE.test(v) && v.split("/").every((n) => Number(n) > 0);
}

function matchUnit(text: string): ConcentrationUnit | undefined {
  const t = text.replace(/\s+/g, "").toLowerCase();
  return ALL_UNITS.find((u) => u.toLowerCase() === t);
}

export interface ParsedConcentration {
  value: string;
  unit: string;
}

export function parseConcentration(stored: string | undefined | null): ParsedConcentration {
  const s = (stored ?? "").trim();
  if (!s) return { value: "", unit: "" };
  const m = normalizeNumber(s).match(new RegExp(`^(${NUM}(?:\\s*/\\s*${NUM})*)\\s*(.*)$`));
  if (!m) return { value: s, unit: "" };
  const value = m[1].replace(/\s+/g, "");
  const rest = m[2].trim();
  if (!rest) return { value, unit: "mg" }; // legacy: number only meant mg
  const unit = matchUnit(rest);
  return unit ? { value, unit } : { value: s, unit: "" }; // unknown text: keep as typed
}

export function serializeConcentration(value: string, unit: string): string | undefined {
  const v = normalizeNumber(value).replace(/\s+/g, "");
  if (!v) return undefined;
  return `${v} ${unit}`;
}

/** "500 mg" / "500 ملغ" / "0.1 %", or "" when there is none. */
export function formatConcentration(stored: string | undefined | null, isArabic: boolean): string {
  const { value, unit } = parseConcentration(stored);
  if (!value) return "";
  if (!unit) return value;
  if (unit === "%") return `${value}%`;
  return `${value} ${unitLabel(unit, isArabic)}`;
}
