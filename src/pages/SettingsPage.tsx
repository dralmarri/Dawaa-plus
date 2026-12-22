import { useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import AuthPage from "@/pages/AuthPage";
import PageHeader from "@/components/PageHeader";
import { Share2, FileText, Shield, Mail, LogOut, LogIn, ChevronRight, ChevronLeft, Moon, Trash2, MessageCircle, Send, Copy, X, Globe, Smartphone, Bell, Languages, Siren, Palette, Type, Pencil, User, Check } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { store } from "@/lib/store";
import ReminderLeadPicker from "@/components/ReminderLeadPicker";
import { parseLead, medLeadToStore, MED_LEAD_MAX } from "@/lib/reminderLead";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme, ACCENTS, FONT_SIZES, type Accent, type FontSize } from "@/contexts/ThemeContext";
import UserProfileDialog from "@/components/UserProfileDialog";
import { supabase } from "@/integrations/supabase/client";
import { requestNotificationPermission, scheduleMedicationNotifications, getPermissionStatus } from "@/lib/notifications";

import { toast } from "sonner";
import type { AppSettings } from "@/types";

const SettingsPage = ({ onSwitchToAuth }: { onSwitchToAuth?: () => void }) => {
  const navigate = useNavigate();
  const { t, lang, setLang, isRTL } = useLanguage();
  const { logOut, user } = useAuth();
  const { theme, toggleTheme, accent, setAccent, fontSize, setFontSize } = useTheme();
  const [settings, setSettings] = useState<AppSettings>(store.getSettings());
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleteInput, setDeleteInput] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [signOutConfirm, setSignOutConfirm] = useState(false);
  const [showAuthOverlay, setShowAuthOverlay] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  

  const SHARE_URL = "https://dawaaplus.net";
  const APP_STORE_URL = "https://apps.apple.com/app/dawaa-plus/id6759831259";
  const SHARE_TEXT = isRTL
    ? "جرب تطبيق دواء+ لإدارة أدويتك وصحتك"
    : "Try dawaa+ app to manage your medications and health";

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      const { error } = await supabase.functions.invoke("delete-account");
      if (error) throw error;
      // Clear local data
      try {
        const { Preferences } = await import("@capacitor/preferences");
        await Preferences.clear();
      } catch {
        localStorage.clear();
      }
      toast.success(t.deleteAccountSuccess);
      await logOut().catch(() => {});
      window.location.href = "/auth";
    } catch (e) {
      toast.error(t.deleteAccountError);
      setDeleting(false);
    }
  };

  const update = async (partial: Partial<AppSettings>) => {
    const next = { ...settings, ...partial };
    setSettings(next);
    await store.saveSettings(next);
    if (
      partial.notifications !== undefined ||
      partial.reminderBefore !== undefined ||
      partial.bpReminders !== undefined ||
      partial.bpCustomTimes !== undefined ||
      partial.bloodSugarReminders !== undefined ||
      partial.bloodSugarCustomTimes !== undefined
    ) {
      if (next.notifications || next.bpReminders || next.bloodSugarReminders) {
        const granted = await requestNotificationPermission();
        if (granted) {
          const count = await scheduleMedicationNotifications();
          toast.success(isRTL ? `تم تفعيل التنبيهات (${count} تنبيه مجدول)` : `Notifications enabled (${count} scheduled)`);
        } else {
          toast.error(isRTL ? 'يرجى السماح بالتنبيهات من الإعدادات' : 'Please allow notifications in settings');
          const off = { ...next, notifications: false, bpReminders: false, bloodSugarReminders: false };
          setSettings(off);
          store.saveSettings(off);
        }
      } else {
        await scheduleMedicationNotifications();
      }
    }
  };

  const Chevron = isRTL ? ChevronLeft : ChevronRight;

  const handleShareApp = () => {
    setShareOpen(true);
  };

  const shareWithSystem = async (url: string, text: string) => {
    const title = "dawaa+";
    setShareOpen(false);
    try {
      const { Share } = await import("@capacitor/share");
      const can = await Share.canShare();
      if (can.value) {
        await Share.share({ title, text, url, dialogTitle: title });
        return;
      }
    } catch {
      /* not in native app */
    }
    try {
      if (navigator.share) {
        await navigator.share({ title, text, url });
        return;
      }
    } catch {
      /* user cancelled */
    }
    // Fallback: reopen modal so user can use link options
    setShareOpen(true);
  };

  const shareWebLink = () => shareWithSystem(SHARE_URL, SHARE_TEXT);
  const shareAppStoreLink = () =>
    shareWithSystem(
      APP_STORE_URL,
      isRTL
        ? `${SHARE_TEXT}\nحمّل التطبيق من متجر آبل:`
        : `${SHARE_TEXT}\nDownload from the App Store:`
    );




  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(SHARE_URL);
      toast.success(isRTL ? "تم نسخ الرابط" : "Link copied!");
    } catch {
      toast.error(isRTL ? "تعذر النسخ" : "Copy failed");
    }
  };



  const menuItems = [
    
    { icon: Share2, label: t.shareApp, action: handleShareApp },
  ];

  const APP_VERSION = "1.1.5";

  const aboutItems = [
    { icon: Shield, label: t.privacyPolicy, path: "/privacy" },
    { icon: FileText, label: t.termsOfUse, path: "/terms" },
    { icon: Mail, label: t.contactUs, action: () => navigate("/contact") },
  ];

  // Colour swatches (hex is only for the preview dot; the app uses the CSS variables)
  const accentSwatches: Record<Accent, { hex: string; ar: string; en: string }> = {
    blue: { hex: "#137fec", ar: "أزرق", en: "Blue" },
    navy: { hex: "#1e3a8a", ar: "كحلي", en: "Navy" },
    brown: { hex: "#7c5a3a", ar: "بني دافئ", en: "Warm brown" },
    sky: { hex: "#0b8fcf", ar: "أزرق فاتح", en: "Light blue" },
    orange: { hex: "#e8670c", ar: "برتقالي", en: "Orange" },
  };
  const fontSizeLabels: Record<FontSize, { ar: string; en: string; sample: string }> = {
    normal: { ar: "عادي", en: "Normal", sample: "text-sm" },
    large: { ar: "كبير", en: "Large", sample: "text-base" },
    xl: { ar: "كبير جداً", en: "Extra large", sample: "text-lg" },
  };

  const sectionTitle = (text: string) => (
    <h3 className="text-sm font-bold text-muted-foreground px-1 mb-2 mt-2">{text}</h3>
  );

  const Switch = ({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) => (
    <button onClick={onToggle} role="switch" aria-checked={on} aria-label={label}
      className={`w-12 h-7 rounded-full transition-colors relative flex-shrink-0 ${on ? "bg-primary" : "bg-border"}`}>
      <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-card shadow transition-all ${on ? "ltr:right-0.5 rtl:left-0.5" : "ltr:left-0.5 rtl:right-0.5"}`} />
    </button>
  );

  if (showAuthOverlay) {
    return <AuthPage onSkip={() => setShowAuthOverlay(false)} onSignedIn={() => setShowAuthOverlay(false)} />;
  }

  return (
    <div className="pb-28 pt-header overflow-x-hidden">
      <PageHeader title={isRTL ? "الملف الشخصي والإعدادات" : "Profile & Settings"} />

      <div className="px-4 space-y-5 mt-2">
        {/* Profile card */}
        <div className="bg-card rounded-2xl border border-border shadow-sm p-4 flex items-center gap-3">
          <div className="w-14 h-14 rounded-full bg-primary-fixed flex items-center justify-center flex-shrink-0">
            <User className="w-7 h-7 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-lg font-bold text-foreground truncate">
              {settings.userName || (isRTL ? "مستخدم دواء+" : "Dawaa+ user")}
            </p>
            {user ? (
              <p className="text-sm text-muted-foreground truncate" dir="ltr" style={{ textAlign: isRTL ? "right" : "left" }}>{user.email}</p>
            ) : (
              <p className="text-sm text-muted-foreground">{isRTL ? "وضع الضيف (بدون حساب)" : "Guest mode (no account)"}</p>
            )}
          </div>
          <button onClick={() => setProfileOpen(true)}
            className="h-10 px-3 rounded-xl bg-primary-fixed text-primary font-semibold text-sm flex items-center gap-1.5 flex-shrink-0">
            <Pencil className="w-4 h-4" />
            {isRTL ? "تعديل" : "Edit"}
          </button>
        </div>

        {/* Login button shown directly under the profile card for guest users */}
        {!user && (
          <button onClick={() => navigate("/auth", { state: { fromSettings: true } })}
            className="bg-card rounded-2xl border border-primary w-full flex items-center justify-between px-5 py-4">
            <div className="flex items-center gap-3">
              <LogIn className="w-5 h-5 text-primary" />
              <span className="text-primary font-bold">{isRTL ? "تسجيل الدخول للمزامنة" : "Sign in to sync"}</span>
            </div>
            <Chevron className="w-5 h-5 text-muted-foreground" />
          </button>
        )}

        {/* Appearance & colours */}
        <div>
          {sectionTitle(isRTL ? "المظهر والألوان" : "Appearance & colours")}
          <div className="bg-card rounded-2xl border border-border shadow-sm divide-y divide-border overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4">
              <div className="flex items-center gap-3 min-w-0">
                <Moon className="w-5 h-5 text-primary flex-shrink-0" />
                <p className="text-foreground font-medium">{t.darkMode}</p>
              </div>
              <Switch on={theme === "dark"} onToggle={toggleTheme} label={t.darkMode} />
            </div>
            <div className="px-5 py-4">
              <div className="flex items-center gap-3 mb-3">
                <Palette className="w-5 h-5 text-primary flex-shrink-0" />
                <p className="text-foreground font-medium">{isRTL ? "لون التطبيق" : "App colour"}</p>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {ACCENTS.map((a) => {
                  const sw = accentSwatches[a];
                  const active = accent === a;
                  return (
                    <button key={a} onClick={() => setAccent(a)} aria-pressed={active}
                      className="flex flex-col items-center gap-1.5 min-w-0">
                      <span className={`w-10 h-10 rounded-full flex items-center justify-center ring-offset-2 ring-offset-card ${active ? "ring-2 ring-foreground" : ""}`}
                        style={{ backgroundColor: sw.hex }}>
                        {active && <Check className="w-5 h-5 text-white" />}
                      </span>
                      <span className={`text-xs text-center leading-tight ${active ? "text-foreground font-bold" : "text-muted-foreground"}`}>
                        {isRTL ? sw.ar : sw.en}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Language & accessibility */}
        <div>
          {sectionTitle(isRTL ? "اللغة وإمكانية الوصول" : "Language & accessibility")}
          <div className="bg-card rounded-2xl border border-border shadow-sm divide-y divide-border overflow-hidden">
            <button onClick={() => setLanguageOpen(true)}
              className="w-full flex items-center justify-between px-5 py-4 hover:bg-muted/30 transition-colors text-start">
              <div className="flex items-center gap-3 min-w-0">
                <Languages className="w-5 h-5 text-primary flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-foreground font-medium truncate">{t.language}</p>
                  <p className="text-xs text-muted-foreground truncate">{lang === "ar" ? "العربية" : "English"}</p>
                </div>
              </div>
              <Chevron className="w-5 h-5 text-muted-foreground flex-shrink-0" />
            </button>
            <div className="px-5 py-4">
              <div className="flex items-center gap-3 mb-3">
                <Type className="w-5 h-5 text-primary flex-shrink-0" />
                <p className="text-foreground font-medium">{isRTL ? "حجم الخط" : "Text size"}</p>
              </div>
              <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-surface-low">
                {FONT_SIZES.map((f) => {
                  const active = fontSize === f;
                  const l = fontSizeLabels[f];
                  return (
                    <button key={f} onClick={() => setFontSize(f)} aria-pressed={active}
                      className={`py-2.5 rounded-lg font-semibold transition-colors ${l.sample} ${active ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground"}`}>
                      {isRTL ? l.ar : l.en}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Notifications & privacy */}
        {(() => {
          const totalNotifs = 3;
          const activeNotifs = [settings.notifications, settings.bpReminders, settings.bloodSugarReminders].filter(Boolean).length;
          const notifSummary = activeNotifs === totalNotifs
            ? t.enabled
            : activeNotifs === 0
              ? t.disabled
              : `${activeNotifs}/${totalNotifs} ${isRTL ? "مفعّلة" : "On"}`;
          const rows = [
            { icon: Bell, label: t.notifications, value: notifSummary, onClick: () => setNotificationsOpen(true) },
            {
              icon: Siren,
              label: isRTL ? "جهة الاتصال الموثوقة" : "Trusted contact",
              value: settings.emergencyContact?.name
                ? `${settings.emergencyContact.name} · ${settings.emergencyContact.phone}`
                : (isRTL ? "غير محددة" : "Not set"),
              onClick: () => navigate("/emergency-contact"),
            },
          ];
          return (
            <div>
              {sectionTitle(isRTL ? "التنبيهات والخصوصية" : "Notifications & privacy")}
              <div className="bg-card rounded-2xl border border-border shadow-sm divide-y divide-border overflow-hidden">
                {rows.map((row) => (
                  <button key={row.label} onClick={row.onClick}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-muted/30 transition-colors text-start">
                    <div className="flex items-center gap-3 min-w-0">
                      <row.icon className="w-5 h-5 text-primary flex-shrink-0" />
                      <div className="min-w-0">
                        <p className="text-foreground font-medium truncate">{row.label}</p>
                        <p className="text-xs text-muted-foreground truncate">{row.value}</p>
                      </div>
                    </div>
                    <Chevron className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Language Dialog */}
        <Dialog open={languageOpen} onOpenChange={setLanguageOpen}>
          <DialogContent className="max-w-md" dir={isRTL ? "rtl" : "ltr"}>
            <DialogHeader><DialogTitle>{t.language}</DialogTitle></DialogHeader>
            <div className="flex gap-3 pt-2">
              <button onClick={() => { setLang("ar"); update({ language: "ar" }); setLanguageOpen(false); }}
                className={`flex-1 py-3 rounded-xl border text-center font-semibold transition-colors ${lang === "ar" ? "border-primary bg-chip-active text-chip-active-foreground" : "border-border bg-chip text-chip-foreground"}`}>
                العربية
              </button>
              <button onClick={() => { setLang("en"); update({ language: "en" }); setLanguageOpen(false); }}
                className={`flex-1 py-3 rounded-xl border text-center font-semibold transition-colors ${lang === "en" ? "border-primary bg-chip-active text-chip-active-foreground" : "border-border bg-chip text-chip-foreground"}`}>
                English
              </button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Notifications Dialog */}
        <Dialog open={notificationsOpen} onOpenChange={setNotificationsOpen}>
          <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto" dir={isRTL ? "rtl" : "ltr"}>
            <DialogHeader><DialogTitle>🔔 {t.notifications}</DialogTitle></DialogHeader>
            <div className="space-y-6 pt-2">
              {/* Medication reminders */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex-1">
                    <p className="font-semibold text-foreground">💊 {t.medicationReminders}</p>
                    <p className="text-sm text-muted-foreground">{t.medicationRemindersDesc}</p>
                  </div>
                  <button onClick={() => update({ notifications: !settings.notifications })}
                    className={`w-12 h-7 rounded-full transition-colors relative flex-shrink-0 ${settings.notifications ? "bg-primary" : "bg-border"}`}>
                    <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-card shadow transition-all ${settings.notifications ? "ltr:right-0.5 rtl:left-0.5" : "ltr:left-0.5 rtl:right-0.5"}`} />
                  </button>
                </div>
                {settings.notifications && (
                  <div className="pt-3 border-t border-border">
                    <label className="text-sm font-semibold text-foreground block mb-3">{t.reminderBefore}</label>
                    <ReminderLeadPicker
                      value={parseLead(settings.reminderBefore, 5)}
                      onChange={(m) => update({ reminderBefore: medLeadToStore(m) })}
                      presets={[0, 5, 10, 15, 30, 60]}
                      max={MED_LEAD_MAX}
                      isRTL={isRTL}
                    />
                  </div>

                )}
              </div>

              {/* Blood pressure reminders */}
              <div className="space-y-3 pt-4 border-t border-border">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex-1">
                    <p className="font-semibold text-foreground">❤️‍🩹 {t.bpReminders}</p>
                    <p className="text-sm text-muted-foreground">{t.bpRemindersDesc}</p>
                  </div>
                  <button onClick={() => {
                      const enabling = !settings.bpReminders;
                      const patch: Partial<AppSettings> = { bpReminders: enabling };
                      if (enabling && (!settings.bpCustomTimes || settings.bpCustomTimes.length === 0)) {
                        patch.bpCustomTimes = ['10:00', '21:00'];
                      }
                      update(patch);
                    }}
                    className={`w-12 h-7 rounded-full transition-colors relative flex-shrink-0 ${settings.bpReminders ? "bg-primary" : "bg-border"}`}>
                    <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-card shadow transition-all ${settings.bpReminders ? "ltr:right-0.5 rtl:left-0.5" : "ltr:left-0.5 rtl:right-0.5"}`} />
                  </button>
                </div>
                {settings.bpReminders && (
                  <div className="space-y-3 pt-3 border-t border-border">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{t.bpCustomTimes}</p>
                      <p className="text-xs text-muted-foreground">{t.bpCustomTimesDesc}</p>
                    </div>
                    <div className="space-y-2">
                      {(settings.bpCustomTimes || []).map((time, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input type="time" value={time}
                            onChange={(e) => {
                              const next = [...(settings.bpCustomTimes || [])];
                              next[idx] = e.target.value;
                              update({ bpCustomTimes: next });
                            }}
                            className="flex-1 px-3 py-2 rounded-xl border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
                          <button onClick={() => {
                              const next = (settings.bpCustomTimes || []).filter((_, i) => i !== idx);
                              update({ bpCustomTimes: next });
                            }}
                            className="w-10 h-10 rounded-xl bg-destructive/10 text-destructive flex items-center justify-center"
                            aria-label="remove">
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <button onClick={() => { const next = [...(settings.bpCustomTimes || []), "08:00"]; update({ bpCustomTimes: next }); }}
                      className="w-full py-2.5 rounded-xl border border-dashed border-primary/50 text-primary font-semibold text-sm">
                      + {t.addTime}
                    </button>
                  </div>
                )}
              </div>

              {/* Blood sugar reminders */}
              <div className="space-y-3 pt-4 border-t border-border">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex-1">
                    <p className="font-semibold text-foreground">🩸 {t.bloodSugarReminders}</p>
                    <p className="text-sm text-muted-foreground">{t.bloodSugarRemindersDesc}</p>
                  </div>
                  <button onClick={() => {
                      const enabling = !settings.bloodSugarReminders;
                      const patch: Partial<AppSettings> = { bloodSugarReminders: enabling };
                      if (enabling && (!settings.bloodSugarCustomTimes || settings.bloodSugarCustomTimes.length === 0)) {
                        patch.bloodSugarCustomTimes = ['08:00', '21:00'];
                      }
                      update(patch);
                    }}
                    className={`w-12 h-7 rounded-full transition-colors relative flex-shrink-0 ${settings.bloodSugarReminders ? "bg-primary" : "bg-border"}`}>
                    <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-card shadow transition-all ${settings.bloodSugarReminders ? "ltr:right-0.5 rtl:left-0.5" : "ltr:left-0.5 rtl:right-0.5"}`} />
                  </button>
                </div>
                {settings.bloodSugarReminders && (
                  <div className="space-y-3 pt-3 border-t border-border">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{t.bloodSugarCustomTimes}</p>
                      <p className="text-xs text-muted-foreground">{t.bloodSugarCustomTimesDesc}</p>
                    </div>
                    <div className="space-y-2">
                      {(settings.bloodSugarCustomTimes || []).map((time, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input type="time" value={time}
                            onChange={(e) => {
                              const next = [...(settings.bloodSugarCustomTimes || [])];
                              next[idx] = e.target.value;
                              update({ bloodSugarCustomTimes: next });
                            }}
                            className="flex-1 px-3 py-2 rounded-xl border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
                          <button onClick={() => {
                              const next = (settings.bloodSugarCustomTimes || []).filter((_, i) => i !== idx);
                              update({ bloodSugarCustomTimes: next });
                            }}
                            className="w-10 h-10 rounded-xl bg-destructive/10 text-destructive flex items-center justify-center"
                            aria-label="remove">
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <button onClick={() => { const next = [...(settings.bloodSugarCustomTimes || []), "08:00"]; update({ bloodSugarCustomTimes: next }); }}
                      className="w-full py-2.5 rounded-xl border border-dashed border-primary/50 text-primary font-semibold text-sm">
                      + {t.addTime}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>






        {/* Support & information */}
        <div>
          {sectionTitle(isRTL ? "الدعم والمعلومات" : "Support & information")}
          <div className="bg-card rounded-2xl border border-border shadow-sm divide-y divide-border overflow-hidden">
            {aboutItems.map((item) => (
              <button key={item.label} onClick={() => { if (item.action) item.action(); else if (item.path) navigate(item.path); }}
                className="w-full flex items-center justify-between px-5 py-4 hover:bg-muted/30 transition-colors">
                <div className="flex items-center gap-3">
                  <item.icon className="w-5 h-5 text-primary" />
                  <span className="text-foreground font-medium">{item.label}</span>
                </div>
                <Chevron className="w-5 h-5 text-muted-foreground" />
              </button>
            ))}
            {menuItems.map((item) => (
              <button key={item.label} onClick={() => item.action ? item.action() : null}
                className="w-full flex items-center justify-between px-5 py-4 hover:bg-muted/30 transition-colors">
                <div className="flex items-center gap-3">
                  <item.icon className="w-5 h-5 text-primary" />
                  <span className="text-foreground font-medium">{item.label}</span>
                </div>
                <Chevron className="w-5 h-5 text-muted-foreground" />
              </button>
            ))}
          </div>
        </div>

        {user && (
          <button onClick={() => setSignOutConfirm(true)}
            className="w-full rounded-2xl bg-destructive/10 border border-destructive/30 flex items-center justify-center gap-2 px-5 py-4 mt-2">
            <LogOut className="w-5 h-5 text-destructive" />
            <span className="text-destructive font-bold">{t.signOut}</span>
          </button>
        )}

        {/* Delete account (required by Apple App Store guideline 5.1.1(v)) */}
        {user && (
          <button onClick={() => { setDeleteConfirm(true); setDeleteInput(""); }}
            className="bg-card rounded-2xl border border-destructive/30 w-full flex items-center justify-between px-5 py-4 mb-4">
            <div className="flex items-center gap-3">
              <Trash2 className="w-5 h-5 text-destructive" />
              <span className="text-destructive font-medium">{t.deleteAccount}</span>
            </div>
            <Chevron className="w-5 h-5 text-muted-foreground" />
          </button>
        )}

        <p className="text-center text-sm text-muted-foreground pt-2 pb-4">
          {t.version} {APP_VERSION}
        </p>

        <UserProfileDialog open={profileOpen} onOpenChange={setProfileOpen} onSaved={setSettings} />
      </div>

      {/* Share app modal - unified */}
      {shareOpen && createPortal(
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center z-[70] p-4 overflow-y-auto"
          dir={isRTL ? "rtl" : "ltr"}
          onClick={() => setShareOpen(false)}
        >
          <div
            className="bg-card rounded-2xl w-full max-w-md p-6 space-y-4 border border-border my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-foreground">{t.shareApp}</h2>
              <button
                onClick={() => setShareOpen(false)}
                className="w-9 h-9 rounded-full bg-muted flex items-center justify-center text-muted-foreground hover:bg-border"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-muted-foreground">{SHARE_TEXT}</p>

            {/* Two clear options: web page vs App Store */}
            <div className="space-y-3">
              <button
                onClick={shareWebLink}
                className="w-full rounded-2xl border border-border bg-muted/40 hover:bg-muted transition-colors p-4 flex items-center gap-3 text-start"
              >
                <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <Globe className="w-6 h-6 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-foreground">
                    {isRTL ? "مشاركة رابط الموقع" : "Share website link"}
                  </p>
                  <p className="text-xs text-muted-foreground truncate" dir="ltr">
                    {SHARE_URL}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {isRTL ? "يفتح كصفحة ويب على أي جهاز" : "Opens as a web page on any device"}
                  </p>
                </div>
                <Chevron className="w-5 h-5 text-muted-foreground flex-shrink-0" />
              </button>

              <button
                onClick={shareAppStoreLink}
                className="w-full rounded-2xl border border-border bg-muted/40 hover:bg-muted transition-colors p-4 flex items-center gap-3 text-start"
              >
                <div className="w-12 h-12 rounded-2xl bg-foreground flex items-center justify-center flex-shrink-0">
                  <Smartphone className="w-6 h-6 text-background" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-foreground">
                    {isRTL ? "مشاركة التطبيق من متجر آبل" : "Share App Store link"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {isRTL ? "للتثبيت على iPhone و iPad مباشرة" : "Install directly on iPhone & iPad"}
                  </p>
                </div>
                <Chevron className="w-5 h-5 text-muted-foreground flex-shrink-0" />
              </button>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <div className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted-foreground">
                {isRTL ? "أو شارك رابط الموقع عبر" : "Or share website link via"}
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <div className="grid grid-cols-4 gap-3">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(SHARE_URL)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShareOpen(false)}
                className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-muted hover:bg-border transition-colors"
              >
                <div className="w-12 h-12 rounded-full bg-green-500 flex items-center justify-center">
                  <MessageCircle className="w-6 h-6 text-white" />
                </div>
                <span className="text-xs font-medium text-foreground">WhatsApp</span>
              </a>

              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(SHARE_URL)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShareOpen(false)}
                className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-muted hover:bg-border transition-colors"
              >
                <div className="w-12 h-12 rounded-full bg-sky-500 flex items-center justify-center">
                  <Send className="w-6 h-6 text-white" />
                </div>
                <span className="text-xs font-medium text-foreground">Telegram</span>
              </a>

              <a
                href={`mailto:?subject=${encodeURIComponent("dawaa+")}&body=${encodeURIComponent(SHARE_URL)}`}
                onClick={() => setShareOpen(false)}
                className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-muted hover:bg-border transition-colors"
              >
                <div className="w-12 h-12 rounded-full bg-primary flex items-center justify-center">
                  <Mail className="w-6 h-6 text-primary-foreground" />
                </div>
                <span className="text-xs font-medium text-foreground">{isRTL ? "بريد" : "Email"}</span>
              </a>

              <button
                onClick={() => { copyLink(); setShareOpen(false); }}
                className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-muted hover:bg-border transition-colors"
              >
                <div className="w-12 h-12 rounded-full bg-foreground/80 flex items-center justify-center">
                  <Copy className="w-6 h-6 text-background" />
                </div>
                <span className="text-xs font-medium text-foreground">{isRTL ? "نسخ" : "Copy"}</span>
              </button>
            </div>


          </div>
        </div>,
        document.body
      )}

      {/* Delete account confirmation modal */}
      {deleteConfirm && createPortal(
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[70] p-4 overflow-y-auto" dir={isRTL ? "rtl" : "ltr"}>
          <div className="bg-card rounded-2xl w-full max-w-md p-6 space-y-4 border border-border my-auto">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center">
                <Trash2 className="w-6 h-6 text-destructive" />
              </div>
              <h2 className="text-xl font-bold text-foreground">{t.deleteAccountConfirmTitle}</h2>
            </div>
            <p className="text-sm text-muted-foreground">{t.deleteAccountConfirmBody}</p>
            <input
              type="text"
              value={deleteInput}
              onChange={(e) => setDeleteInput(e.target.value)}
              placeholder={t.typeDeleteToConfirm}
              className="w-full px-4 py-3 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-destructive"
            />
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteConfirm(false)}
                disabled={deleting}
                className="flex-1 py-3 rounded-2xl bg-muted text-foreground font-bold disabled:opacity-50"
              >
                {t.cancel}
              </button>
              <button
                onClick={handleDeleteAccount}
                disabled={deleting || !(deleteInput.trim().toUpperCase() === "DELETE" || deleteInput.trim() === "حذف")}
                className="flex-1 py-3 rounded-2xl bg-destructive text-destructive-foreground font-bold disabled:opacity-50 flex items-center justify-center"
              >
                {deleting ? <div className="w-5 h-5 border-2 border-destructive-foreground/30 border-t-destructive-foreground rounded-full animate-spin" /> : t.deleteAccount}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      <AlertDialog open={signOutConfirm} onOpenChange={setSignOutConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{isRTL ? "تسجيل الخروج" : "Sign Out"}</AlertDialogTitle>
            <AlertDialogDescription>
              {isRTL ? "هل تريد تسجيل الخروج من حسابك؟" : "Do you want to sign out of your account?"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{isRTL ? "إلغاء" : "Cancel"}</AlertDialogCancel>
            <AlertDialogAction onClick={async () => { await logOut(); navigate("/auth", { replace: true }); }}>
              {isRTL ? "تسجيل الخروج" : "Sign Out"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default SettingsPage;
