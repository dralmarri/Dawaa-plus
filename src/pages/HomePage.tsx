import { useState, useEffect, useRef, useMemo } from "react";
import { useNavigate, type NavigateFunction } from "react-router-dom";
import { Pill, Heart, CalendarDays, FlaskConical, Plus, Check, X, AlertTriangle, Clock, FileText, Bell, Sunrise, Sun, Moon, Droplet } from "lucide-react";
import { store } from "@/lib/store";
import { generateTodayDoses, markDoseTaken, markDoseMissed, undoDose } from "@/lib/dose-tracker";
import { format } from "date-fns";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import type { DoseRecord } from "@/types";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatTime12, formatDate } from "@/lib/time";
import { currentEscalation, escalationMessage, escalationUrl, markEscalationHandled } from "@/lib/escalation";
import { doseAmount } from "@/lib/medDisplay";

// Helper: classify a HH:mm time into morning/noon/evening with icon + label
function getTimeOfDay(time: string, isRTL: boolean) {
  const h = parseInt(time.split(":")[0] || "0", 10);
  if (h < 12) return { icon: Sunrise, label: isRTL ? "صباحاً" : "Morning", tint: "text-warning", bg: "bg-warning/10", border: "border-warning/30" };
  if (h < 17) return { icon: Sun, label: isRTL ? "ظهراً" : "Noon", tint: "text-summary-missed-foreground", bg: "bg-summary-missed", border: "border-summary-missed-foreground/30" };
  return { icon: Moon, label: isRTL ? "مساءً" : "Evening", tint: "text-primary", bg: "bg-primary/10", border: "border-primary/30" };
}

// Helper: time until next pending dose (in minutes)
function minutesUntil(time: string): number {
  const [h, m] = time.split(":").map(Number);
  const now = new Date();
  const target = new Date();
  target.setHours(h || 0, m || 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 60000);
}

