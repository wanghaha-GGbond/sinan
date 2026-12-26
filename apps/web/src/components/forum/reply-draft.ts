"use client"

import { useEffect, useState } from "react"
import { skipToken, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { withNext } from "@/lib/navigation"

type Draft = { content: string; parentReplyId?: string; requestId?: string }
const keep = 15 * 60_000

// Sign-in clears the query cache. Only an explicit guest submission can
// transfer one reply to the same post across this tab's client-side login.
let transfer: { nonce: string; postId: string; draft: Draft; clear: () => void } | undefined

function loginWithReply(client: QueryClient, postId: string, discussion: string, draft: Draft) {
  transfer?.clear()
  const nonce = crypto.randomUUID()
  const path = new URL(discussion, location.origin)
  if (draft.parentReplyId) path.searchParams.set("replyId", draft.parentReplyId)
  path.searchParams.set("draft", nonce)

  function clear() {
    if (transfer?.nonce !== nonce) return
    transfer = undefined
    window.clearTimeout(timer)
    unsubscribe()
  }
  const timer = window.setTimeout(clear, keep)
  // Both local sign-in and a different tab changing accounts clear the cache.
  // Only the first sets a local owner before this microtask runs.
  const unsubscribe = client.getQueryCache().subscribe(event => {
    if (event.type !== "removed") return
    const [name, owner, id] = event.query.queryKey
    if (name === "local-login") clear()
    if (name === "reply-draft" && owner === null && id === postId) {
      queueMicrotask(() => { if (!client.getQueryData(["local-login"])) clear() })
    }
  })
  transfer = { nonce, postId, draft, clear }
  return withNext("/login", path.pathname + path.search)
}

export function useReplyDraft(postId: string, owner: string | undefined, nonce: string | null) {
  const client = useQueryClient()
  const key = ["reply-draft", owner ?? null, postId]
  // One inactive post expires after 15 minutes. Logout, login and external
  // session changes clear every entry through the existing auth provider.
  const { data: cached } = useQuery<Draft>({ queryKey: key, queryFn: skipToken, gcTime: keep })
  const [resumed] = useState(() => {
    const guest = owner && client.getQueryData(["local-login"]) === owner &&
      transfer?.nonce === nonce && transfer?.postId === postId ? transfer.draft : undefined
    return guest ?? cached
  })
  const [draft, setDraft] = useState<Draft>(resumed ?? { content: "" })
  useEffect(() => {
    if (transfer?.postId === postId) transfer.clear()
    if (resumed) client.setQueryData(["reply-draft", owner ?? null, postId], resumed)
  }, [client, owner, postId, resumed])

  function update(value: Draft) {
    setDraft(value)
    client.setQueryData(key, value)
  }
  function sent(requestId: string) {
    // A slow confirmation must not erase a newer draft or resurrect a
    // cleared account after the reader navigates away.
    if (client.getQueryData<Draft>(key)?.requestId === requestId) update({ content: "" })
  }
  return { draft, resumed, update, sent, login: (discussion: string) => loginWithReply(client, postId, discussion, draft) }
}
