import { createContext, useContext, useEffect, useState, ReactNode } from "react";

type Theme = "light" | "dark";
/** App colour the user picks in Settings. "blue" (#137fec) is the default. */
export type Accent = "blue" | "navy" | "brown" | "sky" | "orange";
/** Text size the user picks in Settings. "large" is the default. */
export type FontSize = "normal" | "large" | "xl";

export const ACCENTS: Accent[] = ["blue", "navy", "brown", "sky", "orange"];
export const FONT_SIZES: FontSize[] = ["normal", "large", "xl"];

interface ThemeContextType {
  theme: Theme;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  accent: Accent;
  setAccent: (a: Accent) => void;
  fontSize: FontSize;
  setFontSize: (f: FontSize) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: "light",
  setTheme: () => {},
  toggleTheme: () => {},
  accent: "blue",
  setAccent: () => {},
  fontSize: "large",
  setFontSize: () => {},
});

export const useTheme = () => useContext(ThemeContext);

const STORAGE_KEY = "dawaa_theme";
const ACCENT_KEY = "dawaa_accent";
const FONT_SIZE_KEY = "dawaa_font_size";

const readStored = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  if (typeof window === "undefined") return fallback;
  const v = localStorage.getItem(key) as T | null;
  return v && allowed.includes(v) ? v : fallback;
};

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof window === "undefined") return "light";
    const stored = localStorage.getItem(STORAGE_KEY) as Theme | null;
    if (stored === "light" || stored === "dark") return stored;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  const [accent, setAccentState] = useState<Accent>(() => readStored(ACCENT_KEY, ACCENTS, "blue"));
  const [fontSize, setFontSizeState] = useState<FontSize>(() => readStored(FONT_SIZE_KEY, FONT_SIZES, "large"));

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
    localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (accent === "blue") root.removeAttribute("data-accent");
    else root.setAttribute("data-accent", accent);
    localStorage.setItem(ACCENT_KEY, accent);
  }, [accent]);

  useEffect(() => {
    document.documentElement.setAttribute("data-font-size", fontSize);
    localStorage.setItem(FONT_SIZE_KEY, fontSize);
  }, [fontSize]);

  const setTheme = (t: Theme) => setThemeState(t);
  const toggleTheme = () => setThemeState((p) => (p === "dark" ? "light" : "dark"));

  return (
    <ThemeContext.Provider
      value={{
        theme, setTheme, toggleTheme,
        accent, setAccent: setAccentState,
        fontSize, setFontSize: setFontSizeState,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};
