import type { ActionPerformed, LocalNotificationSchema } from '@capacitor/local-notifications';
import { toast } from 'sonner';
import { store, initStore } from './store';
import { markSlotTaken, markSlotSkipped } from './dose-tracker';
import {
  rememberSkippedDose,
  removeDeliveredHandledDoseNotifications,
  rescheduleAllNotifications,
  snoozeNotification,
  SNOOZE_MINUTES,
  ymd,
  type NotificationExtra,
} from './notifications';

/** Ask the router to open a page (App.tsx listens for "app-shortcut"). */
function openRoute(route: string | undefined) {
  if (!route) return;
  // Give the router a moment to mount on a cold launch.
  setTimeout(() => {
    window.dispatchEvent(new CustomEvent('app-shortcut', { detail: route }));
  }, 300);
}

// ── Tap-to-confirm prompt ────────────────────────────────────────────────
// A plain tap on a dose notification opens the app on a confirm dialog
// (Taken / Snooze / Skip). The prompt is kept here so it survives a cold
// launch where the dialog component mounts after the tap was handled.
let pendingPrompt: LocalNotificationSchema | null = null;

export function takePendingDosePrompt(): LocalNotificationSchema | null {
  const p = pendingPrompt;
  pendingPrompt = null;
  return p;
}

async function ensureStoreLoaded() {
  if (store.getMedications().length === 0) {
    try { await initStore(); } catch { /* ignore */ }
  }
}

export type DoseChoice = 'taken' | 'skip' | 'snooze';

/** Apply Taken / Skip / Snooze to every dose a notification covers. */
export async function applyDoseChoice(n: LocalNotificationSchema, choice: DoseChoice) {
  const extra = (n?.extra || {}) as NotificationExtra;
  const isArabic = store.getSettings().language === 'ar';

  if (choice === 'snooze') {
    const minutes = extra.kind === 'measure' ? 15 : SNOOZE_MINUTES;
    await snoozeNotification(n, minutes);
    toast(isArabic ? `⏰ سنذكّرك بعد ${minutes} دقائق` : `⏰ We'll remind you in ${minutes} minutes`);
    return;
  }

  if (!extra.doses?.length) return;
  await ensureStoreLoaded();
  const date = extra.date || ymd(new Date());
  const names: string[] = [];
  for (const d of extra.doses) {
    if (choice === 'taken') {
      const res = await markSlotTaken(d.m, d.t, date);
      if (res) {
        names.push(res.name);
        if (res.lowStockMed) {
          toast.warning(isArabic
            ? `⚠️ مخزون ${res.lowStockMed.name} منخفض! متبقي ${res.lowStockMed.stock} فقط`
            : `⚠️ ${res.lowStockMed.name} is low! Only ${res.lowStockMed.stock} left`);
        }
      }
    } else {
      rememberSkippedDose(date, d.m, d.t);
      const res = await markSlotSkipped(d.m, d.t, date);
      if (res) names.push(res.name);
    }
  }
  window.dispatchEvent(new Event('doses-updated'));
  // Re-plan once for the whole group (not once per medication), then clear
  // reminders already on screen for doses that are now logged.
  try { await rescheduleAllNotifications(); } catch { /* ignore */ }
  await removeDeliveredHandledDoseNotifications(typeof n?.id === 'number' ? [n.id] : []);
  if (names.length > 0) {
    const list = names.join(isArabic ? '، ' : ', ');
    if (choice === 'taken') {
      toast.success(isArabic ? `✅ تم تسجيل: ${list}` : `✅ Logged: ${list}`);
    } else {
      toast(isArabic ? `تم تخطي: ${list}` : `Skipped: ${list}`);
    }
  }
}

/** Handles taps and buttons (Taken / Snooze / Skip / Open) on Dawaa+ notifications. */
export async function handleNotificationAction(action: ActionPerformed) {
  const n = action.notification;
  const extra = (n?.extra || {}) as NotificationExtra;

  if (action.actionId === 'dismiss') return;

  if (action.actionId === 'snooze') {
    await applyDoseChoice(n, 'snooze');
    return;
  }

  if (extra.kind === 'dose' && extra.doses?.length) {
    if (action.actionId === 'taken' || action.actionId === 'skip') {
      await applyDoseChoice(n, action.actionId);
      openRoute('/');
      return;
    }
    // Plain tap → open the app on the confirm dialog.
    await ensureStoreLoaded();
    openRoute('/');
    pendingPrompt = n;
    setTimeout(() => window.dispatchEvent(new Event('dose-prompt')), 400);
    return;
  }

  // Plain tap or "open" button → go to the relevant page.
  openRoute(extra.route);
}
