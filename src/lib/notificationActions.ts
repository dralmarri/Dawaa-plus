import type { ActionPerformed } from '@capacitor/local-notifications';
import { toast } from 'sonner';
import { store, initStore } from './store';
import { markSlotTaken, markSlotSkipped } from './dose-tracker';
import {
  rememberSkippedDose,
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

/** Handles taps and buttons (Taken / Snooze / Skip / Open) on Dawaa+ notifications. */
export async function handleNotificationAction(action: ActionPerformed) {
  const n = action.notification;
  const extra = (n?.extra || {}) as NotificationExtra;
  const isArabic = store.getSettings().language === 'ar';

  if (action.actionId === 'dismiss') return;

  if (action.actionId === 'snooze') {
    const minutes = extra.kind === 'measure' ? 15 : SNOOZE_MINUTES;
    await snoozeNotification(n, minutes);
    toast(isArabic ? `⏰ سنذكّرك بعد ${minutes} دقيقة` : `⏰ We'll remind you in ${minutes} minutes`);
    return;
  }

  if (extra.kind === 'dose' && extra.doses?.length && (action.actionId === 'taken' || action.actionId === 'skip')) {
    // On a cold launch the local cache may not be loaded yet.
    if (store.getMedications().length === 0) {
      try { await initStore(); } catch { /* ignore */ }
    }
    const date = extra.date || ymd(new Date());
    const names: string[] = [];
    for (const d of extra.doses) {
      if (action.actionId === 'taken') {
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
    rescheduleAllNotifications().catch(() => {});
    if (names.length > 0) {
      const list = names.join(isArabic ? '، ' : ', ');
      if (action.actionId === 'taken') {
        toast.success(isArabic ? `✅ تم تسجيل: ${list}` : `✅ Logged: ${list}`);
      } else {
        toast(isArabic ? `تم تخطي: ${list}` : `Skipped: ${list}`);
      }
    }
    openRoute('/');
    return;
  }

  // Plain tap or "open" button → go to the relevant page.
  openRoute(extra.route);
}
