import { createContext, useContext, useEffect, useState, ReactNode } from "react";

/** What the person chose. "system" follows the device, live. Nothing chosen means light. */
export type ThemeChoice = "light" | "dark" | "system";
type Theme = "light" | "dark";

interface ThemeContextType {
  /** The theme on screen now. */
  theme: Theme;
  choice: ThemeChoice;
  setChoice: (choice: ThemeChoice) => void;
  /** Flips between light and dark (the header button). */
  toggleTheme: () => void;
}

// A new key: the old one ("theme") was written on every visit, even with no choice made, so a device
// in dark mode on someone's first visit stuck them in dark for good. Reading only this key resets that.
export const THEME_KEY = "1lab:theme";

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const systemDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

function readChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") return stored;
  } catch {
    // Storage blocked: the default stands.
  }
  return "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>(readChoice);
  const [deviceDark, setDeviceDark] = useState(systemDark);

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const change = () => setDeviceDark(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);

  const theme: Theme = choice === "system" ? (deviceDark ? "dark" : "light") : choice;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  // Saved only here, when the person picks one.
  const setChoice = (next: ThemeChoice) => {
    setChoiceState(next);
    try {
      localStorage.setItem(THEME_KEY, next);
      localStorage.removeItem("theme");
    } catch {
      // Storage blocked: the choice lasts for this visit.
    }
  };

  const toggleTheme = () => setChoice(theme === "dark" ? "light" : "dark");

  return (
    <ThemeContext.Provider value={{ theme, choice, setChoice, toggleTheme }}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
