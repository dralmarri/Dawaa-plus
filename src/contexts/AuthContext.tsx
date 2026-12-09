import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";

// Always use the production web URL for email redirects so links work from
// iOS/Android native builds (where window.location.origin is capacitor://localhost
// and would be rejected by Supabase as an invalid redirect URL).
const AUTH_REDIRECT_BASE = "https://dawaaplus.net";

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signUp: (email: string, password: string) => Promise<{ confirmationRequired: boolean }>;
  signIn: (email: string, password: string) => Promise<void>;
  logOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  error: string | null;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

/**
 * Read the saved session synchronously so the app can open straight away.
 * supabase.auth.getSession() waits for a network token refresh when the
 * access token has expired (e.g. first open of the day), which kept the
 * launch spinner up for seconds. The real session check still runs below
 * and signs the user out if the saved session is no longer valid.
 */
function readStoredUser(): User | null {
  try {
    const url = import.meta.env.VITE_SUPABASE_URL ?? "https://egpuemmwipjdmngioniz.supabase.co";
    const ref = new URL(url).hostname.split(".")[0];
    const raw = localStorage.getItem(`sb-${ref}-auth-token`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return (parsed?.user as User) ?? null;
  } catch {
    return null;
  }
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(() => readStoredUser());
  const [loading, setLoading] = useState(() => readStoredUser() === null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Set up auth listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
        setLoading(false);
      }
    );

    // Then check current session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signUp = async (email: string, password: string): Promise<{ confirmationRequired: boolean }> => {
    setError(null);
    const { data, error: err } = await supabase.auth.signUp({
      email: normalizeEmail(email),
      password,
      options: { emailRedirectTo: "https://dawaaplus.net/confirm" },
    });
    if (err) {
      const msg = getErrorMessage(err.message);
      setError(msg);
      throw new Error(msg);
    }
    return { confirmationRequired: !data.session };
  };

  const signIn = async (email: string, password: string) => {
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password });
    if (err) {
      const msg = getErrorMessage(err.message);
      setError(msg);
      throw new Error(msg);
    }
  };

  const logOut = async () => {
    setError(null);
    const { error: err } = await supabase.auth.signOut();
    if (err) {
      const msg = getErrorMessage(err.message);
      setError(msg);
      throw new Error(msg);
    }
  };

  const resetPassword = async (email: string) => {
    setError(null);
    const { error: err } = await supabase.auth.resetPasswordForEmail(normalizeEmail(email), {
      redirectTo: AUTH_REDIRECT_BASE + "/reset-password",
    });
    if (err) {
      const msg = getErrorMessage(err.message);
      setError(msg);
      throw new Error(msg);
    }
  };

  const clearError = () => setError(null);

  return (
    <AuthContext.Provider
      value={{ user, loading, signUp, signIn, logOut, resetPassword, error, clearError }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};

// Mobile keyboards auto-capitalize and may add whitespace. Supabase stores
// emails lowercased, so normalize here to keep sign-in working across devices.
function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function getErrorMessage(message: string): string {
  const lower = (message || "").toLowerCase();
  if (lower.includes("already registered") || lower.includes("already in use") || lower.includes("user_already_exists") || lower.includes("user already") || lower.includes("422"))
    return "هذا البريد مسجّل مسبقاً — حاول تسجيل الدخول";
  if (lower.includes("invalid email"))
    return "البريد الإلكتروني غير صحيح";
  // Password found in known data breaches (Supabase leaked-password protection)
  if (lower.includes("pwned") || lower.includes("leaked") || lower.includes("compromise") || lower.includes("easy to guess") || lower.includes("data breach"))
    return "كلمة المرور هذه شائعة أو ظهرت في تسريبات سابقة — اختر كلمة مرور أقوى وفريدة";
  // Password too short
  if (lower.includes("at least") || lower.includes("should be at least") || lower.includes("too short"))
    return "كلمة المرور قصيرة جداً — يجب أن تكون 6 أحرف على الأقل";
  // Password missing required character types
  if (lower.includes("should contain") || lower.includes("must contain") || lower.includes("lowercase") || lower.includes("uppercase") || lower.includes("requires"))
    return "كلمة المرور يجب أن تحتوي على أحرف كبيرة وصغيرة وأرقام ورموز";
  // Generic weak password
  if (lower.includes("weak password") || lower.includes("password"))
    return "كلمة المرور ضعيفة — اختر كلمة مرور أقوى (6 أحرف على الأقل)";
  if (lower.includes("invalid login") || lower.includes("invalid credentials"))
    return "البريد الإلكتروني أو كلمة المرور غير صحيحة";
  if (lower.includes("rate limit") || lower.includes("too many"))
    return "محاولات كثيرة — يرجى الانتظار قليلاً والمحاولة مجدداً";
  if (lower.includes("not found") || lower.includes("user not found"))
    return "لا يوجد حساب بهذا البريد الإلكتروني";
  if (lower.includes("email not confirmed"))
    return "يرجى تأكيد بريدك الإلكتروني أولاً — تحقق من صندوق الوارد";
  if (lower.includes("redirect") || lower.includes("uri"))
    return "خطأ في الإعدادات — يرجى التواصل مع الدعم";
  if (lower.includes("network") || lower.includes("fetch"))
    return "خطأ في الشبكة — تحقق من اتصالك بالإنترنت وحاول مجدداً";
  return `خطأ: ${message || "حدث خطأ غير معروف"}`;
}
