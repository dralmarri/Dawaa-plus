import { useState, useRef, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { ArrowLeft, Check, AlertCircle, CheckCircle2 } from "lucide-react";
import SelectField from "@/components/SelectField";
import {
  unitsForForm, unitLabel, parseConcentration, serializeConcentration, isValidConcentrationValue,
  normalizeNumber,
} from "@/lib/concentration";
import {
  AS_NEEDED, WEEKDAYS, INTERVAL_HOURS, buildIntervalTimes, deriveIntervalHours, sitesForForm, siteLabel, formUnit,
  CYCLE_FREQUENCIES, EVERY_N_DAYS, everyNDays, parseEveryNDays,
} from "@/lib/medDisplay";
import MedicationImageUpload from "@/components/MedicationImageUpload";
import { store } from "@/lib/store";
import { useLanguage } from "@/contexts/LanguageContext";
import { searchMedications, isKnownMedication } from "@/lib/medications-db";
import { scheduleMedicationNotifications } from "@/lib/notifications";
import type { ApplicationSite, Medication } from "@/types";

interface MedNameProps {
  name: string;
  setName: (v: string) => void;
  t: Record<string, string>;
}

const MedicationNameInput = ({ name, setName, t }: MedNameProps) => {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isValid, setIsValid] = useState(false);
  const [checking, setChecking] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const showWarning = name.trim().length >= 3 && !isValid && !checking;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (name.trim().length < 2) {
      setIsValid(false);
      return;
    }
    setChecking(true);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const valid = await isKnownMedication(name);
      setIsValid(valid);
      setChecking(false);
    }, 500);
    return () => clearTimeout(debounceRef.current);
  }, [name]);

  const handleChange = async (value: string) => {
    setName(value);
    if (value.length >= 2) {
      const results = await searchMedications(value);
      setSuggestions(results);
      setShowSuggestions(results.length > 0);
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      <label className="text-base font-bold text-foreground block mb-2">{t.medicationName} *</label>
      <div className="relative">
        <input
          value={name}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={() => {
            if (suggestions.length > 0) setShowSuggestions(true);
          }}
          placeholder="e.g. Panadol, Aspirin..."
          className={`w-full px-4 py-3 rounded-xl border bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 pe-10 ${
            isValid
              ? "border-success focus:ring-success/30"
              : showWarning
                ? "border-warning focus:ring-warning/30"
                : "border-border focus:ring-ring"
          }`}
        />
        {isValid && <CheckCircle2 className="absolute top-1/2 -translate-y-1/2 end-3 w-5 h-5 text-success" />}
        {showWarning && <AlertCircle className="absolute top-1/2 -translate-y-1/2 end-3 w-5 h-5 text-warning" />}
      </div>

      {showWarning && (
        <p className="text-xs text-warning mt-1 flex items-center gap-1">
          <AlertCircle className="w-3 h-3" />
          {t.medicationNotFound}
        </p>
      )}
      {isValid && (
        <p className="text-xs text-success mt-1 flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" />
          {t.medicationVerified}
        </p>
      )}

      {showSuggestions && (
        <div className="absolute z-10 w-full mt-1 bg-card border border-border rounded-xl shadow-lg max-h-48 overflow-y-auto">
          {suggestions.map((med) => (
            <button
              key={med}
              type="button"
              onClick={() => {
                setName(med);
                setShowSuggestions(false);
              }}
              className="w-full text-start px-4 py-2.5 text-foreground hover:bg-accent transition-colors first:rounded-t-xl last:rounded-b-xl text-sm"
            >
              {med}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const AddMedicationPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get("edit");
  const editingMedication = editId ? store.getMedications().find((m) => m.id === editId) : null;

  const { t, isRTL } = useLanguage();

  const [name, setName] = useState("");
  const [form, setForm] = useState<Medication["form"]>("Pills");
  // Kept as text so "0.5" or "½" can be typed.
  const [dosageText, setDosageText] = useState("1");
  const [intervalHours, setIntervalHours] = useState(8);
  // For "Every N days": how many days between doses.
  const [everyDaysText, setEveryDaysText] = useState("3");
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([]);
  const [applicationSite, setApplicationSite] = useState<ApplicationSite | "">("");
  const [frequency, setFrequency] = useState("Once daily");
  const [times, setTimes] = useState(["08:00"]);
  const [mealRelation, setMealRelation] = useState<Medication["mealRelation"]>("No preference");
  const [notes, setNotes] = useState("");
  const [stock, setStock] = useState(30);
  const [concentration, setConcentration] = useState("");
  const [concentrationUnit, setConcentrationUnit] = useState<string>("mg");
  // Old free-text strength we can't read; kept as-is unless the user edits it.
  const [legacyConcentration, setLegacyConcentration] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [expiryDate, setExpiryDate] = useState<string>("");
  const [startDate, setStartDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [isChronic, setIsChronic] = useState(true);
  const [durationDays, setDurationDays] = useState(7);
  const [durationUnit, setDurationUnit] = useState<'days' | 'weeks' | 'months'>('days');

  useEffect(() => {
    if (!editingMedication) return;
    setName(editingMedication.name);
    setForm(editingMedication.form);
    setDosageText(String(editingMedication.dosage || 1));
    setDaysOfWeek(editingMedication.daysOfWeek ?? []);
    setApplicationSite(editingMedication.applicationSite ?? "");
    if (editingMedication.frequency === "Every X hours") setIntervalHours(deriveIntervalHours(editingMedication.times));
    const parsed = parseConcentration(editingMedication.concentration);
    setConcentration(parsed.value);
    if (parsed.unit) {
      setConcentrationUnit(parsed.unit);
      setLegacyConcentration(null);
    } else {
      setConcentrationUnit(unitsForForm(editingMedication.form)[0]);
      setLegacyConcentration(parsed.value || null);
    }
    const nDays = parseEveryNDays(editingMedication.frequency);
    if (nDays) {
      setFrequency(EVERY_N_DAYS);
      setEveryDaysText(String(nDays));
    } else {
      setFrequency(editingMedication.frequency);
    }
    setTimes(editingMedication.times);
    setStartDate(editingMedication.startDate || format(new Date(), "yyyy-MM-dd"));
    setMealRelation(editingMedication.mealRelation);
    setNotes(editingMedication.notes);
    setStock(editingMedication.stock);
    setImageUrl(editingMedication.imageUrl);
    setExpiryDate(editingMedication.expiryDate || "");
    setIsChronic(editingMedication.isChronic ?? true);
    if (editingMedication.durationDays) {
      if (editingMedication.durationDays % 30 === 0) {
        setDurationUnit('months');
        setDurationDays(editingMedication.durationDays / 30);
      } else if (editingMedication.durationDays % 7 === 0) {
        setDurationUnit('weeks');
        setDurationDays(editingMedication.durationDays / 7);
      } else {
        setDurationUnit('days');
        setDurationDays(editingMedication.durationDays);
      }
    }
  }, [editingMedication]);

  const formsMap: Record<string, string> = {
    Pills: t.pills,
    Capsules: t.capsules,
    Liquid: t.liquid,
    Injection: t.injection,
    Drops: t.drops,
    Cream: t.cream,
    Ointment: t.ointment,
    Inhaler: t.inhaler,
    Patches: t.patches,
    Gel: t.gel,
    Spray: t.spray,
    Suppository: t.suppository,
    Sachet: t.sachet,
    Effervescent: t.effervescent,
    Lozenge: t.lozenge,
  };
  const formOptions = Object.keys(formsMap);

  const freqMap: Record<string, string> = {
    "Once daily": t.onceDaily,
    "Twice daily": t.twiceDaily,
    "Three times daily": t.threeTimesDaily,
    "Four times daily": t.fourTimesDaily,
    "Every X hours": t.everyXHours,
    "Specific days": t.specificDays,
    "Every week": t.everyWeek,
    "Every 2 weeks": t.every2Weeks,
    "Every month": t.everyMonth,
    "Every 3 months": t.every3Months,
    "Every 6 months": t.every6Months,
    [EVERY_N_DAYS]: t.everyNDays,
    [AS_NEEDED]: t.asNeeded,
  };
  const freqOptions = Object.keys(freqMap);

  const mealMap: Record<string, string> = {
    "No preference": t.noPreference,
    "Before meal": t.beforeMeal,
    "After meal": t.afterMeal,
    "With meal": t.withMeal,
  };
  const mealOptions = Object.keys(mealMap);

  const isNonDaily = CYCLE_FREQUENCIES.includes(frequency);
  const isEveryNDays = frequency === EVERY_N_DAYS;
  const everyDays = Number(normalizeNumber(everyDaysText));
  const everyDaysValid = !isEveryNDays || (Number.isInteger(everyDays) && everyDays >= 2 && everyDays <= 365);
  const isInterval = frequency === "Every X hours";
  const isSpecificDays = frequency === "Specific days";
  const isAsNeeded = frequency === AS_NEEDED;
  const siteOptions = sitesForForm(form);

  const dosageValue = Number(normalizeNumber(dosageText.replace("½", ".5").replace("¼", ".25")));
  const dosageValid = Number.isFinite(dosageValue) && dosageValue > 0;

  // Auto-adjust times array length based on frequency
  useEffect(() => {
    const defaults: Record<string, string[]> = {
      "Once daily": ["08:00"],
      "Twice daily": ["08:00", "20:00"],
      "Three times daily": ["08:00", "14:00", "20:00"],
      "Four times daily": ["08:00", "13:00", "18:00", "22:00"],
      "Every week": ["08:00"],
      "Every 2 weeks": ["08:00"],
      "Every month": ["08:00"],
      "Every 3 months": ["08:00"],
      "Every 6 months": ["08:00"],
      [EVERY_N_DAYS]: ["08:00"],
    };
    if (frequency === "Every X hours") {
      setTimes((prev) => buildIntervalTimes(prev[0] ?? "08:00", intervalHours));
      return;
    }
    if (frequency === AS_NEEDED) return;
    if (frequency === "Specific days") {
      setTimes((prev) => (prev.length ? prev.slice(0, 4) : ["08:00"]));
      return;
    }
    const target = defaults[frequency];
    if (!target) return;
    setTimes((prev) => {
      if (prev.length === target.length) return prev;
      // Preserve user-entered times where possible, fill the rest from defaults
      const next = target.map((d, i) => prev[i] ?? d);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frequency]);

  const computedDurationDays = durationUnit === 'weeks' ? durationDays * 7 : durationUnit === 'months' ? durationDays * 30 : durationDays;

  const handleSave = async () => {
    const med: Medication = {
      id: editingMedication?.id || crypto.randomUUID(),
      name,
      form,
      dosage: dosageValid ? dosageValue : 1,
      concentration: keepLegacyConcentration
        ? legacyConcentration ?? undefined
        : serializeConcentration(concentration, concentrationUnit),
      frequency: isEveryNDays ? everyNDays(everyDays) : frequency,
      times: isAsNeeded ? [] : times,
      daysOfWeek: isSpecificDays ? [...daysOfWeek].sort((a, b) => a - b) : undefined,
      applicationSite: applicationSite && siteOptions.includes(applicationSite) ? applicationSite : undefined,
      startDate: isNonDaily ? startDate : undefined,
      isChronic,
      durationDays: isChronic ? undefined : computedDurationDays,
      mealRelation,
      notes,
      stock,
      initialStock: editingMedication?.initialStock || stock,
      imageUrl,
      expiryDate: expiryDate || undefined,
      createdAt: editingMedication?.createdAt || new Date().toISOString(),
    };
    await store.saveMedication(med);

    // If editing, remove old dose records for today so regeneration uses new times
    if (editingMedication) {
      const today = new Date().toISOString().slice(0, 10);
      await store.deleteDosesForMedDate(med.id, today);
    }

    try {
      await scheduleMedicationNotifications();
    } catch (err) {
      console.warn("Failed to schedule notifications:", err);
    }
    navigate("/medications");
  };
  const keepLegacyConcentration = legacyConcentration !== null && concentration === legacyConcentration;
  const concentrationValid = keepLegacyConcentration || isValidConcentrationValue(concentration);
  const daysValid = !isSpecificDays || daysOfWeek.length > 0;
  const canSave = name.trim().length > 0 && concentrationValid && dosageValid && daysValid && everyDaysValid;

  const allowedUnits = unitsForForm(form);
  const unitOptions = (allowedUnits.includes(concentrationUnit as never)
    ? allowedUnits
    : [...allowedUnits, concentrationUnit]
  ).map((u) => ({ value: u, label: unitLabel(u, isRTL) }));

  const handleFormChange = (next: Medication["form"]) => {
    setForm(next);
    const units = unitsForForm(next);
    if (!units.includes(concentrationUnit as never)) setConcentrationUnit(units[0]);
    if (applicationSite && !sitesForForm(next).includes(applicationSite)) setApplicationSite("");
  };

  const toggleDay = (day: number) =>
    setDaysOfWeek((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));

  const changeInterval = (hours: number) => {
    setIntervalHours(hours);
    setTimes((prev) => buildIntervalTimes(prev[0] ?? "08:00", hours));
  };

  const unitWord = formUnit(form, dosageValid ? dosageValue : 1, isRTL) || formsMap[form];

  const inputCls =
    "w-full px-4 py-3 rounded-xl border border-border bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring";

  return (
    <div className="min-h-screen flex flex-col max-w-lg mx-auto overflow-x-hidden">
      <div className="sticky top-0 z-40 bg-background safe-top flex items-center px-4 pt-4 pb-2 border-b border-border/50 shadow-sm">
        <button onClick={() => navigate(-1)} className="text-foreground" aria-label={t.cancel}>
          <ArrowLeft className={`w-6 h-6 ${isRTL ? "rotate-180" : ""}`} />
        </button>
        <h1 className="text-xl font-bold text-foreground mx-auto">{editingMedication ? (isRTL ? "تعديل الدواء" : "Edit Medication") : t.addMedication}</h1>
        <div className="w-6" />
      </div>

      <div className="flex-1 px-4 py-4 space-y-6">
        {/* ── Basic info ── */}
        <section className="space-y-5">
          <h2 className="text-sm font-bold text-primary">{t.basicInfo}</h2>
          <MedicationNameInput name={name} setName={setName} t={t} />
          <div>
            <label className="text-base font-bold text-foreground block mb-2">{t.form}</label>
            <SelectField
              value={form}
              onChange={(v) => handleFormChange(v as Medication["form"])}
              options={formOptions.map((k) => ({ value: k, label: formsMap[k] }))}
              isRTL={isRTL}
            />
          </div>
          <div>
            <label className="text-base font-bold text-foreground block mb-2">{t.dosage}</label>
            <div className="flex items-center gap-3">
              <input
                type="text"
                inputMode="decimal"
                value={dosageText}
                onChange={(e) => setDosageText(e.target.value)}
                aria-invalid={!dosageValid}
                className={`${inputCls} w-24 shrink-0 ${dosageValid ? "" : "border-destructive focus:ring-destructive/30"}`}
              />
              <span className="text-sm text-muted-foreground px-3 py-2 bg-accent rounded-lg">{unitWord}</span>
              {(form === "Pills" || form === "Effervescent") && (
                <div className="flex gap-1.5">
                  {[["0.5", "½"], ["0.25", "¼"], ["1.5", "1½"]].map(([v, l]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setDosageText(v)}
                      className={`px-2.5 py-1.5 rounded-lg border text-sm ${dosageText === v ? "border-primary bg-primary/10 text-primary" : "border-border text-foreground"}`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <p className={`text-xs mt-1 ${dosageValid ? "text-muted-foreground" : "text-destructive"}`}>
              {isRTL ? "لنصف حبة اكتب 0.5 ولربع حبة 0.25" : "For half a tablet type 0.5, for a quarter 0.25"}
            </p>
          </div>
          {siteOptions.length > 0 && (
            <div>
              <label className="text-base font-bold text-foreground block mb-2">
                {t.applicationSite} {isRTL ? "(اختياري)" : "(optional)"}
              </label>
              <SelectField
                value={applicationSite}
                onChange={(v) => setApplicationSite(v as ApplicationSite | "")}
                options={[
                  { value: "", label: isRTL ? "غير محدد" : "Not set" },
                  ...siteOptions.map((st) => ({ value: st, label: siteLabel(st, isRTL) })),
                ]}
                isRTL={isRTL}
              />
            </div>
          )}
          <div>
            <label className="text-base font-bold text-foreground block mb-2">
              {t.concentration} {isRTL ? "(اختياري)" : "(optional)"}
            </label>
            <div className="flex items-center gap-3">
              <input
                type="text"
                inputMode="decimal"
                value={concentration}
                onChange={(e) => setConcentration(e.target.value)}
                placeholder={allowedUnits[0] === "%" ? (isRTL ? "مثال: 0.1" : "e.g. 0.1") : (isRTL ? "مثال: 500" : "e.g. 500")}
                aria-invalid={!concentrationValid}
                className={`${inputCls} flex-1 min-w-0 ${concentrationValid ? "" : "border-destructive focus:ring-destructive/30"}`}
              />
              <div className="w-40 shrink-0">
                <SelectField
                  value={concentrationUnit}
                  onChange={setConcentrationUnit}
                  options={unitOptions}
                  isRTL={isRTL}
                />
              </div>
            </div>
            {concentrationValid ? (
              <p className="text-xs text-muted-foreground mt-1">
                {isRTL
                  ? "اكتب الرقم كما على العلبة، ولدواء فيه مادتان اكتب مثل 875/125"
                  : "Type the number on the box; for two ingredients write e.g. 875/125"}
              </p>
            ) : (
              <p className="text-xs text-destructive mt-1 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                {isRTL ? "اكتب رقماً فقط، مثل 500 أو 0.1 أو 875/125" : "Numbers only, e.g. 500, 0.1 or 875/125"}
              </p>
            )}
          </div>
        </section>

        {/* ── Schedule ── */}
        <section className="space-y-5 pt-2 border-t border-border/60">
          <h2 className="text-sm font-bold text-primary pt-4">{t.scheduleSection}</h2>
          <div>
            <label className="text-base font-bold text-foreground block mb-2">{t.frequency}</label>
            <SelectField
              value={frequency}
              onChange={setFrequency}
              options={freqOptions.map((k) => ({ value: k, label: freqMap[k] }))}
              isRTL={isRTL}
            />
          </div>
          {isEveryNDays && (
            <div>
              <label className="text-base font-bold text-foreground block mb-2">{t.everyHowManyDays}</label>
              <input
                type="text"
                inputMode="numeric"
                value={everyDaysText}
                onChange={(e) => setEveryDaysText(e.target.value)}
                className={inputCls}
              />
              {!everyDaysValid && (
                <p className="text-xs text-destructive mt-1">{isRTL ? "أدخل عدداً من 2 إلى 365" : "Enter a number from 2 to 365"}</p>
              )}
            </div>
          )}
          {isNonDaily && (
            <div>
              <label className="text-base font-bold text-foreground block mb-2">{t.startDate}</label>
              <p className="text-sm text-muted-foreground mb-2">{t.startDateDesc}</p>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
            </div>
          )}
          {isSpecificDays && (
            <div>
              <label className="text-base font-bold text-foreground block mb-2">{t.whichDays}</label>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAYS.map((w) => {
                  const on = daysOfWeek.includes(w.day);
                  return (
                    <button
                      key={w.day}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleDay(w.day)}
                      className={`py-2 rounded-lg border text-xs font-semibold ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground"}`}
                    >
                      {isRTL ? w.ar : w.en}
                    </button>
                  );
                })}
              </div>
              {!daysValid && (
                <p className="text-xs text-destructive mt-1">{isRTL ? "اختر يوماً واحداً على الأقل" : "Pick at least one day"}</p>
              )}
            </div>
          )}
          {isSpecificDays && (
            <div>
              <label className="text-base font-bold text-foreground block mb-2">{t.dosesPerDay}</label>
              <SelectField
                value={String(times.length || 1)}
                onChange={(v) => {
                  const n = Number(v);
                  const defaults = ["08:00", "20:00", "14:00", "22:00"];
                  setTimes((prev) => Array.from({ length: n }, (_, i) => prev[i] ?? defaults[i]));
                }}
                options={["1", "2", "3", "4"].map((n) => ({ value: n, label: n }))}
                isRTL={isRTL}
              />
            </div>
          )}
          {isInterval && (
            <div>
              <label className="text-base font-bold text-foreground block mb-2">{t.everyHowManyHours}</label>
              <SelectField
                value={String(intervalHours)}
                onChange={(v) => changeInterval(Number(v))}
                options={INTERVAL_HOURS.map((h) => ({
                  value: String(h),
                  label: isRTL ? `كل ${h} ساعات` : `Every ${h} hours`,
                }))}
                isRTL={isRTL}
              />
            </div>
          )}
          {isInterval && (
            <div>
              <label className="text-base font-bold text-foreground block mb-2">{t.firstDoseTime}</label>
              <input
                type="time"
                value={times[0] ?? "08:00"}
                onChange={(e) => setTimes(buildIntervalTimes(e.target.value, intervalHours))}
                className={inputCls}
              />
              <p className="text-xs text-muted-foreground mt-1">
                {isRTL ? "مواعيد اليوم: " : "Today's times: "}
                {times.join(isRTL ? "، " : ", ")}
              </p>
            </div>
          )}
          {isAsNeeded && (
            <p className="text-sm text-muted-foreground bg-accent rounded-xl px-4 py-3">
              {isRTL
                ? "لن تصلك تذكيرات لهذا الدواء، ولن يظهر في جدول اليوم."
                : "No reminders for this one, and it stays off today's schedule."}
            </p>
          )}
          {!isInterval && !isAsNeeded && (
          <div>
            <label className="text-base font-bold text-foreground block mb-2">{t.times}</label>
            <div className={times.length > 1 ? "grid grid-cols-2 gap-2" : ""}>
              {times.map((tVal, i) => (
                <input
                  key={i}
                  type="time"
                  value={tVal}
                  onChange={(e) => {
                    const n = [...times];
                    n[i] = e.target.value;
                    setTimes(n);
                  }}
                  className={inputCls}
                />
              ))}
            </div>
          </div>
          )}
          <div>
            <label className="text-base font-bold text-foreground block mb-2">{t.mealRelation}</label>
            <SelectField
              value={mealRelation}
              onChange={(v) => setMealRelation(v as Medication["mealRelation"])}
              options={mealOptions.map((k) => ({ value: k, label: mealMap[k] }))}
              isRTL={isRTL}
            />
          </div>
          <div>
            <label className="text-base font-bold text-foreground block mb-2">{t.usageType}</label>
            <SelectField
              value={isChronic ? "chronic" : "temporary"}
              onChange={(v) => setIsChronic(v === "chronic")}
              options={[
                { value: "chronic", label: t.chronic },
                { value: "temporary", label: t.temporary },
              ]}
              isRTL={isRTL}
            />
            <p className="text-xs text-muted-foreground mt-1">{isChronic ? t.chronicDesc : t.temporaryDesc}</p>
          </div>
          {!isChronic && (
            <div>
              <label className="text-base font-bold text-foreground block mb-2">{t.duration}</label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={durationDays}
                  onChange={(e) => setDurationDays(Number(e.target.value))}
                  className={`${inputCls} w-24 shrink-0`}
                />
                <div className="flex-1">
                  <SelectField
                    value={durationUnit}
                    onChange={(v) => setDurationUnit(v as "days" | "weeks" | "months")}
                    options={(["days", "weeks", "months"] as const).map((u) => ({ value: u, label: t[u] }))}
                    isRTL={isRTL}
                  />
                </div>
              </div>
            </div>
          )}
        </section>

        {/* ── Stock & details ── */}
        <section className="space-y-5 pt-2 border-t border-border/60">
          <h2 className="text-sm font-bold text-primary pt-4">{t.stockDetailsSection}</h2>
          <div>
            <label className="text-base font-bold text-foreground block mb-2">{t.currentStock}</label>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={stock}
                onChange={(e) => setStock(Number(e.target.value))}
                onFocus={(e) => e.target.select()}
                className={`${inputCls} flex-1`}
              />
              <span className="text-sm text-muted-foreground px-3 py-2 bg-accent rounded-lg">{formsMap[form]}</span>
            </div>
            <p className="text-sm text-muted-foreground mt-2">{t.stockAlert}</p>
          </div>
          <div>
            <label className="text-base font-bold text-foreground block mb-2">
              {isRTL ? "تاريخ انتهاء الصلاحية (اختياري)" : "Expiry Date (optional)"}
            </label>
            <p className="text-sm text-muted-foreground mb-2">
              {isRTL ? "سيتم تنبيهك قبل 30 يوماً من الانتهاء" : "You'll be alerted 30 days before expiry"}
            </p>
            <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className={inputCls} />
          </div>
          <MedicationImageUpload imageUrl={imageUrl} onChange={setImageUrl} />
          <div>
            <label className="text-base font-bold text-foreground block mb-2">{t.notes}</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t.notes + "..."}
              rows={3}
              className={`${inputCls} resize-none`}
            />
          </div>
        </section>
      </div>

      <div className="sticky bottom-0 z-30 bg-background border-t border-border/50 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+6.5rem)]">
        {!canSave && (
          <p className="text-xs text-muted-foreground text-center mb-2">
            {!name.trim()
              ? `${t.medicationName} *`
              : !dosageValid
                ? isRTL ? "صحّح الجرعة للحفظ" : "Fix the dose to save"
                : !daysValid
                  ? isRTL ? "اختر أيام الدواء للحفظ" : "Pick the days to save"
                  : isRTL ? "صحّح التركيز للحفظ" : "Fix the strength to save"}
          </p>
        )}
        <button
          onClick={handleSave}
          disabled={!canSave}
          className="w-full py-4 rounded-2xl bg-primary text-primary-foreground font-bold text-lg disabled:opacity-50 flex items-center justify-center gap-2"
        >
          <Check className="w-5 h-5" />
          {t.save}
        </button>
      </div>
    </div>
  );
};

export default AddMedicationPage;
