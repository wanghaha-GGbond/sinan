import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { setImmediate as settle } from "node:timers/promises"
import { runInNewContext } from "node:vm"
import ts from "typescript"

// Exercise the actual preference and gating code without a device or a bundle.
const source = readFileSync(new URL("../lib/haptics.ts", import.meta.url), "utf8")
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})

function device({ os = "ios", stored = null, unavailable = false } = {}) {
  const api = {}, pulses = [], writes = [], listeners = new Map()
  const app = { currentState: "active" }
  let now = 1000, cleanup, nativeLoads = 0
  const modules = {
    react: {
      useEffect(effect) { const dispose = effect(); if (dispose) cleanup = dispose },
      useSyncExternalStore(_subscribe, read) { return read() },
    },
    "react-native": {
      Platform: { OS: os }, AppState: app,
      AccessibilityInfo: {
        addEventListener(name, fn) {
          listeners.set(name, fn)
          return { remove: () => listeners.delete(name) }
        },
        isReduceMotionEnabled: async () => false,
        isScreenReaderEnabled: async () => false,
      },
    },
    "@react-native-async-storage/async-storage": { __esModule: true, default: {
      getItem: async () => stored,
      setItem: async (key, value) => { writes.push([key, value]) },
    } },
    "expo-haptics": {
      ImpactFeedbackStyle: { Light: "light" },
      NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
      selectionAsync: async () => { pulses.push("selection") },
      impactAsync: async style => { pulses.push(style) },
      notificationAsync: async style => { pulses.push(style) },
    },
  }
  runInNewContext(outputText, {
    exports: api, Date: { now: () => now },
    require(name) {
      if (name === "expo-haptics") {
        nativeLoads++
        if (unavailable) throw new Error("unavailable device")
      }
      return modules[name]
    },
  })
  api.useAppFeedback()
  return { api, pulses, writes, app, listeners, dispose: () => cleanup(),
    advance: ms => { now += ms }, loads: () => nativeLoads }
}

test("native feedback selects the right pulse and coalesces fast taps and duplicate results", async () => {
  const { api, pulses, advance } = device()
  api.feedback("light")
  await settle()
  assert.deepEqual(pulses, [])
  for (const type of ["selection", "light", "success", "warning", "error"]) {
    api.feedback(type)
    advance(30)
    api.feedback(type)
    advance(120)
    if (type === "success") api.feedback(type)
  }
  assert.deepEqual(pulses, ["selection", "light", "success", "warning", "error"])
})

test("preference survives hydration, applies immediately and writes in order", async () => {
  const { api, pulses, writes } = device({ stored: "true" })
  api.setHapticsEnabled(false)
  await settle()
  assert.equal(api.useHapticsEnabled(), false)
  api.feedback("selection")
  api.setHapticsEnabled(true)
  api.setHapticsEnabled(true)
  api.feedback("success")
  api.setHapticsEnabled(false)
  await settle()
  assert.deepEqual(pulses, ["success"])
  assert.deepEqual(writes, ["false", "true", "false"].map(v => ["sinan.app.haptics", v]))
  const restored = device({ stored: "false" })
  await settle()
  assert.equal(restored.api.useHapticsEnabled(), false)
  restored.api.feedback("light")
  assert.equal(restored.loads(), 0)
})

test("background, VoiceOver and Reduce Motion suppress feedback and remove listeners on unmount", async () => {
  const { api, app, listeners, pulses, dispose } = device()
  listeners.get("reduceMotionChanged")(true)
  await settle()
  api.feedback("light")
  assert.equal(api.pressStyle(true).transform, undefined)
  assert(api.pressStyle(true).opacity < 1)
  listeners.get("reduceMotionChanged")(false)
  listeners.get("screenReaderChanged")(true)
  api.feedback("selection")
  listeners.get("screenReaderChanged")(false)
  app.currentState = "background"
  api.feedback("warning")
  assert.deepEqual(pulses, [])
  app.currentState = "active"
  api.feedback("light")
  assert.deepEqual(pulses, ["light"])
  assert.equal(api.pressStyle(true, true).transform, undefined)
  dispose()
  assert.equal(listeners.size, 0)
})

test("web and Android never load the native module, and missing iOS support does not break navigation", async () => {
  for (const os of ["web", "android", "ios"]) {
    const { api, loads } = device({ os, unavailable: true })
    await settle()
    assert.doesNotThrow(() => api.feedback("success"))
    assert.equal(loads(), os === "ios" ? 1 : 0)
  }
})
