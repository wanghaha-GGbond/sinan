"use client"

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { historyEntry, useRestorePosition, type PagedState, type ReadingPosition } from "@/components/common/reading-position"

const key = ["inbox-reading-position"]
type Position = ReadingPosition & { postId: string }

// Store one anchor in the current session's QueryClient. Both the list and
// the unread count come from a fresh, permission-checked request on return.
export function useInboxPosition(owner: string | undefined, inbox: PagedState) {
  const client = useQueryClient()
  const saved = client.getQueryData<Position>(key)
  const matches = owner && saved?.returning && saved.owner === owner &&
    (!saved.entry || saved.entry === historyEntry())
  useRestorePosition(key, matches ? saved : undefined, inbox)

  return (id: string, postId: string) => {
    const link = document.getElementById("notice-" + id)
    if (!link || !owner) return
    client.setQueryData<Position>(key, {
      targetId: link.id, postId, owner, entry: historyEntry(), top: link.getBoundingClientRect().top,
      depth: Math.min(5, inbox.data?.pages.length ?? 1), returning: false,
    })
  }
}

export function useInboxReturn(postId: string, fromInbox: boolean) {
  const client = useQueryClient()
  useEffect(() => {
    if (!fromInbox) return
    const saved = client.getQueryData<Position>(key)
    if (saved?.postId === postId && !saved.returning) {
      client.setQueryData<Position>(key, { ...saved, returning: true })
    }
  }, [client, fromInbox, postId])
  // The in-page link creates a new entry. Back uses the one we recorded.
  return () => {
    const saved = client.getQueryData<Position>(key)
    if (fromInbox && saved?.postId === postId) {
      client.setQueryData<Position>(key, { ...saved, returning: true, entry: undefined })
    }
  }
}
