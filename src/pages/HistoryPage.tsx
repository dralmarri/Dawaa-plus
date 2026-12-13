import { useState, useMemo, useEffect } from "react";
import { CalendarDays, Check, X, Clock, Pill, RotateCcw } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { store } from "@/lib/store";
import { generateTodayDoses, markDoseTaken, markDoseMissed, undoDose } from "@/lib/dose-tracker";
import EmptyState from "@/components/EmptyState";
import AdherenceStats from "@/components/AdherenceStats";
import { useLanguage } from "@/contexts/LanguageContext";
import { format } from "date-fns";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { formatTime12, formatDate as formatLocalDate } from "@/lib/time";
import type { DoseRecord } from "@/types";

const HistoryPage = () => {
  const { t, isRTL } = useLanguage();

  const [records, setRecords] = useState(() => {
    generateTodayDoses();
    return store.getDoseRecords();
  });
  const [filter, setFilter] = useState<"all" | "taken" | "missed">("all");
  const [adherencePeriod, setAdherencePeriod] = useState<"week" | "month">("week");
  const [resetOpen, setResetOpen] = useState(false);
  const [change, setChange] = useState<{ rec: DoseRecord; to: "taken" | "missed" } | null>(null);

  const refresh = () => setRecords([...store.getDoseRecords()]);


  // Group records by date
  const grouped = useMemo(() => {
    const filtered = filter === "all" ? records : records.filter(r => r.status === filter);
    const groups: Record<string, typeof records> = {};
    
    filtered.forEach(r => {
      if (!groups[r.date]) groups[r.date] = [];
      groups[r.date].push(r);
    });

    // Sort dates descending
    return Object.entries(groups)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, recs]) => ({
        date,
        records: recs.sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime)),
      }));
  }, [records, filter]);

  const totalTaken = records.filter(r => r.status === "taken").length;
  const totalMissed = records.filter(r => r.status === "missed").length;
  const totalPending = records.filter(r => r.status === "pending").length;

  const filterLabels = {
    all: isRTL ? "الكل" : "All",
    taken: isRTL ? "تم أخذها" : "Taken",
    missed: isRTL ? "فائتة" : "Missed",
  };

  const formatDate = (dateStr: string) => {
    const today = format(new Date(), "yyyy-MM-dd");
    const yesterday = format(new Date(Date.now() - 86400000), "yyyy-MM-dd");
    if (dateStr === today) return isRTL ? "اليوم" : "Today";
    if (dateStr === yesterday) return isRTL ? "أمس" : "Yesterday";
    try {
      return formatLocalDate(dateStr, "EEEE d MMMM yyyy", isRTL);
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="pb-28 pt-header overflow-x-hidden">
      <PageHeader title={t.doseHistory} showBack />

      {/* Adherence stats */}
      <div className="px-4 mb-4">
        <AdherenceStats
          period={adherencePeriod}
          onTogglePeriod={() => setAdherencePeriod((p) => (p === "week" ? "month" : "week"))}
        />
      </div>

      {/* Summary bar */}
      {records.length > 0 && (
        <div className="px-4 mb-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-summary-taken rounded-2xl p-4 text-center">
              <div className="text-3xl font-bold text-summary-taken-foreground">{totalTaken}</div>
              <div className="text-sm text-muted-foreground mt-1">{t.taken}</div>
            </div>
            <div className="bg-summary-missed rounded-2xl p-4 text-center">
              <div className="text-3xl font-bold text-summary-missed-foreground">{totalMissed}</div>
              <div className="text-sm text-muted-foreground mt-1">{t.missed}</div>
            </div>
            <div className="bg-secondary rounded-2xl p-4 text-center">
              <div className="text-3xl font-bold text-summary-schedule">{totalPending}</div>
              <div className="text-sm text-muted-foreground mt-1">{isRTL ? "معلقة" : "Pending"}</div>
            </div>
          </div>
        </div>
      )}

      {/* Filter chips */}
      {records.length > 0 && (
        <div className="px-4 flex items-center gap-2 mb-4">
          <div className="flex-1 flex gap-2 flex-wrap">
            {(["all", "taken", "missed"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
                  filter === f
                    ? "bg-chip-active text-chip-active-foreground border-chip-active"
                    : "bg-chip text-chip-foreground border-border"
                }`}
              >
                {filterLabels[f]}
              </button>
            ))}
          </div>
        </div>
      )}

      {records.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="w-16 h-16" />}
          title={t.noHistory}
          subtitle={isRTL ? "سيظهر سجل الجرعات هنا عند إضافة أدوية" : "Dose history will appear here when you add medications"}
        />
      ) : grouped.length === 0 ? (
        <div className="px-4">
          <p className="text-center text-muted-foreground py-8">
            {isRTL ? "لا توجد نتائج لهذا الفلتر" : "No results for this filter"}
          </p>
        </div>
      ) : (
        <div className="px-4 space-y-4">
          {grouped.map(({ date, records: dayRecords }) => (
            <div key={date}>
              <h3 className="text-sm font-bold text-muted-foreground mb-2">{formatDate(date)}</h3>
              <div className="bg-card rounded-3xl border-2 border-primary/30 shadow-sm divide-y divide-border">
                {dayRecords.map((rec) => (
                  <div key={rec.id} className="flex items-center justify-between gap-3 p-4">
                    <div className="flex items-center gap-4 flex-1 min-w-0">
                      <div className="w-16 h-16 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <Pill className="w-7 h-7 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-lg font-bold text-foreground truncate">{rec.medicationName}</p>
                        <p className="text-sm text-muted-foreground">
                          {formatTime12(rec.scheduledTime, isRTL)}
                          {rec.takenAt && ` → ${formatTime12(rec.takenAt, isRTL)}`}
                        </p>
                      </div>
                    </div>
                    {rec.status === "missed" ? (
                      <button
                        onClick={() => setChange({ rec, to: "taken" })}
                        className="rounded-xl bg-summary-missed text-summary-missed-foreground py-2.5 px-5 font-semibold text-sm flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
                        title={isRTL ? "اضغط لتسجيلها كمأخوذة" : "Click to mark as taken"}
                      >
                        <X className="w-4 h-4" />
                        {isRTL ? "فائتة" : "Missed"}
                      </button>
                    ) : rec.status === "taken" ? (
                      <button
                        onClick={() => setChange({ rec, to: "missed" })}
                        className="rounded-xl bg-primary text-primary-foreground py-2.5 px-5 font-semibold text-sm flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
                        title={isRTL ? "اضغط لتغييرها إلى فائتة" : "Click to mark as missed"}
                      >
                        <Check className="w-4 h-4" />
                        {isRTL ? "تم أخذها" : "Taken"}
                      </button>

                    ) : (
                      <span className="rounded-xl bg-secondary text-summary-schedule py-2.5 px-5 font-semibold text-sm flex items-center justify-center gap-1.5">
                        <Clock className="w-4 h-4" />
                        {isRTL ? "معلقة" : "Pending"}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {records.length > 0 && (
        <div className="px-4 mt-10">
          <button
            onClick={() => setResetOpen(true)}
            className="w-full py-3 rounded-2xl text-sm font-medium border border-destructive/60 text-destructive hover:bg-destructive/10 transition-colors flex items-center justify-center gap-1.5"
            aria-label={t.resetCounter}
          >
            <RotateCcw className="w-4 h-4" />
            {isRTL ? "تصفير سجل الجرعات" : "Reset dose history"}
          </button>
        </div>
      )}

      <AlertDialog open={!!change} onOpenChange={(o) => { if (!o) setChange(null); }}>
        <AlertDialogContent dir={isRTL ? "rtl" : "ltr"}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {change?.to === "taken"
                ? (isRTL ? "تسجيل الجرعة كمأخوذة؟" : "Mark this dose as taken?")
                : (isRTL ? "تغيير الجرعة إلى فائتة؟" : "Change this dose to missed?")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {change && (isRTL
                ? `${change.rec.medicationName}، ${formatDate(change.rec.date)} الساعة ${formatTime12(change.rec.scheduledTime, true)}. ${change.to === "taken" ? "سيُخصم من المخزون." : "سيُعاد إلى المخزون."}`
                : `${change.rec.medicationName}, ${formatDate(change.rec.date)} at ${formatTime12(change.rec.scheduledTime, false)}. ${change.to === "taken" ? "It will be taken off your stock." : "It will be added back to your stock."}`)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{isRTL ? "إلغاء" : "Cancel"}</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!change) return;
                if (change.to === "taken") {
                  await markDoseTaken(change.rec.id);
                  toast.success(isRTL ? "تم تسجيل الجرعة ✓" : "Dose recorded ✓");
                } else {
                  await markDoseMissed(change.rec.id);
                  toast(isRTL ? "تم التغيير إلى فائتة" : "Marked as missed");
                }
                setChange(null);
                refresh();
              }}
            >
              {isRTL ? "تأكيد" : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent dir={isRTL ? "rtl" : "ltr"}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t.resetCounter}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isRTL
                ? "سيتم حذف جميع سجلات الجرعات. لا يمكن التراجع عن هذا الإجراء."
                : "This will clear all dose records. This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {isRTL ? "إلغاء" : "Cancel"}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                await store.clearDoseRecords();
                refresh();
                setResetOpen(false);
                toast.success(isRTL ? "تم تصفير العداد" : "Counter reset");
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isRTL ? "تصفير" : "Reset"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default HistoryPage;
