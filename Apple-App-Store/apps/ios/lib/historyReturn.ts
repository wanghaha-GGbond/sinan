import { Platform } from "react-native"

// Expo Router can remount a tab on browser Back. Keep only navigation state,
// never response payloads, credentials or draft text, and never write to history.
function currentEntry() {
  if (Platform.OS !== "web" || typeof window === "undefined") return
  const id = window.history.state?.id
  if (typeof id === "string" && id) return id + ":" + window.location.href
}

const lifetime = 15 * 60_000
const entries = new Map<symbol, {
  entry: string; expires: number; value: unknown; timer: ReturnType<typeof setTimeout>
}>()

function remove(key: symbol) {
  const item = entries.get(key)
  if (item) clearTimeout(item.timer)
  entries.delete(key)
}

export function clearHistoryReturns() {
  entries.forEach((_, key) => remove(key))
}

export function createHistoryReturn<T>() {
  const key = Symbol()
  return {
    read(): T | undefined {
      const saved = entries.get(key)
      if (saved && saved.expires > Date.now() && saved.entry === currentEntry()) return saved.value as T
    },
    save(value: T) {
      const entry = currentEntry()
      if (!entry) return
      remove(key)
      const timer = setTimeout(() => remove(key), lifetime)
      entries.set(key, { entry, expires: Date.now() + lifetime, value, timer })
    },
    clear() {
      remove(key)
    },
  }
}
