import { describe, it, expect } from "vitest";
import { analyzeValue, formatRange, rangeFor, matchLabTest } from "./lab-references";

describe("lab ranges", () => {
  it("reads mmol/L and µmol/L results correctly", () => {
    expect(analyzeValue("Glucose Fasting", 5.5, { unit: "mmol/L" })?.status).toBe("normal");
    expect(analyzeValue("Glucose Fasting", 5.5)?.status).toBe("low");
    expect(analyzeValue("Creatinine", 90, { unit: "µmol/L" })?.status).toBe("normal");
    expect(analyzeValue("LDL", 2.0, { unit: "mmol/L" })?.status).toBe("normal");
    expect(analyzeValue("HbA1c", 35, { unit: "mmol/mol" })?.status).toBe("normal");
    expect(analyzeValue("HbA1c", 50, { unit: "mmol/mol" })?.status).toBe("high");
  });
  it("has no upper limit for HDL and uses sex ranges", () => {
    expect(analyzeValue("HDL", 75)?.status).toBe("normal");
    expect(formatRange(rangeFor(matchLabTest("HDL")!, "female"))).toBe("≥ 50");
    expect(analyzeValue("Hemoglobin", 12.5, { sex: "male" })?.status).toBe("low");
    expect(analyzeValue("Hemoglobin", 12.5, { sex: "female" })?.status).toBe("normal");
  });
});
