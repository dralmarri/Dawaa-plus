import { useEffect, useState } from "react";
import { leadLabel } from "@/lib/reminderLead";

type Unit = "minutes" | "hours" | "days";

interface Props {
  /** Minutes before the dose or appointment. */
  value: number;
  onChange: (minutes: number) => void;
  presets: number[];
  isRTL: boolean;
  /** Largest custom value allowed, in minutes. */
  max: number;
  allowDays?: boolean;
}

const UNIT_MIN: Record<Unit, number> = { minutes: 1, hours: 60, days: 1440 };

function splitValue(minutes: number, allowDays: boolean): { amount: string; unit: Unit } {
  if (allowDays && minutes >= 1440 && minutes % 1440 === 0) return { amount: String(minutes / 1440), unit: "days" };
  if (minutes >= 60 && minutes % 60 === 0) return { amount: String(minutes / 60), unit: "hours" };
  return { amount: minutes ? String(minutes) : "", unit: "minutes" };
}

const ReminderLeadPicker = ({ value, onChange, presets, isRTL, max, allowDays = false }: Props) => {
  const isPreset = presets.includes(value);
  const [custom, setCustom] = useState(!isPreset);
  const [amount, setAmount] = useState(() => splitValue(value, allowDays).amount);
  const [unit, setUnit] = useState<Unit>(() => splitValue(value, allowDays).unit);

  useEffect(() => {
    if (!presets.includes(value)) setCustom(true);
  }, [value, presets]);

  const n = Number(amount);
  const total = Number.isFinite(n) ? Math.round(n * UNIT_MIN[unit]) : NaN;
  const valid = amount.trim() !== "" && Number.isInteger(n) && n >= 1 && total <= max;

  const applyCustom = (a: string, u: Unit) => {
    setAmount(a);
    setUnit(u);
    const num = Number(a);
    const t = Math.round(num * UNIT_MIN[u]);
    if (a.trim() !== "" && Number.isInteger(num) && num >= 1 && t <= max) onChange(t);
  };

  const chip = (active: boolean) =>
    `px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
      active ? "bg-chip-active text-chip-active-foreground border-chip-active" : "bg-chip text-chip-foreground border-border hover:border-primary/50"
    }`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button key={p} type="button" className={chip(!custom && value === p)} onClick={() => { setCustom(false); onChange(p); }}>
            {p === 1440 ? (isRTL ? "في الليلة السابقة" : "The night before") : leadLabel(p, isRTL)}
          </button>
        ))}
        <button
          type="button"
          className={chip(custom)}
          onClick={() => {
            setCustom(true);
            const s = splitValue(isPreset && value > 0 ? value : 20, allowDays);
            applyCustom(s.amount, s.unit);
          }}
        >
          {isRTL ? "وقت آخر" : "Custom"}
        </button>
      </div>

      {custom && (
        <div className="space-y-1">
          <div className="flex gap-2 items-center">
            <span className="text-sm text-foreground">{isRTL ? "قبل" : ""}</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              value={amount}
              onChange={(e) => applyCustom(e.target.value, unit)}
              className="w-24 px-3 py-2 rounded-xl border border-border bg-background text-foreground text-center focus:outline-none focus:ring-2 focus:ring-ring"
              dir="ltr"
            />
            <select
              value={unit}
              onChange={(e) => applyCustom(amount, e.target.value as Unit)}
              className="flex-1 px-3 py-2 rounded-xl border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="minutes">{isRTL ? "دقيقة" : "minutes"}</option>
              <option value="hours">{isRTL ? "ساعة" : "hours"}</option>
              {allowDays && <option value="days">{isRTL ? "يوم" : "days"}</option>}
            </select>
            <span className="text-sm text-foreground">{isRTL ? "" : "before"}</span>
          </div>
          {valid ? (
            <p className="text-xs text-muted-foreground">{isRTL ? `سيصلك التذكير ${leadLabel(total, true)} من الموعد.` : `You'll be reminded ${leadLabel(total, false)}.`}</p>
          ) : (
            <p className="text-xs text-destructive">
              {isRTL
                ? `اكتب رقماً صحيحاً، بحد أقصى ${leadLabel(max, true).replace("قبل ", "")}.`
                : `Enter a whole number, up to ${leadLabel(max, false).replace(" before", "")}.`}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default ReminderLeadPicker;
