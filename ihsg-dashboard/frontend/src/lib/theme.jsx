import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const ThemeContext = createContext({
  theme: "light",
  setTheme: () => {},
  toggle: () => {},
});

const KUNCI = "ihsg-theme";

function temaAwal() {
  if (typeof window === "undefined") return "light";
  try {
    const tersimpan = window.localStorage.getItem(KUNCI);
    if (tersimpan === "light" || tersimpan === "dark") return tersimpan;
  } catch {
    // localStorage bisa diblokir; abaikan.
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(temaAwal);

  useEffect(() => {
    const akar = document.documentElement;
    akar.classList.toggle("dark", theme === "dark");
    akar.style.colorScheme = theme;
    try {
      window.localStorage.setItem(KUNCI, theme);
    } catch {
      // Abaikan bila penyimpanan tidak tersedia.
    }
  }, [theme]);

  const toggle = useCallback(() => {
    setTheme((sebelumnya) => (sebelumnya === "dark" ? "light" : "dark"));
  }, []);

  const nilai = useMemo(() => ({ theme, setTheme, toggle }), [theme, toggle]);

  return <ThemeContext.Provider value={nilai}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);

/** Palet warna chart yang mengikuti mode terang/gelap. */
export function usePalet() {
  const { theme } = useTheme();
  if (theme === "dark") {
    return {
      aktual: "#60a5fa",
      prediksi: "#fbbf24",
      forecast: "#a78bfa",
      galat: "#fb7185",
      volume: "#38bdf8",
      grid: "#1e293b",
      teks: "#94a3b8",
      permukaan: "#0f172a",
      garis: "#334155",
    };
  }
  return {
    aktual: "#2563eb",
    prediksi: "#d97706",
    forecast: "#7c3aed",
    galat: "#e11d48",
    volume: "#0ea5e9",
    grid: "#e2e8f0",
    teks: "#64748b",
    permukaan: "#ffffff",
    garis: "#cbd5e1",
  };
}
