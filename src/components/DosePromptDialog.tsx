import { useEffect, useState } from "react";
import type { LocalNotificationSchema } from "@capacitor/local-notifications";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatConcentration } from "@/lib/concentration";
import { store } from "@/lib/store";
import { formatTime12 } from "@/lib/time";
import { applyDoseChoice, takePendingDosePrompt, type DoseChoice } from "@/lib/notificationActions";
import { SNOOZE_MINUTES, doseDetail, type NotificationExtra } from "@/lib/notifications";

/**
 * Opened when the user taps a medication notification: confirm the dose
 * right away (Taken / Snooze / Skip) without hunting for it in the app.
 */
const DosePromptDialog = () => {
  const { isRTL } = useLanguage();
  const [notif, setNotif] = useState<LocalNotificationSchema | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const show = () => {
      const p = takePendingDosePrompt();
      if (p) setNotif(p);
    };
    show(); // cold launch: the tap may have been handled before we mounted
    window.addEventListener("dose-prompt", show);
    return () => window.removeEventListener("dose-prompt", show);
  }, []);

  if (!notif) return null;
  const extra = (notif.extra || {}) as NotificationExtra;
  const meds = store.getMedications();
  const items = (extra.doses || [])
    .map((d) => ({ med: meds.find((m) => m.id === d.m), time: d.t }))
    .filter((x) => x.med);
  const time = extra.doses?.[0]?.t;

  const choose = async (choice: DoseChoice) => {
    if (busy) return;
    setBusy(true);
    try {
      await applyDoseChoice(notif, choice);
    } finally {
      setBusy(false);
      setNotif(null);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) setNotif(null); }}>
      <DialogContent className="max-w-sm" dir={isRTL ? "rtl" : "ltr"}>
        <DialogHeader>
          <DialogTitle className="text-center">
            💊 {isRTL ? "هل أخذت جرعتك؟" : "Did you take your dose?"}
          </DialogTitle>
          {time && (
            <DialogDescription className="text-center">
              {isRTL ? `جرعة الساعة ${formatTime12(time, true)}` : `${formatTime12(time, false)} dose`}
            </DialogDescription>
          )}
        </DialogHeader>

        <div className="space-y-2">
          {items.map(({ med }) => (
            <div key={med!.id} className="rounded-xl border border-border bg-card px-3 py-2">
              <p className="font-semibold text-foreground">
                {med!.name}{med!.concentration ? ` ${formatConcentration(med!.concentration, isRTL)}` : ""}
              </p>
              <p className="text-sm text-muted-foreground">
                {doseDetail(med!, isRTL)}
              </p>
            </div>
          ))}
        </div>

        <div className="grid gap-2 pt-2">
          <button disabled={busy} onClick={() => choose("taken")}
            className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-bold">
            ✅ {isRTL ? "تم أخذها" : "Taken"}
          </button>
          <button disabled={busy} onClick={() => choose("snooze")}
            className="w-full py-3 rounded-xl border border-primary text-primary font-semibold">
            ⏰ {isRTL ? `ذكّرني بعد ${SNOOZE_MINUTES} دقائق` : `Remind me in ${SNOOZE_MINUTES} min`}
          </button>
          <button disabled={busy} onClick={() => choose("skip")}
            className="w-full py-2.5 rounded-xl text-destructive font-semibold">
            {isRTL ? "تخطي هذه الجرعة" : "Skip this dose"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default DosePromptDialog;
