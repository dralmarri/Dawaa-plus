import { useState, useEffect, useRef, lazy, Suspense } from "react";
import type { User } from "@supabase/supabase-js";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import BottomNav from "@/components/BottomNav";
import { setStoreUid, syncFromCloud, migrateLocalToCloud, initStore, hasLocalData, clearLocalData, getMigratedFlag, setMigratedFlag } from "@/lib/store";
import { useNotifications } from "@/hooks/useNotifications";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import AuthPage from "@/pages/AuthPage";
import LanguageSelectionPage from "@/pages/LanguageSelectionPage";
import HomePage from "@/pages/HomePage";
const MedicationsPage = lazy(() => import("@/pages/MedicationsPage"));
const AddMedicationPage = lazy(() => import("@/pages/AddMedicationPage"));
const HistoryPage = lazy(() => import("@/pages/HistoryPage"));
const SettingsPage = lazy(() => import("@/pages/SettingsPage"));
const EmergencyContactPage = lazy(() => import("@/pages/EmergencyContactPage"));
const PharmaciesPage = lazy(() => import("@/pages/PharmaciesPage"));
const TermsOfUsePage = lazy(() => import("@/pages/TermsOfUsePage"));
const PrivacyPolicyPage = lazy(() => import("@/pages/PrivacyPolicyPage"));
const ResetPasswordPage = lazy(() => import("@/pages/ResetPasswordPage"));
const ContactUsPage = lazy(() => import("@/pages/ContactUsPage"));
const EmailConfirmedPage = lazy(() => import("@/pages/EmailConfirmedPage"));
const NotFound = lazy(() => import("@/pages/NotFound"));
import ScrollToTop from "@/components/ScrollToTop";
import DosePromptDialog from "@/components/DosePromptDialog";

// Lazy-load heavy pages (contain jspdf / html2canvas / pdf.js — ~930 KB)
const BloodPressurePage = lazy(() => import("@/pages/BloodPressurePage"));
const BloodSugarPage    = lazy(() => import("@/pages/BloodSugarPage"));
const AppointmentsPage  = lazy(() => import("@/pages/AppointmentsPage"));
const LabTestsPage      = lazy(() => import("@/pages/LabTestsPage"));
const ReportsPage       = lazy(() => import("@/pages/ReportsPage"));

const queryClient = new QueryClient();

const ProtectedRoute = ({ children, guestMode }: { children: React.ReactNode; guestMode: boolean }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }
  if (!user && !guestMode) return <Navigate to="/auth" replace />;
  return <>{children}</>;
};

const AuthRoute = ({ user, setGuestMode }: { user: User | null; setGuestMode: (v: boolean) => void }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const fromSettings = (location.state as { fromSettings?: boolean } | null)?.fromSettings;
  if (user && !fromSettings) return <Navigate to="/" replace />;
  return <AuthPage
    onSkip={() => { setGuestMode(true); navigate("/", { replace: true }); }}
    onSignedIn={() => { setGuestMode(false); navigate("/", { replace: true, state: {} }); }}
  />;
};

