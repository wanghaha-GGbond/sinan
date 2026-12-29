import AsyncStorage from "@react-native-async-storage/async-storage"
import { useEffect, useSyncExternalStore } from "react"
import { AccessibilityInfo, AppState, Platform, type ViewStyle } from "react-native"

type Feedback = "selection" | "light" | "success" | "warning" | "error"
const key = "sinan.app.haptics"
const listeners = new Set<() => void>()
let preference: boolean | undefined
let reading = false
let saving = Promise.resolve()
let reduceMotion = true
let screenReader = true
let last: { type: Feedback; at: number } | undefined

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function update(enabled: boolean) {
  preference = enabled
  for (const notify of listeners) notify()
}

function hydrate() {
  if (reading || preference !== undefined) return
  reading = true
  void AsyncStorage.getItem(key).then(saved => {
    // A choice made during startup takes precedence over the old disk value.
    if (preference === undefined) update(saved !== "false")
  }).catch(() => {
    if (preference === undefined) update(false)
  })
}

export function useHapticsEnabled() {
  useEffect(hydrate, [])
  return useSyncExternalStore(subscribe, () => preference ?? true, () => true)
}

export function setHapticsEnabled(enabled: boolean): void {
  if (enabled === preference) return
  update(enabled)
  saving = saving.then(() => AsyncStorage.setItem(key, String(enabled))).catch(() => {
    // Keep the in-memory setting even when persistent storage is unavailable.
  })
}

// One pair of system listeners for the app, not one per button or list item.
export function useAppFeedback() {
  useEffect(() => {
    hydrate()
    let live = true
    let motionChanged = false, readerChanged = false
    const motion = AccessibilityInfo.addEventListener("reduceMotionChanged", value => {
      motionChanged = true
      reduceMotion = value
    })
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (live && !motionChanged) reduceMotion = value
    }).catch(() => {})
    const reader = Platform.OS === "ios" ? AccessibilityInfo.addEventListener("screenReaderChanged", value => {
      readerChanged = true
      screenReader = value
    }) : undefined
    if (Platform.OS === "ios") void AccessibilityInfo.isScreenReaderEnabled().then(value => {
      if (live && !readerChanged) screenReader = value
    }).catch(() => {})
    return () => {
      live = false
      motion?.remove()
      reader?.remove()
      reduceMotion = screenReader = true
    }
  }, [])
}

// Read the current accessibility preference at touch time. Presses never
// change layout, and still get contrast feedback with Reduce Motion enabled.
export function pressStyle(pressed: boolean, disabled = false, scale = 0.985): ViewStyle | undefined {
  if (disabled) return { opacity: 0.52 }
  if (pressed) return reduceMotion ? { opacity: 0.72 } : { opacity: 0.78, transform: [{ scale }] }
}

export function feedback(type: Feedback): void {
  // Never queue touches before the saved preference is known, or replay
  // them when returning from another app. Avoid extra pulses over VoiceOver.
  if (Platform.OS !== "ios" || !preference || reduceMotion || screenReader || AppState.currentState !== "active") return
  const at = Date.now()
  const repeatedResult = last?.type === type && type !== "selection" && type !== "light"
  if (last && at >= last.at && at - last.at < (repeatedResult ? 500 : 85)) return
  last = { type, at }
  try {
    // Load lazily to keep web silent even on browsers supporting vibration.
    const haptics: typeof import("expo-haptics") = require("expo-haptics")
    const notification = haptics.NotificationFeedbackType
    const pulse = type === "selection" ? haptics.selectionAsync()
      : type === "light" ? haptics.impactAsync(haptics.ImpactFeedbackStyle.Light)
      : haptics.notificationAsync(type === "success" ? notification.Success
        : type === "warning" ? notification.Warning : notification.Error)
    void pulse.catch(() => {})
  } catch {
    // A missing native module or unsupported device must not interrupt a tap.
  }
}
