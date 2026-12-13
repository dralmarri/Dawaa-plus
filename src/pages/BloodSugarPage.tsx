import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Droplet, Trash2, Plus } from "lucide-react";
import { format } from "date-fns";
import { store } from "@/lib/store";
import PageHeader from "@/components/PageHeader";
import EmptyState from "@/components/EmptyState";
import ChipSelector from "@/components/ChipSelector";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { BloodSugarReading } from "@/types";
import { formatTime12, formatDate } from "@/lib/time";
import {
  getSugarUnit, setSugarUnit as saveSugarUnit, toMgdl, formatSugar, sugarLevel, SUGAR_LIMITS_MGDL,
  type SugarUnit, type SugarLevel,
} from "@/lib/health";

const periodKeys: BloodSugarReading["period"][] = ["Fasting", "Before meal", "After meal", "Bedtime", "Random"];

const BloodSugarPage = () => {
  const navigate = useNavigate();
  const { isRTL } = useLanguage();
  const [readings, setReadings] = useState<BloodSugarReading[]>(store.getBloodSugarReadings());
  const [showForm, setShowForm] = useState(readings.length === 0);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Empty until the user types, so a reading is never saved by mistake.
  const [valueText, setValueText] = useState("");
  const [unit, setUnit] = useState<SugarUnit>(getSugarUnit());
  const changeUnit = (u: SugarUnit) => { setUnit(u); saveSugarUnit(u); setValueText(""); };
  const [period, setPeriod] = useState<BloodSugarReading["period"]>("Fasting");
  const [date, setDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [time, setTime] = useState(format(new Date(), "HH:mm"));
  const [notes, setNotes] = useState("");

  const periodLabels = isRTL
    ? ["صائم", "قبل الأكل", "بعد الأكل", "قبل النوم", "عشوائي"]
    : ["Fasting", "Before meal", "After meal", "Bedtime", "Random"];

  const periodLabel = (k: BloodSugarReading["period"]) => periodLabels[periodKeys.indexOf(k)];

  // Smart default for the meal-relative period based on the current hour.
  // The user can still change it — fasting vs. after-meal can't be known
  // from the clock alone, so this is only a sensible starting point.
  const smartDefaultPeriod = (): BloodSugarReading["period"] => {
    const h = new Date().getHours();
    return h >= 4 && h < 10 ? "Fasting" : "Random";
  };

  const openAdd = () => {
    setValueText("");
    setNotes("");
    setPeriod(smartDefaultPeriod());
    setDate(format(new Date(), "yyyy-MM-dd"));
    setTime(format(new Date(), "HH:mm"));
    setShowForm(true);
  };

  const LEVEL_STYLE: Record<SugarLevel, { ar: string; en: string; color: string }> = {
    veryLow: { ar: "منخفض جداً", en: "Very low", color: "text-destructive bg-destructive/10" },
    low: { ar: "منخفض", en: "Low", color: "text-warning bg-warning/10" },
    normal: { ar: "طبيعي", en: "Normal", color: "text-success bg-success/10" },
    high: { ar: "مرتفع", en: "High", color: "text-destructive bg-destructive/10" },
    veryHigh: { ar: "مرتفع جداً", en: "Very high", color: "text-destructive bg-destructive/10" },
  };

  const levelOf = (mgdl: number, p: BloodSugarReading["period"]) =>
    sugarLevel(mgdl, p === "Fasting" || p === "Before meal");

  const classify = (mgdl: number, p: BloodSugarReading["period"]) => {
    const st = LEVEL_STYLE[levelOf(mgdl, p)];
    return { label: isRTL ? st.ar : st.en, color: st.color };
  };

  // Urgent advice for a dangerous reading.
  const urgentAdvice = (level: SugarLevel): string | null => {
    if (level === "veryLow") return isRTL
      ? "السكر منخفض جداً. تناول سكراً سريعاً الآن، مثل نصف كوب عصير أو 3 ملاعق صغيرة سكر، وأعد القياس بعد 15 دقيقة. اطلب الإسعاف إن لم يرتفع أو شعرت بدوخة شديدة أو تشوش."
      : "Very low blood sugar. Take fast sugar now, such as half a cup of juice or 3 teaspoons of sugar, and check again in 15 minutes. Call emergency services if it doesn't rise or you feel very dizzy or confused.";
    if (level === "veryHigh") return isRTL
      ? "السكر مرتفع جداً. اشرب ماءً وأعد القياس، وتواصل مع طبيبك اليوم. اطلب الإسعاف إن صاحبه قيء أو ضيق في التنفس أو تشوش."
      : "Very high blood sugar. Drink water, check again, and contact your doctor today. Call emergency services if you also have vomiting, trouble breathing or confusion.";
    return null;
  };

  const typedMgdl = valueText.trim() ? toMgdl(Number(valueText.replace(",", ".")), unit) : NaN;
  const typedValid = Number.isFinite(typedMgdl) && typedMgdl >= SUGAR_LIMITS_MGDL.min && typedMgdl <= SUGAR_LIMITS_MGDL.max;
  const typedAdvice = typedValid ? urgentAdvice(levelOf(typedMgdl, period)) : null;

  const handleSave = async () => {
    if (!typedValid) {
      toast.error(isRTL
        ? `أدخل قيمة صحيحة بين ${formatSugar(SUGAR_LIMITS_MGDL.min, unit)} و${formatSugar(SUGAR_LIMITS_MGDL.max, unit)} ${unit}`
        : `Enter a value between ${formatSugar(SUGAR_LIMITS_MGDL.min, unit)} and ${formatSugar(SUGAR_LIMITS_MGDL.max, unit)} ${unit}`);
      return;
    }
    // Readings are always stored in mg/dL.
    const value = Math.round(typedMgdl);
    const reading: BloodSugarReading = {
      id: crypto.randomUUID(),
      value,
      period,
      date,
      time,
      notes: notes || undefined,
    };
    await store.saveBloodSugarReading(reading);
    setReadings(store.getBloodSugarReadings());
    setShowForm(false);
    setValueText("");
    setPeriod(smartDefaultPeriod());
    setNotes("");
    setDate(format(new Date(), "yyyy-MM-dd"));
    setTime(format(new Date(), "HH:mm"));
    const advice = urgentAdvice(levelOf(value, period));
    if (advice) toast.error(advice, { duration: 15000 });
    else toast.success(isRTL ? "تم حفظ القراءة" : "Reading saved");
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    await store.deleteBloodSugarReading(deleteId);
    setReadings(store.getBloodSugarReadings());
    setDeleteId(null);
  };

  return (
    <div className="pb-28 pt-header overflow-x-hidden">
      <PageHeader title={isRTL ? "قياس السكر" : "Blood Sugar"} showBack onAdd={openAdd} />

      {showForm && (
        <div className="mx-4 mt-4 bg-card rounded-3xl border-2 border-primary/30 p-5 space-y-4 shadow-sm">
          <h2 className="font-bold text-foreground">{isRTL ? "قراءة جديدة" : "New Reading"}</h2>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-semibold text-foreground">
                {isRTL ? `القراءة (${unit})` : `Value (${unit})`}
              </label>
              <div className="flex rounded-lg border border-border overflow-hidden text-xs font-semibold" role="group">
                {(["mg/dL", "mmol/L"] as SugarUnit[]).map((u) => (
                  <button key={u} type="button" aria-pressed={unit === u} onClick={() => changeUnit(u)}
                    className={`px-2.5 py-1 ${unit === u ? "bg-primary text-primary-foreground" : "bg-card text-foreground"}`}>
                    {u}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              inputMode="decimal"
              value={valueText}
              onChange={(e) => setValueText(e.target.value)}
              placeholder={unit === "mmol/L" ? "5.5" : "100"}
              className="w-full px-4 py-3 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-lg font-bold text-center focus:outline-none focus:ring-2 focus:ring-ring"
            />
            {typedAdvice && (
              <p className="mt-2 text-sm font-semibold text-destructive bg-destructive/10 rounded-xl p-3">🚨 {typedAdvice}</p>
            )}
          </div>

          <div>
            <label className="text-sm font-semibold text-foreground block mb-2">
              {isRTL ? "وقت القياس" : "When measured"}
            </label>
            <ChipSelector
              options={periodLabels}
              value={periodLabel(period)}
              onChange={(v) => setPeriod(periodKeys[periodLabels.indexOf(v)])}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-semibold text-foreground block mb-2">{isRTL ? "التاريخ" : "Date"}</label>
              <input type="date" value={date} max={format(new Date(), "yyyy-MM-dd")} onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-3 rounded-xl border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
            </div>
            <div>
              <label className="text-sm font-semibold text-foreground block mb-2">{isRTL ? "الوقت" : "Time"}</label>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)}
                className="w-full px-3 py-3 rounded-xl border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
            </div>
          </div>

          <div>
            <label className="text-sm font-semibold text-foreground block mb-2">{isRTL ? "ملاحظات" : "Notes"}</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2}
              placeholder={isRTL ? "اختياري..." : "Optional..."}
              className="w-full px-4 py-3 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none" />
          </div>

          <div className="flex gap-2">
            <button onClick={handleSave} disabled={!typedValid}
              className="flex-1 py-3 disabled:opacity-50 rounded-xl bg-primary text-primary-foreground font-bold hover:opacity-90 transition-opacity">
              {isRTL ? "حفظ" : "Save"}
            </button>
            {readings.length > 0 && (
              <button onClick={() => setShowForm(false)}
                className="flex-1 py-3 rounded-xl border border-border bg-card text-foreground font-bold">
                {isRTL ? "إلغاء" : "Cancel"}
              </button>
            )}
          </div>
        </div>
      )}

      {readings.length === 0 && !showForm ? (
        <EmptyState
          icon={<Droplet className="w-16 h-16" />}
          title={isRTL ? "لا توجد قراءات" : "No readings yet"}
          subtitle={isRTL ? "سجّل أول قراءة سكر" : "Record your first blood sugar reading"}
          actionLabel={isRTL ? "إضافة قراءة" : "Add reading"}
          onAction={openAdd}
        />
      ) : (
        <div className="px-4 mt-4 space-y-3">
          {readings.map((r) => {
            const cls = classify(r.value, r.period);
            return (
              <div key={r.id} className="bg-card rounded-3xl border-2 border-primary/20 p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-bold text-foreground">{formatSugar(r.value, unit)}</span>
                      <span className="text-sm text-muted-foreground">{unit}</span>
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${cls.color}`}>{cls.label}</span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      {periodLabel(r.period)} · {formatDate(r.date, "d MMM yyyy", isRTL)} {formatTime12(r.time, isRTL)}
                    </p>
                    {r.notes && <p className="text-sm text-foreground mt-1">{r.notes}</p>}
                  </div>
                  <button onClick={() => setDeleteId(r.id)}
                    className="w-10 h-10 rounded-xl bg-destructive/10 text-destructive flex items-center justify-center flex-shrink-0"
                    aria-label="delete">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!showForm && readings.length > 0 && (
        <button
          onClick={openAdd}
          className="fixed bottom-24 ltr:right-4 rtl:left-4 z-40 w-14 h-14 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center"
          aria-label="add"
        >
          <Plus className="w-7 h-7" />
        </button>
      )}

      <AlertDialog open={!!deleteId} onOpenChange={(o) => { if (!o) setDeleteId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{isRTL ? "حذف القراءة" : "Delete Reading"}</AlertDialogTitle>
            <AlertDialogDescription>
              {isRTL ? "هل أنت متأكد من حذف هذه القراءة؟ لا يمكن التراجع." : "Are you sure you want to delete this reading? This cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{isRTL ? "إلغاء" : "Cancel"}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {isRTL ? "حذف" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default BloodSugarPage;
