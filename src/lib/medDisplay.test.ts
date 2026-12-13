import { describe, it, expect } from "vitest";
import { formatQty, doseAmount, buildIntervalTimes, deriveIntervalHours, weekdaysLabel, cycleOf, isCycleDay, nextCycleDay, everyNDays } from "./medDisplay";

describe("medDisplay", () => {
  it("formats half and quarter doses", () => {
    expect(formatQty(0.5)).toBe("½");
    expect(formatQty(1.5)).toBe("1½");
    expect(formatQty(0.25)).toBe("¼");
    expect(formatQty(2)).toBe("2");
    expect(doseAmount({ dosage: 0.5, form: "Pills" }, true)).toBe("½ حبة");
    expect(doseAmount({ dosage: 2, form: "Pills" }, true)).toBe("حبتان");
    expect(doseAmount({ dosage: 3, form: "Drops" }, false)).toBe("3 drops");
  });
  it("builds and reads back interval times", () => {
    expect(buildIntervalTimes("08:00", 8)).toEqual(["08:00", "16:00", "00:00"]);
    expect(buildIntervalTimes("06:30", 6)).toEqual(["06:30", "12:30", "18:30", "00:30"]);
    expect(deriveIntervalHours(["08:00", "16:00", "00:00"])).toBe(8);
    expect(deriveIntervalHours(["22:00", "04:00"])).toBe(6);
  });
  it("labels weekdays in order", () => {
    expect(weekdaysLabel([5, 0, 2], true)).toBe("أحد، ثلاثاء، جمعة");
  });
});


describe("cycles", () => {
  it("handles every N days and months", () => {
    const start = new Date(2026, 8, 4); // 4 Sep 2026
    const two = cycleOf("Every 2 weeks")!;
    expect(isCycleDay(two, start, new Date(2026, 11, 25))).toBe(true);
    expect(nextCycleDay(two, start, new Date(2026, 11, 13)).getDate()).toBe(25);
    const ten = cycleOf(everyNDays(10))!;
    expect(isCycleDay(ten, start, new Date(2026, 8, 14))).toBe(true);
    expect(isCycleDay(ten, start, new Date(2026, 8, 15))).toBe(false);
    const three = cycleOf("Every 3 months")!;
    expect(isCycleDay(three, start, new Date(2026, 11, 4))).toBe(true);
    expect(isCycleDay(three, start, new Date(2026, 10, 4))).toBe(false);
    const endOfMonth = new Date(2026, 0, 31);
    expect(isCycleDay(cycleOf("Every month")!, endOfMonth, new Date(2026, 1, 28))).toBe(true);
    expect(nextCycleDay(three, start, new Date(2026, 8, 5)).getMonth()).toBe(11);
  });
});
