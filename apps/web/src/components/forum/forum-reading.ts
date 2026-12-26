"use client"

import { useEffect } from "react"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { historyEntry, useRestorePosition, type ReadingPosition, type PageState } from "@/components/common/reading-position"
import { threadHref } from "./forum-path"

// Keep one short-lived reading position in this tab. The auth provider clears
// the QueryClient on account changes. No post text, replies or drafts are cached.
const key = ["forum-reading-position"]
type Position = ReadingPosition & {
  postId: string
  href: string
  expanded: boolean
}

export function rememberPost(client: QueryClient, owner: string | undefined, postId: string,
  href: string, pages: number, expanded: boolean) {
  const link = document.getElementById("forum-post-" + postId)
  if (!link) return
  client.setQueryData<Position>(key, {
    postId, owner, href, targetId: link.id, entry: historyEntry(), top: link.getBoundingClientRect().top,
    depth: Math.min(4, pages), expanded, returning: false,
  })
}

// Arm the source only once the matching detail mounted. Browser Back reuses
// the original history entry. The in-page link creates a new one instead.
export function useThreadReturn(postId: string, back: string, inline: boolean) {
  const client = useQueryClient()
  const href = threadHref(postId, back)
  useEffect(() => {
    if (inline) return
    const saved = client.getQueryData<Position>(key)
    if (saved?.href === href && !saved.returning) {
      client.setQueryData<Position>(key, { ...saved, returning: true })
    }
  }, [client, href, inline])
  return () => {
    const saved = client.getQueryData<Position>(key)
    if (saved?.href === href) {
      client.setQueryData<Position>(key, { ...saved, returning: true, entry: undefined })
    }
  }
}

export function useReadingReturn(feed: string, owner: string | undefined, ready: boolean, posts: PageState) {
  const client = useQueryClient()
  const candidate = client.getQueryData<Position>(key)
  const saved = ready && candidate?.returning && candidate.owner === owner &&
    (!candidate.entry || candidate.entry === historyEntry()) &&
    threadHref(candidate.postId, feed) === candidate.href ? candidate : undefined
  useRestorePosition(key, saved, posts)
  return saved?.expanded ? saved.postId : undefined
}