const AppRoutes = () => {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [guestMode, setGuestModeState] = useState(
    () => localStorage.getItem("dawaa_guest_mode") === "true"
  );
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [needsLangChoice, setNeedsLangChoice] = useState(
    () => !localStorage.getItem("dawaa_lang_selected")
  );
  const pendingUserId = useRef<string | null>(null);
  const { reschedule } = useNotifications();

  const setGuestMode = (value: boolean) => {
    if (value) {
      localStorage.setItem("dawaa_guest_mode", "true");
    } else {
      localStorage.removeItem("dawaa_guest_mode");
    }
    setGuestModeState(value);
  };


  // Wire up cloud sync when user logs in
  useEffect(() => {
    initStore();
  }, []);

  // Listen for iOS Home-Screen Quick Actions / Siri App Intents dispatched by AppDelegate.
  useEffect(() => {
    const handler = (e: Event) => {
      const route = (e as CustomEvent<string>).detail;
      if (typeof route === "string" && route.startsWith("/")) {
        navigate(route);
      }
    };
    window.addEventListener("app-shortcut", handler as EventListener);
    return () => window.removeEventListener("app-shortcut", handler as EventListener);
  }, [navigate]);

  useEffect(() => {
    if (user) {
      setGuestMode(false);
      setStoreUid(user.id);
      (async () => {
        const alreadyHandled = await getMigratedFlag(user.id);
        const guestDataExists = !alreadyHandled && hasLocalData();
        if (guestDataExists) {
          pendingUserId.current = user.id;
          setImportDialogOpen(true);
        } else {
          if (!alreadyHandled) await setMigratedFlag(user.id, "no-guest-data");
          syncFromCloud(user.id);
        }
      })();
    } else {
      setStoreUid(null);
    }
  }, [user]);

  const handlingRef = useRef(false);

  const handleImportConfirm = async () => {
    if (handlingRef.current) return;
    handlingRef.current = true;
    const uid = pendingUserId.current;
    if (!uid) { handlingRef.current = false; return; }
    setImportDialogOpen(false);
    const count = await migrateLocalToCloud(uid);
    if (count > 0) toast.success(`تم ترحيل ${count} عنصر إلى السحابة`);
    await setMigratedFlag(uid, "imported");
    await syncFromCloud(uid);
    setGuestMode(false);
    navigate("/", { replace: true });
    handlingRef.current = false;
  };

  const handleImportCancel = async () => {
    if (handlingRef.current) return;
    handlingRef.current = true;
    const uid = pendingUserId.current;
    setImportDialogOpen(false);
    if (uid) {
      await clearLocalData();
      await setMigratedFlag(uid, "skipped");
      await syncFromCloud(uid);
    }
    setGuestMode(false);
    navigate("/", { replace: true });
    handlingRef.current = false;
  };



  const isLoggedIn = !!user || guestMode;

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (needsLangChoice) {
    return <LanguageSelectionPage onSelect={() => setNeedsLangChoice(false)} />;
  }



  return (
    <Suspense fallback={<div className="flex min-h-[100dvh] items-center justify-center bg-background"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>}>
    <>
    <AlertDialog open={importDialogOpen}>
      <AlertDialogContent onEscapeKeyDown={(e) => e.preventDefault()}>
        <AlertDialogHeader>
          <AlertDialogTitle>استيراد بياناتك إلى الحساب؟</AlertDialogTitle>
          <AlertDialogDescription>
            تم العثور على بيانات محفوظة على هذا الجهاز (أدوية ومواعيد وتحاليل). ننصح باستيرادها إلى حسابك حتى لا تفقدها. "بدء حساب فارغ" سيخفي هذه البيانات (تُحفظ نسخة احتياطية يمكن استرجاعها).
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={handleImportCancel}>بدء حساب فارغ</AlertDialogCancel>
          <AlertDialogAction onClick={handleImportConfirm}>استيراد بياناتي</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <ScrollToTop />
    <div id="app-scroll" className="fixed inset-0 bg-background overflow-y-auto overflow-x-hidden overscroll-none">
      <Routes>
        <Route path="/auth" element={<AuthRoute user={user} setGuestMode={setGuestMode} />} />
        <Route path="/" element={<ProtectedRoute guestMode={guestMode}><HomePage /></ProtectedRoute>} />
        <Route path="/medications" element={<ProtectedRoute guestMode={guestMode}><MedicationsPage /></ProtectedRoute>} />
        <Route path="/medications/add" element={<ProtectedRoute guestMode={guestMode}><AddMedicationPage /></ProtectedRoute>} />
        <Route path="/history" element={<ProtectedRoute guestMode={guestMode}><HistoryPage /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute guestMode={guestMode}><SettingsPage onSwitchToAuth={() => setGuestMode(false)} /></ProtectedRoute>} />
        <Route path="/blood-pressure" element={<ProtectedRoute guestMode={guestMode}><BloodPressurePage /></ProtectedRoute>} />
        <Route path="/blood-sugar" element={<ProtectedRoute guestMode={guestMode}><BloodSugarPage /></ProtectedRoute>} />
        <Route path="/appointments" element={<ProtectedRoute guestMode={guestMode}><AppointmentsPage /></ProtectedRoute>} />
        <Route path="/lab-tests" element={<ProtectedRoute guestMode={guestMode}><LabTestsPage /></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute guestMode={guestMode}><ReportsPage /></ProtectedRoute>} />
        <Route path="/pharmacies" element={<ProtectedRoute guestMode={guestMode}><PharmaciesPage /></ProtectedRoute>} />
        <Route path="/emergency-contact" element={<ProtectedRoute guestMode={guestMode}><EmergencyContactPage /></ProtectedRoute>} />
        
        <Route path="/terms" element={<TermsOfUsePage />} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/confirm" element={<EmailConfirmedPage />} />
        <Route path="/contact" element={<ContactUsPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </div>
    {isLoggedIn && <BottomNav />}
    <DosePromptDialog />
    </>
    </Suspense>
  );
};

const App = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <ThemeProvider>
            <LanguageProvider>
              <AppRoutes />
              <Toaster />
            </LanguageProvider>
          </ThemeProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
};

export default App;
