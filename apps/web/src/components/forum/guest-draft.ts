"use client"
import { withNext } from "@/lib/navigation"
import type { ZodType } from "zod"

// Only move a guest draft across an explicit sign-in in this tab. No user text in URLs.
const slot = "zaichang:forum:sign-in"
export function continueAfterLogin(path: string, scope: string, value: unknown) {
  const nonce = crypto.randomUUID()
  const params = new URL(path, location.origin)
  params.searchParams.set("draft", nonce)
  sessionStorage.setItem(slot, JSON.stringify({ nonce, scope, value, until: Date.now() + 30 * 60_000 }))
  return withNext("/login", params.pathname + params.search)
}

export function restoreGuestDraft<T>(scope: string, schema: ZodType<T>): T | undefined {
  if (typeof window === "undefined") return
  try {
    const nonce = new URLSearchParams(location.search).get("draft")
    if (!nonce) return
    const stored = JSON.parse(sessionStorage.getItem(slot) ?? "null")
    if (stored?.scope !== scope || stored.nonce !== nonce || stored.until <= Date.now()) return
    return schema.parse(stored.value)
  } catch { return }
}

export function clearGuestDraft() {
  try { sessionStorage.removeItem(slot) } catch { /* Storage may be disabled. */ }
}
