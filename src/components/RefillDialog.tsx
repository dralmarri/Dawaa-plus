import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { store } from "@/lib/store";
import { rescheduleAllNotifications } from "@/lib/notifications";
import type { Medication } from "@/types";

/** Units needed to cover `days` days of a medication: dose × doses per day × days. */
export function refillAmount(med: Medication, days: number): number {
  const dosesPerDay = Math.max(med.times?.length || 1, 1);
  const dose = med.dosage > 0 ? med.dosage : 1;
  let doses: number;
  switch (med.frequency) {
    case "Every week": doses = Math.ceil(days / 7) * dosesPerDay; break;
    case "Every 2 weeks": doses = Math.ceil(days / 14) * dosesPerDay; break;
    case "Every month": doses = Math.ceil(days / 30) * dosesPerDay; break;
    case "Specific days": doses = Math.ceil((days * (med.daysOfWeek?.length || 7)) / 7) * dosesPerDay; break;
    default: doses = days * dosesPerDay; break;
  }
  return Math.ceil(doses * dose);
}

interface Props {
  open: boolean;
  onClose: () => void;
  onDone: (meds: Medication[]) => void;
  isRTL: boolean;
  formMap: Record<string, string>;
}

const PRESETS = [30, 60, 90];

const RefillDialog = ({ open, onClose, onDone, isRTL, formMap }: Props) => {
  const chronicMeds = useMemo(
    () => (open ? store.getMedications().filter((m) => m.isChronic) : []),
    [open],
  );
  const [days, setDays] = useState<number>(30);
  const [custom, setCustom] = useState(false);
  const [customDays, setCustomDays] = useState("");
  const [step, setStep] = useState<"period" | "confirm">("period");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setDays(30); setCustom(false); setCustomDays(""); setStep("period");
    setAmounts({}); setSelected({}); setSaving(false);
  };
  const close = () => { reset(); onClose(); };

  const effectiveDays = custom ? parseInt(customDays, 10) || 0 : days;

  const goConfirm = () => {
    if (effectiveDays < 1 || effectiveDays > 365) {
      toast.error(isRTL ? "أدخل عدد أيام بين 1 و365" : "Enter between 1 and 365 days");
      return;
    }
    const a: Record<string, string> = {};
    const s: Record<string, boolean> = {};
    chronicMeds.forEach((m) => { a[m.id] = String(refillAmount(m, effectiveDays)); s[m.id] = true; });
    setAmounts(a); setSelected(s); setStep("confirm");
  };

  const save = async () => {
    const chosen = chronicMeds.filter((m) => selected[m.id] && (parseInt(amounts[m.id], 10) || 0) > 0);
    if (chosen.length === 0) {
      toast.error(isRTL ? "لم يتم اختيار أي دواء" : "No medication selected");
      return;
    }
    setSaving(true);
    try {
      const all = store.getMedications();
      for (const m of chosen) {
        const current = all.find((x) => x.id === m.id);
        if (!current) continue;
        const add = parseInt(amounts[m.id], 10) || 0;
        const newStock = (current.stock || 0) + add;
        await store.saveMedication({ ...current, stock: newStock, initialStock: newStock });
      }
      await rescheduleAllNotifications();
      toast.success(isRTL ? `تم تجديد الوصفة لـ ${chosen.length} دواء` : `Refilled ${chosen.length} medication(s)`);
      onDone(store.getMedications());
      close();
    } catch (e) {
      console.error("Refill failed", e);
      toast.error(isRTL ? "تعذر حفظ التجديد" : "Could not save the refill");
      setSaving(false);
    }
  };

  if (!open) return null;

  const periodLabel = (d: number) =>
    isRTL ? (d === 30 ? "شهر" : d === 60 ? "شهران" : "3 أشهر") : (d === 30 ? "1 month" : d === 60 ? "2 months" : "3 months");

  return createPortal(
    <div className="fixed inset-0 bg-foreground/50 z-[60] flex items-end overflow-hidden" onClick={close}>
      <div className="bg-card w-full max-h-[90vh] rounded-t-3xl flex flex-col" onClick={(e) => e.stopPropagation()} dir={isRTL ? "rtl" : "ltr"}>
        <div className="flex items-center justify-between p-5 pb-3 shrink-0 border-b border-border">
          <h2 className="text-xl font-bold text-foreground">{isRTL ? "تجديد الوصفة" : "Prescription Refill"}</h2>
          <button onClick={close} aria-label={isRTL ? "إغلاق" : "Close"}><X className="w-6 h-6 text-foreground" /></button>
        </div>

        <div className="overflow-y-auto overflow-x-hidden px-5 py-4 flex-1 space-y-4">
          {chronicMeds.length === 0 ? (
            <p className="text-muted-foreground text-center py-6">
              {isRTL ? "لا توجد أدوية مزمنة. الأدوية المؤقتة يُعدّل مخزونها يدوياً من زر تعديل." : "No chronic medications. Edit temporary medications' stock manually."}
            </p>
          ) : step === "period" ? (
            <>
              <p className="text-sm text-muted-foreground">
                {isRTL
                  ? `سيُضاف المخزون لكل الأدوية المزمنة (${chronicMeds.length}) حسب الجرعة وعدد المرات. الأدوية المؤقتة لا تتأثر.`
                  : `Stock will be added to all ${chronicMeds.length} chronic medications based on dose and frequency. Temporary medications are not affected.`}
              </p>
              <div className="grid grid-cols-2 gap-3">
                {PRESETS.map((d) => (
                  <button
                    key={d}
                    onClick={() => { setDays(d); setCustom(false); }}
                    className={`py-4 rounded-2xl border text-base font-bold transition-colors ${!custom && days === d ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border"}`}
                  >
                    {periodLabel(d)}
                    <span className="block text-xs font-medium opacity-80">{d} {isRTL ? "يوم" : "days"}</span>
                  </button>
                ))}
                <button
                  onClick={() => setCustom(true)}
                  className={`py-4 rounded-2xl border text-base font-bold transition-colors ${custom ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border"}`}
                >
                  {isRTL ? "عدد أيام آخر" : "Other"}
                  <span className="block text-xs font-medium opacity-80">{isRTL ? "أدخل الأيام" : "Enter days"}</span>
                </button>
              </div>
              {custom && (
                <div>
                  <label className="text-sm font-bold text-foreground block mb-2">{isRTL ? "عدد الأيام" : "Number of days"}</label>
                  <input
                    type="number" inputMode="numeric" min={1} max={365} autoFocus
                    value={customDays}
                    onChange={(e) => setCustomDays(e.target.value.replace(/[^0-9]/g, ""))}
                    className="w-full rounded-xl border border-border bg-background px-4 py-3 text-lg text-foreground"
                    placeholder={isRTL ? "مثال: 45" : "e.g. 45"}
                  />
                </div>
              )}
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {isRTL
                  ? `الكمية المضافة لمدة ${effectiveDays} يوم. يمكنك تعديل أي كمية أو إلغاء تحديد دواء قبل الحفظ.`
                  : `Amount to add for ${effectiveDays} days. Adjust any amount or untick a medication before saving.`}
              </p>
              <div className="bg-muted/40 rounded-2xl divide-y divide-border">
                {chronicMeds.map((m) => {
                  const on = !!selected[m.id];
                  const add = parseInt(amounts[m.id], 10) || 0;
                  const unit = formMap[m.form] || m.form;
                  return (
                    <div key={m.id} className={`flex items-center gap-3 px-3 py-3 ${on ? "" : "opacity-50"}`}>
                      <button
                        onClick={() => setSelected({ ...selected, [m.id]: !on })}
                        aria-label={m.name}
                        className={`w-6 h-6 rounded-md border-2 flex items-center justify-center shrink-0 ${on ? "bg-primary border-primary" : "border-border"}`}
                      >
                        {on && <Check className="w-4 h-4 text-primary-foreground" />}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-foreground truncate">{m.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {isRTL ? "الحالي" : "Now"}: {m.stock} → {isRTL ? "الجديد" : "New"}: {on ? m.stock + add : m.stock} {unit}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-sm font-bold text-primary">+</span>
                        <input
                          type="number" inputMode="numeric" min={0}
                          disabled={!on}
                          value={amounts[m.id] ?? ""}
                          onChange={(e) => setAmounts({ ...amounts, [m.id]: e.target.value.replace(/[^0-9]/g, "") })}
                          className="w-20 rounded-lg border border-border bg-background px-2 py-2 text-center font-bold text-foreground"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {chronicMeds.length > 0 && (
          <div className="shrink-0 p-5 pt-3 border-t border-border flex gap-3 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
            {step === "period" ? (
              <button onClick={goConfirm} className="flex-1 py-4 rounded-2xl bg-primary text-primary-foreground font-bold text-lg">
                {isRTL ? "التالي" : "Next"}
              </button>
            ) : (
              <>
                <button onClick={() => setStep("period")} disabled={saving} className="py-4 px-6 rounded-2xl bg-muted text-foreground font-bold text-lg">
                  {isRTL ? "رجوع" : "Back"}
                </button>
                <button onClick={save} disabled={saving} className="flex-1 py-4 rounded-2xl bg-primary text-primary-foreground font-bold text-lg flex items-center justify-center gap-2 disabled:opacity-60">
                  {saving && <Loader2 className="w-5 h-5 animate-spin" />}
                  {isRTL ? "تأكيد وإضافة المخزون" : "Confirm & add stock"}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

export default RefillDialog;
