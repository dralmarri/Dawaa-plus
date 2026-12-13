import { describe, it, expect } from "vitest";
import { bpLevel, sugarLevel, toMgdl, formatSugar } from "./health";

describe("bpLevel", () => {
  it("uses the higher of the two numbers", () => {
    expect(bpLevel(115, 75)).toBe("normal");
    expect(bpLevel(125, 75)).toBe("elevated");
    expect(bpLevel(118, 85)).toBe("stage1");
    expect(bpLevel(135, 70)).toBe("stage1");
    expect(bpLevel(145, 70)).toBe("stage2");
    expect(bpLevel(185, 85)).toBe("crisis");
    expect(bpLevel(200, 110)).toBe("crisis");
    expect(bpLevel(150, 125)).toBe("crisis");
    expect(bpLevel(85, 55)).toBe("low");
    expect(bpLevel(150, 55)).toBe("stage2");
  });
});

describe("sugar", () => {
  it("classifies dangerous readings", () => {
    expect(sugarLevel(45, true)).toBe("veryLow");
    expect(sugarLevel(65, true)).toBe("low");
    expect(sugarLevel(110, true)).toBe("normal");
    expect(sugarLevel(150, true)).toBe("high");
    expect(sugarLevel(150, false)).toBe("normal");
    expect(sugarLevel(400, false)).toBe("veryHigh");
  });
  it("converts mmol/L", () => {
    expect(Math.round(toMgdl(5.5, "mmol/L"))).toBe(99);
    expect(formatSugar(99, "mmol/L")).toBe("5.5");
    expect(formatSugar(99, "mg/dL")).toBe("99");
  });
});