const HomePage = () => {
  const navigate = useNavigate();
  const { t, isRTL } = useLanguage();
  const [todayDoses, setTodayDoses] = useState<DoseRecord[]>([]);
  const [dialogFilter, setDialogFilter] = useState<"scheduled" | "taken" | "missed" | null>(null);
  const [dismissedEscalation, setDismissedEscalation] = useState<string | null>(null);


  useEffect(() => {
    const doses = generateTodayDoses();
    setTodayDoses(doses);

    // Refresh every minute to auto-mark missed
    const interval = setInterval(() => {
      setTodayDoses(generateTodayDoses());
    }, 60 * 1000);

    // Refresh when a dose is logged from a notification button
    const onDosesUpdated = () => setTodayDoses(generateTodayDoses());
    window.addEventListener("doses-updated", onDosesUpdated);

    return () => {
      clearInterval(interval);
      window.removeEventListener("doses-updated", onDosesUpdated);
    };
  }, []);

  const today = format(new Date(), "yyyy-MM-dd");
  const scheduled = todayDoses.length;
  const taken = todayDoses.filter((d) => d.status === "taken").length;
  const missed = todayDoses.filter((d) => d.status === "missed").length;

  const handleTaken = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const { lowStockMed } = await markDoseTaken(id);
    setTodayDoses(generateTodayDoses());
    toast.success(isRTL ? "تم تسجيل الجرعة ✓" : "Dose recorded ✓", {
      action: {
        label: isRTL ? "تراجع" : "Undo",
        onClick: async () => {
          await undoDose(id);
          setTodayDoses(generateTodayDoses());
          toast(isRTL ? "تم التراجع — الجرعة لم تؤخذ" : "Reverted — dose not taken");
        },
      },
      duration: 6000,
    });
    if (lowStockMed) {
      toast.warning(
        isRTL
          ? `⚠️ مخزون ${lowStockMed.name} منخفض! متبقي ${lowStockMed.stock} فقط (${lowStockMed.percent}%)`
          : `⚠️ ${lowStockMed.name} stock is low! Only ${lowStockMed.stock} left (${lowStockMed.percent}%)`,
        { duration: 6000 }
      );
    }
  };

  const handleUndo = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    await undoDose(id);
    setTodayDoses(generateTodayDoses());
    toast(isRTL ? "تم التراجع — الجرعة لم تؤخذ" : "Reverted — dose not taken");
  };

  const handleMissed = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    await markDoseMissed(id);
    setTodayDoses(generateTodayDoses());
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const escalation = useMemo(() => currentEscalation(), [todayDoses]);
  const emergencyContact = store.getSettings().emergencyContact;

  const quickLinks = [
    { label: t.medications, icon: Pill, path: "/medications", color: "text-primary" },
    { label: t.labTests, icon: FlaskConical, path: "/lab-tests", color: "text-primary" },
    { label: t.bloodPressure, icon: Heart, path: "/blood-pressure", color: "text-heart" },
    { label: isRTL ? "قياس السكر" : "Blood Sugar", icon: Droplet, path: "/blood-sugar", color: "text-warning" },
    { label: t.appointments, icon: CalendarDays, path: "/appointments", color: "text-warning" },
    { label: isRTL ? "التقارير الصحية" : "Health Reports", icon: FileText, path: "/reports", color: "text-primary" },
  ];

  // Group doses by scheduled time
  const groupedDoses = useMemo(() => {
    // Filter out taken doses, only show pending and missed
    const notTaken = todayDoses.filter(d => d.status !== 'taken');
    const sorted = [...notTaken].sort((a, b) => {
      const statusOrder = { pending: 0, missed: 1, taken: 2 };
      const statusDiff = statusOrder[a.status] - statusOrder[b.status];
      if (statusDiff !== 0) return statusDiff;
      return a.scheduledTime.localeCompare(b.scheduledTime);
    });

    const groups: { time: string; doses: DoseRecord[] }[] = [];
    sorted.forEach(dose => {
      const last = groups[groups.length - 1];
      if (last && last.time === dose.scheduledTime) {
        last.doses.push(dose);
      } else {
        groups.push({ time: dose.scheduledTime, doses: [dose] });
      }
    });
    return groups;
  }, [todayDoses]);

  const settings = store.getSettings();
  const displayName = settings.userName || (isRTL ? "صديقنا" : "friend");
  const progressPct = scheduled > 0 ? Math.round((taken / scheduled) * 100) : 0;

  // Next pending dose for the hero card
  const nextDose = useMemo(() => {
    const pending = todayDoses
      .filter(d => d.status === "pending")
      .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
    return pending[0];
  }, [todayDoses]);

  const nextDoseMed = nextDose ? store.getMedications().find(m => m.id === nextDose.medicationId) : undefined;
  const minsLeft = nextDose ? minutesUntil(nextDose.scheduledTime) : 0;

  return (
    <div className="pb-28 px-4 pt-header overflow-x-hidden">
      {/* Branded fixed header (icon + name on one line) */}
      <div className="fixed top-0 left-0 right-0 z-40 bg-[hsl(var(--nav-bg))] safe-top border-b border-[hsl(var(--nav-border))]">
        <div className="flex items-center gap-2.5 px-3 py-3">
          <img
            src="/app-icon.png"
            alt=""
            className="w-9 h-9 rounded-xl object-cover shadow-sm border border-[hsl(var(--nav-border))]"
          />
          <h1 className="text-xl font-bold text-foreground" dir="ltr">Dawaa+</h1>
          <span className="text-xs text-muted-foreground">{isRTL ? "رفيقك الصحي" : "Your health companion"}</span>
        </div>
      </div>

      {/* Personalized greeting */}
      <div className="flex items-center justify-between gap-2 mb-5 mt-1">
        <div className="min-w-0">
          <p className="text-2xl font-bold text-foreground truncate">
            {isRTL ? `أهلاً، ${displayName} 👋` : `Hello, ${displayName} 👋`}
          </p>
          <p className="text-sm text-muted-foreground mt-1">{formatDate(new Date(), "EEEE, d MMMM yyyy", isRTL)}</p>
        </div>
      </div>

      {/* Missed-dose alert: the user chooses whether to message their emergency contact */}
      {escalation && escalation.key !== dismissedEscalation && emergencyContact && (
        <div className="mb-5 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
            <p className="font-semibold text-foreground text-sm leading-relaxed">
              {isRTL
                ? `فوّتّ جرعتين متتاليتين من ${escalation.medNames.join("، ")}.`
                : `You missed 2 doses in a row of ${escalation.medNames.join(", ")}.`}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <button
              onClick={() => {
                const msg = escalationMessage(emergencyContact, escalation.medNames, store.getSettings().userName, isRTL);
                markEscalationHandled(escalation.key);
                setDismissedEscalation(escalation.key);
                window.open(escalationUrl(emergencyContact, msg), "_blank");
              }}
              className="rounded-xl bg-destructive text-destructive-foreground py-2.5 font-semibold text-sm"
            >
              {isRTL ? `رسالة إلى ${emergencyContact.name}` : `Message ${emergencyContact.name}`}
            </button>
            <button
              onClick={() => { markEscalationHandled(escalation.key); setDismissedEscalation(escalation.key); }}
              className="rounded-xl border border-border bg-card py-2.5 font-semibold text-sm text-muted-foreground"
            >
              {isRTL ? "إخفاء" : "Dismiss"}
            </button>
          </div>
        </div>
      )}

      {/* Next dose hero */}
      {nextDose && (
        <div className="mt-4 rounded-3xl border-2 border-primary/30 bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-primary uppercase tracking-wide">
              {isRTL ? "الجرعة القادمة" : "Next dose"}
            </span>
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary">
              {formatTime12(nextDose.scheduledTime, isRTL)}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {nextDoseMed?.imageUrl ? (
              <img src={nextDoseMed.imageUrl} alt="" className="w-14 h-14 rounded-2xl object-cover border border-border" />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center">
                <Pill className="w-7 h-7 text-primary" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="font-bold text-foreground truncate">{nextDose.medicationName}</p>
              <p className="text-sm text-muted-foreground">
                {nextDoseMed ? doseAmount(nextDoseMed, isRTL) : ""}
              </p>
              {minsLeft > 0 && minsLeft < 24 * 60 && (
                <p className="text-xs text-primary font-medium mt-0.5">
                  {isRTL
                    ? `بعد ${minsLeft >= 60 ? `${Math.floor(minsLeft / 60)} س ${minsLeft % 60} د` : `${minsLeft} دقيقة`}`
                    : `in ${minsLeft >= 60 ? `${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m` : `${minsLeft}m`}`}
                </p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-4">
            <button
              onClick={(e) => handleTaken(nextDose.id, e)}
              className="rounded-xl bg-primary text-primary-foreground py-2.5 font-semibold text-sm flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
            >
              <Check className="w-4 h-4" />
              {isRTL ? "تم أخذها" : "Mark taken"}
            </button>
            <button
              onClick={(e) => handleMissed(nextDose.id, e)}
              className="rounded-xl border border-border bg-card py-2.5 font-semibold text-sm text-muted-foreground hover:border-summary-missed-foreground hover:text-summary-missed-foreground transition-colors"
            >
              {isRTL ? "تخطّي" : "Skip"}
            </button>
          </div>
        </div>
      )}

      {/* Summary */}
      <div className="mb-6 mt-6">
        <h2 className="text-lg font-bold text-foreground mb-3">{t.todaySummary}</h2>
        <div className="grid grid-cols-3 gap-3">
          <button onClick={() => setDialogFilter("scheduled")} className="bg-secondary rounded-2xl p-4 text-center hover:opacity-90 transition-opacity">
            <div className="text-3xl font-bold text-summary-schedule">{scheduled}</div>
            <div className="text-sm text-muted-foreground mt-1">{t.schedule}</div>
          </button>
          <button onClick={() => setDialogFilter("taken")} className="bg-summary-taken rounded-2xl p-4 text-center hover:opacity-90 transition-opacity">
            <div className="text-3xl font-bold text-summary-taken-foreground">{taken}</div>
            <div className="text-sm text-muted-foreground mt-1">{t.taken}</div>
          </button>
          <button onClick={() => setDialogFilter("missed")} className="bg-summary-missed rounded-2xl p-4 text-center hover:opacity-90 transition-opacity">
            <div className="text-3xl font-bold text-summary-missed-foreground">{missed}</div>
            <div className="text-sm text-muted-foreground mt-1">{t.missed}</div>
          </button>
        </div>
      </div>

      {/* Low Stock Alerts */}
      {(() => {
        const meds = store.getMedications();
        const lowStockMeds = meds.filter(m => {
          const initial = m.initialStock || m.stock;
          return initial > 0 && (m.stock / initial) <= 0.2;
        });
        if (lowStockMeds.length === 0) return null;
        return (
          <div className="mb-6 space-y-2">
            {lowStockMeds.map(m => (
              <div key={m.id} className="bg-warning/10 border border-warning/30 rounded-2xl p-4 flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-warning flex-shrink-0" />
                <p className="text-sm font-medium text-foreground">
                  {isRTL
                    ? `مخزون "${m.name}" منخفض — متبقي ${m.stock} فقط`
                    : `"${m.name}" stock is low — only ${m.stock} left`}
                </p>
              </div>
            ))}
          </div>
        );
      })()}
      <div className="grid grid-cols-2 gap-3 mb-6">
        {quickLinks.map((link) => (
          <button
            key={link.path}
            onClick={() => navigate(link.path)}
            className="bg-card rounded-2xl p-5 flex flex-col items-center gap-2 border border-border hover:border-primary/30 transition-colors"
          >
            <link.icon className={`w-7 h-7 ${link.color}`} />
            <span className="text-sm font-semibold text-foreground">{link.label}</span>
          </button>
        ))}
      </div>


      <DosesDialog
        open={dialogFilter !== null}
        onOpenChange={(o) => !o && setDialogFilter(null)}
        filter={dialogFilter}
        doses={todayDoses}
        isRTL={isRTL}
        t={t}
        onTaken={handleTaken}
        onMissed={handleMissed}
        onUndo={handleUndo}
      />




      <FloatingAddButton navigate={navigate} isRTL={isRTL} t={t} />
    </div>
  );
};

const FloatingAddButton = ({ navigate, isRTL, t }: { navigate: NavigateFunction; isRTL: boolean; t: Record<string, string> }) => {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const items = [
    { label: t.addMedication, icon: Pill, path: "/medications/add", color: "bg-primary" },
    { label: t.bloodPressure, icon: Heart, path: "/blood-pressure", color: "bg-heart" },
    { label: isRTL ? "قياس السكر" : "Blood Sugar", icon: Droplet, path: "/blood-sugar", color: "bg-warning" },
    { label: t.appointments, icon: CalendarDays, path: "/appointments", color: "bg-warning" },
    { label: t.labTests, icon: FlaskConical, path: "/lab-tests", color: "bg-primary" },
  ];

  return (
    <div ref={menuRef} className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+90px)] ltr:right-4 rtl:left-4 z-40">
      {open && (
        <div className="absolute bottom-16 ltr:right-0 rtl:left-0 flex flex-col items-end gap-3 mb-2 animate-in fade-in slide-in-from-bottom-4 duration-200">
          {items.map((item) => (
            <button
              key={item.path}
              onClick={() => { setOpen(false); navigate(item.path); }}
              className="flex items-center gap-3"
            >
              <span className="text-sm font-semibold text-foreground bg-card border border-border rounded-xl px-3 py-2 shadow-md whitespace-nowrap">
                {item.label}
              </span>
              <span className={`w-11 h-11 rounded-full ${item.color} text-white flex items-center justify-center shadow-lg`}>
                <item.icon className="w-5 h-5" />
              </span>
            </button>
          ))}
        </div>
      )}
      <button
        onClick={() => setOpen(!open)}
        className={`w-14 h-14 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center transition-transform duration-200 ${open ? "rotate-45" : ""}`}
      >
        <Plus className="w-7 h-7" />
      </button>
    </div>
  );
};

const DosesDialog = ({
  open,
  onOpenChange,
  filter,
  doses,
  isRTL,
  t,
  onTaken,
  onMissed,
  onUndo,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  filter: "scheduled" | "taken" | "missed" | null;
  doses: DoseRecord[];
  isRTL: boolean;
  t: Record<string, string>;
  onTaken: (id: string, e: React.MouseEvent) => void;
  onMissed: (id: string, e: React.MouseEvent) => void;
  onUndo: (id: string, e: React.MouseEvent) => void;
}) => {
  const filtered = useMemo(() => {
    if (!filter) return [];
    const list = filter === "scheduled" ? doses : doses.filter((d) => d.status === filter);
    return [...list].sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
  }, [filter, doses]);

  const title =
    filter === "scheduled"
      ? t.schedule
      : filter === "taken"
      ? t.taken
      : filter === "missed"
      ? t.missed
      : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" dir={isRTL ? "rtl" : "ltr"}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {filtered.length === 0 ? (
          <p className="text-center text-muted-foreground py-6 text-sm">
            {isRTL ? "لا توجد جرعات" : "No doses"}
          </p>
        ) : (
          <div className="space-y-3 max-h-[65vh] overflow-y-auto pr-1">
            {filtered.map((dose) => {
              const med = store.getMedications().find((m) => m.id === dose.medicationId);
              const isPending = dose.status === "pending";
              const isMissed = dose.status === "missed";
              const borderClass = isPending
                ? "border-2 border-primary/30"
                : isMissed
                ? "border border-summary-missed"
                : "border border-summary-taken";
              const headerLabel = isPending
                ? isRTL ? "جرعة مجدولة" : "Scheduled dose"
                : isMissed
                ? isRTL ? "جرعة فائتة" : "Missed dose"
                : isRTL ? "تم أخذها" : "Taken";
              return (
                <div key={dose.id} className={`rounded-3xl bg-card p-4 shadow-sm ${borderClass}`}>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-primary uppercase tracking-wide">
                      {headerLabel}
                    </span>
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary">
                      {formatTime12(dose.scheduledTime, isRTL)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {med?.imageUrl ? (
                      <img src={med.imageUrl} alt="" className="w-14 h-14 rounded-2xl object-cover border border-border" />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center">
                        <Pill className="w-7 h-7 text-primary" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-foreground truncate">{dose.medicationName}</p>
                      <p className="text-sm text-muted-foreground">
                        {med ? doseAmount(med, isRTL) : ""}
                      </p>
                    </div>
                  </div>
                  {isPending ? (
                    <div className="grid grid-cols-2 gap-2 mt-4">
                      <button
                        onClick={(e) => onTaken(dose.id, e)}
                        className="rounded-xl bg-primary text-primary-foreground py-2.5 font-semibold text-sm flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
                      >
                        <Check className="w-4 h-4" />
                        {isRTL ? "تم أخذها" : "Mark taken"}
                      </button>
                      <button
                        onClick={(e) => onMissed(dose.id, e)}
                        className="rounded-xl border border-border bg-card py-2.5 font-semibold text-sm text-muted-foreground hover:border-summary-missed-foreground hover:text-summary-missed-foreground transition-colors"
                      >
                        {isRTL ? "تخطّي" : "Skip"}
                      </button>
                    </div>
                  ) : isMissed ? (
                    <div className="grid grid-cols-2 gap-2 mt-4">
                      <button
                        onClick={(e) => onTaken(dose.id, e)}
                        className="rounded-xl bg-primary text-primary-foreground py-2.5 font-semibold text-sm flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
                      >
                        <Check className="w-4 h-4" />
                        {isRTL ? "تم أخذها" : "Taken"}
                      </button>
                      <button
                        onClick={(e) => onMissed(dose.id, e)}
                        className="rounded-xl bg-summary-missed text-summary-missed-foreground py-2.5 font-semibold text-sm flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
                      >
                        <X className="w-4 h-4" />
                        {isRTL ? "فائتة" : "Missed"}
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 mt-4">
                      <div className="rounded-xl bg-primary text-primary-foreground py-2.5 font-semibold text-sm flex items-center justify-center gap-1.5">
                        <Check className="w-4 h-4" />
                        {isRTL ? "تم أخذها" : "Taken"}
                      </div>
                      <button
                        onClick={(e) => onUndo(dose.id, e)}
                        className="rounded-xl border border-border bg-card py-2.5 font-semibold text-sm text-muted-foreground hover:border-primary hover:text-primary transition-colors"
                      >
                        {isRTL ? "تراجع" : "Undo"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default HomePage;

