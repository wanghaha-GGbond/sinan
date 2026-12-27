"use client"

import { useEffect, useRef, useState } from "react"
import type { ZodType } from "zod"

const maxAge = 7 * 24 * 60 * 60 * 1000
type Fields = { companyId?: string; safetyChecked?: boolean }
type Saved<T> = { savedAt: number; values: T }
type Status = "checking" | "ready" | "other" | "conflict" | "unavailable" | "paused"

function parse<T>(raw: string, schema: ZodType<T>): Saved<T> | null {
  try {
    const { savedAt, values } = JSON.parse(raw)
    const parsed = schema.safeParse(values)
    const age = Date.now() - savedAt
    if (parsed.success && Number.isFinite(savedAt) && age >= 0 && age < maxAge) {
      return { savedAt, values: parsed.data }
    }
  } catch { /* Ignore invalid or incomplete local data. */ }
  return null
}

// Keep one account-scoped local slot. Compare against the exact snapshot before
// editing or clearing it, including when a different tab saved during submission.
export function useReviewDraft<T extends Fields>(owner: string, schema: ZodType<T>, values: T,
  companyId: string, dirty: boolean, disabled: boolean) {
  const key = "zaichang:review-draft:v2:" + owner
  const expected = useRef<string | null>(null)
  const done = useRef(false)
  const [available, setAvailable] = useState<Saved<T> | null>(null)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [status, setStatus] = useState<Status>("checking")
  const [confirm, setConfirm] = useState<"discard" | "pause" | null>(null)

  useEffect(() => {
    if (disabled) return
    const initial = window.setTimeout(() => {
      try {
        const raw = localStorage.getItem(key)
        const item = raw ? parse(raw, schema) : null
        expected.current = raw
        if (item && companyId && companyId !== item.values.companyId) {
          setStatus("other")
          return
        }
        if (!item && raw && localStorage.getItem(key) === raw) {
          localStorage.removeItem(key)
          expected.current = null
        }
        setAvailable(item)
        setStatus("ready")
      } catch { setStatus("unavailable") }
    }, 0)
    const changed = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage || (event.key && event.key !== key)) return
      if (event.newValue !== expected.current) setStatus(current => current === "paused" ? current : "conflict")
    }
    window.addEventListener("storage", changed)
    return () => { clearTimeout(initial); window.removeEventListener("storage", changed) }
  }, [key, schema, companyId, disabled])

  useEffect(() => {
    if (disabled || !dirty || status !== "ready" || available || !values.companyId || confirm) return
    const save = () => {
      if (done.current) return
      try {
        if (localStorage.getItem(key) !== expected.current) return setStatus("conflict")
        const now = Date.now()
        const raw = JSON.stringify({ savedAt: now, values: { ...values, safetyChecked: undefined } })
        localStorage.setItem(key, raw)
        expected.current = raw
        setSavedAt(now)
      } catch { setStatus("unavailable") }
    }
    const timer = window.setTimeout(save, 1000)
    window.addEventListener("pagehide", save)
    return () => { clearTimeout(timer); window.removeEventListener("pagehide", save) }
  }, [key, values, dirty, disabled, status, available, confirm])

  function unchanged() {
    try {
      if (localStorage.getItem(key) === expected.current) return true
      setStatus("conflict")
    } catch { setStatus("unavailable") }
    return false
  }

  function clear() {
    if (!unchanged()) return false
    try {
      localStorage.removeItem(key)
      expected.current = null
      setAvailable(null)
      setSavedAt(null)
      return true
    } catch {
      setStatus("unavailable")
      return false
    }
  }

  function finish() {
    done.current = true
    if (status === "ready" && !available) clear()
  }

  function accept() {
    if (clear() && confirm === "pause") setStatus("paused")
    setConfirm(null)
  }

  return { status, available: status === "ready" ? available : null, savedAt, unchanged,
    restored: () => setAvailable(null), confirm, setConfirm, accept, finish }
}
