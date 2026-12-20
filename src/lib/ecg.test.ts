import { describe, it, expect, vi } from "vitest";

vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android" },
  registerPlugin: () => ({}),
}));

import {
  ecgLabel,
  ecgTone,
  ecgLocalDateTime,
  ecgStripSVG,
  sortNewestFirst,
  ecgSupportedPlatform,
  ecgAvailable,
  loadEcgReadings,
  type EcgReading,
} from "./ecg";

describe("ECG labels", () => {
  it("names every Apple classification in Arabic and English", () => {
    expect(ecgLabel("sinusRhythm", true)).toContain("نظم جيبي");
    expect(ecgLabel("atrialFibrillation", true)).toBe("رجفان أذيني");
    expect(ecgLabel("atrialFibrillation", false)).toBe("Atrial fibrillation");
    expect(ecgLabel("inconclusivePoorReading", false)).toContain("poor");
    expect(ecgLabel("somethingNew", false)).toBe("Unknown");
  });

  it("marks atrial fibrillation as an alert and sinus rhythm as ok", () => {
    expect(ecgTone("atrialFibrillation")).toBe("alert");
    expect(ecgTone("sinusRhythm")).toBe("ok");
    expect(ecgTone("inconclusiveOther")).toBe("neutral");
  });
});

describe("ECG dates", () => {
  it("splits an ISO date into local date and time", () => {
    const iso = new Date(2026, 11, 20, 9, 5).toISOString();
    expect(ecgLocalDateTime(iso)).toEqual({ date: "2026-12-20", time: "09:05" });
  });

  it("sorts newest first", () => {
    const a = { id: "a", startDate: "2026-12-01T10:00:00Z" } as EcgReading;
    const b = { id: "b", startDate: "2026-12-19T10:00:00Z" } as EcgReading;
    expect(sortNewestFirst([a, b]).map((r) => r.id)).toEqual(["b", "a"]);
  });
});

describe("ECG strip", () => {
  it("draws one 10-second row per 10 seconds of trace", () => {
    const hz = 128;
    const v = Array.from({ length: hz * 30 }, (_, i) => Math.sin(i / 10) * 500);
    const svg = ecgStripSVG(v, hz);
    expect((svg.match(/<polyline/g) || []).length).toBe(3);
    expect(svg).toContain('width="600"'); // 250 mm at 2.4 px/mm
  });

  it("keeps large spikes inside their own row", () => {
    const svg = ecgStripSVG([0, 100000, -100000, 0], 128);
    const ys = [...svg.matchAll(/(\d+\.\d),(\d+\.\d)/g)].map((m) => parseFloat(m[2]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(72); // one row = 30 mm × 2.4
  });

  it("returns nothing without data", () => {
    expect(ecgStripSVG([], 128)).toBe("");
    expect(ecgStripSVG([1, 2], 0)).toBe("");
  });
});

describe("ECG on Android", () => {
  it("is unavailable and reads nothing", async () => {
    expect(ecgSupportedPlatform()).toBe(false);
    expect(await ecgAvailable()).toBe(false);
    expect(await loadEcgReadings()).toEqual([]);
  });
});
