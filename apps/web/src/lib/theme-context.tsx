"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"

export type Theme = "light" | "dark" | "system"

const STORAGE_KEY = "sinan:theme"

type ThemeState = {
  ready: boolean
  theme: Theme
  resolved: "light" | "dark"
  setTheme: (t: Theme) => void
  toggle: () => void
}

const ThemeContext = createContext<ThemeState | null>(null)

// A missing preference opens the black UI. Only an explicit "system" follows the OS.
export function readStoredTheme(): Theme | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return raw === "light" || raw === "dark" || raw === "system" ? raw : null
  } catch {
    return null
  }
}

function applyThemeClass(theme: Theme): "light" | "dark" {
  const resolved = theme === "system"
    ? window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
    : theme
  document.documentElement.classList.toggle("dark", resolved === "dark")
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolved === "dark" ? "#0a0a0a" : "#ffffff")
  return resolved
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme | null>(null)
  const [resolved, setResolved] = useState<"light" | "dark">("dark")

  useEffect(() => {
    const handle = window.setTimeout(() => {
      const stored = readStoredTheme() ?? "dark"
      setThemeState(stored)
      setResolved(applyThemeClass(stored))
    }, 0)
    return () => window.clearTimeout(handle)
  }, [])

  useEffect(() => {
    if (theme !== "system") return
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const onSystemChange = () => setResolved(applyThemeClass("system"))
    mq.addEventListener("change", onSystemChange)
    return () => mq.removeEventListener("change", onSystemChange)
  }, [theme])

  const setTheme = useCallback((next: Theme) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Private browsing may disallow storage. Still switch for this visit.
    }
    setThemeState(next)
    setResolved(applyThemeClass(next))
  }, [])

  const toggle = useCallback(() => {
    setTheme(resolved === "dark" ? "light" : "dark")
  }, [resolved, setTheme])

  const value = useMemo<ThemeState>(
    () => ({ ready: theme !== null, theme: theme ?? "dark", resolved, setTheme, toggle }),
    [theme, resolved, setTheme, toggle],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    // Allow the toggle button to be rendered outside a provider during
    // tests / isolated stories — fall back to a no-op default.
    return {
      ready: true,
      theme: "dark",
      resolved: "dark",
      setTheme: () => {},
      toggle: () => {},
    }
  }
  return ctx
}

/**
 * The pre-hydration script. Must be inlined into <head> so it runs
 * before the first paint and prevents the dark↔light flash on reload.
 *
 * Keep it small + self-contained — no module syntax, no closures
 * over page data, no console statements.
 */
export const THEME_INIT_SCRIPT = `(function(){try{
  var t=localStorage.getItem("${STORAGE_KEY}");
  var dark=t==="system"?matchMedia("(prefers-color-scheme: dark)").matches:t!=="light";
  document.documentElement.classList.toggle("dark",dark);
}catch(e){document.documentElement.classList.add("dark")}})();`
