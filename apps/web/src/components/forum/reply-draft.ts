"use client"

import { useEffect, useState } from "react"
import { skipToken, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { createDraftHandoff, draftLifetime } from "./draft-handoff"

type Draft = { content: string; parentReplyId?: string; requestId?: string }
const replies = createDraftHandoff<Draft>("reply")

function loginWithReply(client: QueryClient, postId: string, discussion: string, draft: Draft) {
  const path = new URL(discussion, location.origin)
  if (draft.parentReplyId) path.searchParams.set("replyId", draft.parentReplyId)
  return replies.login(client, postId, path, draft)
}

export function useReplyDraft(postId: string, owner: string | undefined, nonce: string | null) {
  const client = useQueryClient()
  const key = ["reply-draft", owner ?? null, postId]
  // One inactive post expires after 15 minutes. Logout, login and external
  // session changes clear every entry through the existing auth provider.
  const { data: cached } = useQuery<Draft>({ queryKey: key, queryFn: skipToken, gcTime: draftLifetime })
  const [resumed] = useState(() => replies.read(client, postId, owner, nonce) ?? cached)
  const [draft, setDraft] = useState<Draft>(resumed ?? { content: "" })
  useEffect(() => {
    replies.discard(postId)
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
