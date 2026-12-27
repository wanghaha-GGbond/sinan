"use client"

import { useEffect, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { historyEntry, useRestorePosition, type PagedState, type ReadingPosition } from "@/components/common/reading-position"

const key = ["personal-reading-position"]
type Section = "rating" | "review"
type Position = ReadingPosition & { section: Section; expires: number }

// The dashboard can take longer than a user's first scroll. Respect that
// interaction even before the authenticated lists are available to mount.
export function usePendingPersonalReturn() {
  const client = useQueryClient()
  useEffect(() => {
    const saved = client.getQueryData<Position>(key)
    if (!saved || saved.entry !== historyEntry()) return
    const cancel = () => {
      if (client.getQueryData(key) === saved) client.removeQueries({ queryKey: key, exact: true })
    }
    const events = ["pointerdown", "touchmove", "wheel", "keydown"] as const
    events.forEach(event => window.addEventListener(event, cancel, { passive: true }))
    return () => events.forEach(event => window.removeEventListener(event, cancel))
  }, [client])
}

// Mounted only after /api/me has verified the current viewer. Keep a single
// anchor, never the private rows or their cursors, in this tab's auth cache.
export function usePersonalReading(section: Section, owner: string | undefined, pages: PagedState & { pageCount: number }) {
  const client = useQueryClient()
  const [origin] = useState(() => {
    const saved = client.getQueryData<Position>(key)
    if (owner && saved?.owner === owner && saved.entry === historyEntry() && saved.expires > Date.now()) return saved
  })
  const saved = origin?.section === section ? origin : undefined
  useRestorePosition(key, saved, pages)
  function remember(targetId: string) {
    const link = document.getElementById(targetId)
    const entry = historyEntry()
    // A pathname alone is not sufficient to distinguish two visits to /me.
    if (!owner || !link || !entry || entry === location.pathname) return
    client.setQueryData<Position>(key, {
      owner, section, targetId, entry, top: link.getBoundingClientRect().top,
      depth: Math.min(pages.pageCount, 5), expires: Date.now() + 5 * 60_000, returning: true,
    })
  }
  function cancel() {
    if (saved && client.getQueryData(key) === saved) client.removeQueries({ queryKey: key, exact: true })
  }
  return { remember, cancel, resume: !!saved, hasOrigin: !!origin }
}
