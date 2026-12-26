"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import type { ZodType } from "zod"
import { createDraftHandoff } from "./draft-handoff"

const posts = createDraftHandoff<unknown>("post")

export function useGuestDraft<T>(scope: string, schema: ZodType<T>, owner?: string) {
  const client = useQueryClient()
  const params = useSearchParams()
  const [draft] = useState<T | undefined>(() => {
    const saved = posts.read(client, scope, owner, params.get("draft"))
    return saved === undefined ? undefined : schema.safeParse(saved).data
  })
  useEffect(() => {
    posts.discard(scope)
    // Erase the old plaintext slot, including after updating during sign-in.
    // Never import it into the current session.
    try { sessionStorage.removeItem("zaichang:forum:sign-in") } catch { /* Storage may be disabled. */ }
  }, [scope])

  function continueAfterLogin(path: string, value: T) {
    return posts.login(client, scope, new URL(path, location.origin), value)
  }
  return { draft, continueAfterLogin }
}
