import { describe, it, expect } from "vitest";
import {
  formatConcentration, parseConcentration, serializeConcentration,
  isValidConcentrationValue, unitsForForm,
} from "./concentration";

describe("concentration", () => {
  it("reads legacy number-only values as mg", () => {
    expect(parseConcentration("500")).toEqual({ value: "500", unit: "mg" });
    expect(formatConcentration("500", true)).toBe("500 ملغ");
    expect(formatConcentration("500", false)).toBe("500 mg");
  });
  it("round-trips value and unit", () => {
    const s = serializeConcentration("0.1", "%");
    expect(s).toBe("0.1 %");
    expect(parseConcentration(s)).toEqual({ value: "0.1", unit: "%" });
    expect(formatConcentration(s, false)).toBe("0.1%");
    expect(formatConcentration("100 IU/ml", true)).toBe("100 وحدة/مل");
  });
  it("accepts Arabic digits and decimal comma", () => {
    expect(serializeConcentration("٢٥٠", "mg")).toBe("250 mg");
    expect(serializeConcentration("0,5", "%")).toBe("0.5 %");
    expect(isValidConcentrationValue("٠٫٥")).toBe(true);
  });
  it("rejects non-numbers and zero", () => {
    expect(isValidConcentrationValue("abc")).toBe(false);
    expect(isValidConcentrationValue("0")).toBe(false);
    expect(isValidConcentrationValue("")).toBe(true);
  });
  it("keeps free text it cannot read", () => {
    expect(formatConcentration("5 tablets of x", false)).toBe("5 tablets of x");
  });
  it("supports combination strengths like 875/125 mg", () => {
    expect(isValidConcentrationValue("875/125")).toBe(true);
    expect(parseConcentration("875/125 mg")).toEqual({ value: "875/125", unit: "mg" });
    expect(formatConcentration("875 / 125 mg", true)).toBe("875/125 ملغ");
  });
  it("offers % for ointments and mg/5ml first for syrups", () => {
    expect(unitsForForm("Ointment")).toEqual(["%"]);
    expect(unitsForForm("Liquid")[0]).toBe("mg/5ml");
  });
});
