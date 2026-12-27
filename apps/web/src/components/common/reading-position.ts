"use client"

import { useEffect } from "react"
import { useQueryClient, type QueryKey } from "@tanstack/react-query"

export function historyEntry() {
  if (typeof window === "undefined") return
  // Older mobile browsers can still match the source path and feed filters.
  const browser = window as Window & { navigation?: { currentEntry?: { key: string } | null } }
  return browser.navigation?.currentEntry?.key ?? window.location.pathname
}

export type ReadingPosition = {
  targetId: string
  owner?: string
  entry?: string
  top: number
  depth: number
  returning: boolean
}

type LoadState = { isFetching: boolean; isError: boolean }
export type PagedState = LoadState & {
  hasNextPage: boolean
  data?: { pages: unknown[] }
  pageCount?: number
  fetchNextPage: (options: { cancelRefetch: boolean }) => Promise<unknown>
}
export type PageState = PagedState | (LoadState & {
  isSuccess: boolean; hasNextPage?: undefined; fetchNextPage?: undefined
})

// Store the anchor only. Read the requested pages through the feed's usual
// visibility checks, with a bounded depth and no scroll jumps after input.
export function useRestorePosition(key: QueryKey, saved: ReadingPosition | undefined, posts: PageState, minTop = 68) {
  const client = useQueryClient()
  const { isFetching, isError, hasNextPage, fetchNextPage } = posts
  const pages = hasNextPage === undefined ? Number(posts.isSuccess) : posts.pageCount ?? posts.data?.pages.length ?? 0

  useEffect(() => {
    if (!saved) return
    const cancel = () => {
      if (client.getQueryData(key) === saved) client.removeQueries({ queryKey: key, exact: true })
    }
    // Browser scroll restoration may run while the list is still empty.
    // Only direct interaction should override the requested position.
    const events = ["pointerdown", "touchmove", "wheel", "keydown"] as const
    events.forEach(event => window.addEventListener(event, cancel, { passive: true }))
    return () => events.forEach(event => window.removeEventListener(event, cancel))
  }, [client, key, saved])

  useEffect(() => {
    if (!saved || isFetching || isError || !pages || client.getQueryData(key) !== saved) return
    if (pages < saved.depth && hasNextPage && !document.getElementById(saved.targetId)) {
      void fetchNextPage({ cancelRefetch: false })
      return
    }
    let settle = 0
    const frame = requestAnimationFrame(() => {
      if (client.getQueryData(key) !== saved) return
      const link = document.getElementById(saved.targetId)
      if (!link) {
        client.removeQueries({ queryKey: key, exact: true })
        return
      }
      link.focus({ preventScroll: true })
      const top = Math.max(minTop, Math.min(saved.top, window.innerHeight - 152))
      const align = () => window.scrollBy({ top: link.getBoundingClientRect().top - top, behavior: "instant" })
      align()
      // Back may restore the old document offset after the first paint.
      // Correct it once after hydration, never after user input or a focus change.
      settle = window.setTimeout(() => {
        if (client.getQueryData(key) !== saved) return
        if (document.activeElement === link && link.isConnected) align()
        client.removeQueries({ queryKey: key, exact: true })
      }, 120)
    })
    return () => { cancelAnimationFrame(frame); window.clearTimeout(settle) }
  }, [client, key, minTop, saved, pages, isFetching, isError, hasNextPage, fetchNextPage])
}
