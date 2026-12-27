import AsyncStorage from "@react-native-async-storage/async-storage"
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

import { darkPalette, lightPalette, type Palette } from "../theme"

type Mode = "dark" | "light"
const key = "sinan.app.appearance"
const palettes = { light: lightPalette, dark: darkPalette }
const AppearanceContext = createContext<{ mode: Mode; setMode: (mode: Mode) => void }>({
  mode: "dark",
  setMode: () => {},
})

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<Mode | null>(null)

  useEffect(() => {
    let live = true
    AsyncStorage.getItem(key).then(saved => {
      if (live && saved === "light") setPreference(current => current ?? saved)
    }).catch(() => { /* The default remains usable without storage. */ })
    return () => { live = false }
  }, [])

  const setMode = useCallback((next: Mode) => {
    setPreference(next)
    void AsyncStorage.setItem(key, next).catch(() => { /* Keep this session's choice. */ })
  }, [])
  const mode = preference ?? "dark"
  const value = useMemo(() => ({ mode, setMode }), [mode, setMode])
  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>
}

export function useAppearance() {
  return useContext(AppearanceContext)
}

export function useColors() {
  return palettes[useAppearance().mode]
}

// Cache both sets of styles once per module, not once per feed item.
export function themed<T>(make: (colors: Palette) => T) {
  const styles = { dark: make(darkPalette), light: make(lightPalette) }
  return function useThemedStyles() {
    return styles[useAppearance().mode]
  }
}
