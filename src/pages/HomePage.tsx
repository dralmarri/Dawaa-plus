import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Pill, Heart, CalendarDays, FlaskConical, Check, AlertTriangle, FileText, Sunrise, Sun, Moon, Droplet, MapPin, ChevronLeft } from "lucide-react";
import { store } from "@/lib/store";
import { generateTodayDoses, markDoseTaken, markDoseMissed, undoDose } from "@/lib/dose-tracker";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import type { DoseRecord } from "@/types";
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

  const handleMissed = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    await markDoseMissed(id);
    setTodayDoses(generateTodayDoses());
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const escalation = useMemo(() => currentEscalation(), [todayDoses]);
  const emergencyContact = store.getSettings().emergencyContact;

  // Quick services grid (2 per row), in the order of the design guide
  const quickLinks = [
    { label: t.medications, icon: Pill, path: "/medications", color: "text-primary", bg: "bg-primary/10" },
    { label: t.labTests, icon: FlaskConical, path: "/lab-tests", color: "text-info", bg: "bg-info/10" },
    { label: isRTL ? "قياس السكر" : "Blood Sugar", icon: Droplet, path: "/blood-sugar", color: "text-warning", bg: "bg-warning/10" },
    { label: t.bloodPressure, icon: Heart, path: "/blood-pressure", color: "text-heart", bg: "bg-heart/10" },
    { label: t.appointments, icon: CalendarDays, path: "/appointments", color: "text-success", bg: "bg-success/10" },
    { label: isRTL ? "التقارير الصحية" : "Health Reports", icon: FileText, path: "/reports", color: "text-primary", bg: "bg-primary/10" },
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
      {/* TopAppBar: app icon and its current name */}
      <div className="fixed top-0 left-0 right-0 z-40 bg-card safe-top border-b border-border">
        <div className="flex items-center gap-2.5 px-4 py-3 min-h-[3.75rem]">
          <img
            src="/app-icon.png"
            alt=""
            className="w-9 h-9 rounded-xl object-cover shadow-sm border border-border"
          />
          <h1 className="text-xl font-bold text-foreground" dir="ltr">Dawaa+</h1>
          <span className="text-xs text-muted-foreground">{isRTL ? "رفيقك الصحي" : "Your health companion"}</span>
        </div>
      </div>

      {/* Personalized greeting */}
      <div className="flex items-center justify-between gap-2 mb-5 mt-2">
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
        <div className="mb-6 rounded-2xl border border-primary/30 bg-card p-4 shadow-sm">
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
              className="rounded-xl bg-primary text-primary-foreground py-3 font-semibold text-base flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
            >
              <Check className="w-5 h-5" />
              {isRTL ? "تم أخذها" : "Mark taken"}
            </button>
            <button
              onClick={(e) => handleMissed(nextDose.id, e)}
              className="rounded-xl border border-border bg-surface-low py-3 font-semibold text-base text-muted-foreground hover:border-summary-missed-foreground hover:text-summary-missed-foreground transition-colors"
            >
              {isRTL ? "تخطّي" : "Skip"}
            </button>
          </div>
        </div>
      )}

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
      <h2 className="text-lg font-bold text-foreground mb-3">{isRTL ? "الخدمات" : "Services"}</h2>
      <div className="grid grid-cols-2 gap-3 mb-3">
        {quickLinks.map((link) => (
          <button
            key={link.path}
            onClick={() => navigate(link.path)}
            className="bg-card rounded-2xl p-4 min-h-[7.5rem] flex flex-col items-center justify-center gap-2.5 border border-border shadow-sm hover:border-primary/40 active:scale-[0.98] transition"
          >
            <span className={`w-12 h-12 rounded-2xl ${link.bg} flex items-center justify-center`}>
              <link.icon className={`w-6 h-6 ${link.color}`} />
            </span>
            <span className="text-base font-semibold text-foreground text-center leading-snug">{link.label}</span>
          </button>
        ))}
      </div>

      <button
        onClick={() => navigate("/pharmacies")}
        className="w-full bg-card rounded-2xl p-4 mb-6 flex items-center gap-3 border border-border shadow-sm hover:border-primary/40 active:scale-[0.99] transition text-start"
      >
        <span className="w-12 h-12 shrink-0 rounded-2xl bg-primary/10 flex items-center justify-center">
          <MapPin className="w-6 h-6 text-primary" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-base font-bold text-foreground">{isRTL ? "الصيدليات القريبة والمناوبة" : "Nearby & On-duty Pharmacies"}</span>
          <span className="block text-sm text-muted-foreground">{isRTL ? "أقرب الصيدليات إليك وساعات عملها" : "The closest pharmacies and their hours"}</span>
        </span>
        <ChevronLeft className={`w-5 h-5 text-muted-foreground shrink-0 ${isRTL ? "" : "rotate-180"}`} />
      </button>


    </div>
  );
};

export default HomePage;
