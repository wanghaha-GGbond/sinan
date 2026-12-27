"use client"

import type { QueryClient } from "@tanstack/react-query"
import { historyEntry } from "@/components/common/reading-position"
import { withNext } from "@/lib/navigation"

export const draftLifetime = 15 * 60_000

// One pending sign-in per editor type. The URL holds only an opaque ticket.
// Keep the text out of both browser storage and the navigation history.
export function createDraftHandoff<T>(kind: "post" | "reply" | "rating") {
  let pending: {
    client: QueryClient; scope: string; nonce: string; value: T; until: number
    entry?: string; source: string; clear: () => void
  } | undefined

  function login(client: QueryClient, scope: string, path: URL, value: T) {
    pending?.clear()
    const nonce = crypto.randomUUID()
    path.searchParams.set("draft", nonce)
    const destination = path.pathname + path.search
    const cache = client.getQueryCache()
    // AuthProvider clears queries on sign-in, sign-out and external changes.
    // Only this tab's successful login/registration also sets local-login.
    const marker = cache.build(client, { queryKey: ["forum-handoff", kind, nonce], gcTime: draftLifetime })
    const unsubscribe = cache.subscribe(event => {
      if (event.type !== "removed") return
      if (event.query.queryKey[0] === "local-login") clear()
      if (event.query === marker) {
        const next = new URLSearchParams(location.search).get("next")
        queueMicrotask(() => {
          if (next !== destination || !client.getQueryData(["local-login"])) clear()
        })
      }
    })
    const timer = window.setTimeout(clear, draftLifetime)
    function clear() {
      if (pending?.nonce !== nonce) return
      pending = undefined
      window.clearTimeout(timer)
      unsubscribe()
      cache.remove(marker)
    }
    pending = {
      client, scope, value, nonce, until: Date.now() + draftLifetime, clear,
      entry: historyEntry(), source: location.pathname + location.search,
    }
    return withNext("/login", destination)
  }

  function read(client: QueryClient, scope: string, owner: string | undefined, nonce: string | null) {
    if (!pending || pending.client !== client || pending.scope !== scope || pending.until <= Date.now()) return
    if (owner) {
      if (nonce === pending.nonce && client.getQueryData(["local-login"]) === owner) return pending.value
      return
    }
    // Browser Back cancelled sign-in. Only the original guest entry may
    // resume a post or rating. Replies already have their own per-thread memory.
    if (kind !== "reply" && pending.entry === historyEntry() && pending.source === location.pathname + location.search) {
      return pending.value
    }
  }

  function discard(scope: string) {
    if (pending?.scope === scope) pending.clear()
  }
  return { login, read, discard }
}
