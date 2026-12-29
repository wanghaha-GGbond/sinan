import type { RefObject } from "react"
import { Platform, type NativeScrollEvent, type ScrollView } from "react-native"
import { createHistoryReturn } from "./historyReturn"

type Position = {
  company: string
  owner: string | null
  pages: number
  anchor?: { id: string; top: number }
  expires: number
}

// A company discussion remembers only the viewport, never a post id, title
// or response. Its return must not jump down to a previously read review.
type PreviewPosition = Pick<Position, "company" | "expires"> & { offset: number }
const history = createHistoryReturn<Position | PreviewPosition>()
const web = Platform.OS === "web"
const lifetime = 15 * 60_000
const maxPages = 4

// One instance per mounted company. Native tabs retain this instance, while
// browser Back may remount the screen and needs the matching history entry.
export function companyReviewReading(company: string, scroll: RefObject<ScrollView | null>) {
  const rows = new Map<string, { y: number; height: number }>()
  let local: Position | PreviewPosition | undefined
  let current: Position | undefined
  let target: Position | undefined
  let verified = false
  let previouslySaved = false
  let listTop: number | undefined
  let interrupted = false
  let ready = false
  let frame: number | undefined
  let offset = 0
  let previewReady = false
  let previewOffset: number | undefined
  let restored: Position["anchor"]

  function forget() {
    history.clear()
    verified = false
    previouslySaved = false
    local = undefined
    current = undefined
    target = undefined
    restored = undefined
    previewOffset = undefined
  }

  function reset() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    current = undefined
    target = undefined
    restored = undefined
    previewReady = false
    previewOffset = undefined
    verified = false
    ready = false
    interrupted = false
    // The list container may retain its size and never emit a second onLayout.
    rows.clear()
  }

  function save() {
    if (!verified || !current || target || (!current.anchor && current.pages < 2)) return
    current.expires = Date.now() + lifetime
    if (web) {
      history.save(current)
      previouslySaved = true
    } else local = current
  }

  function stop() {
    interrupted = true
    target = undefined
    restored = undefined
    previewOffset = undefined
  }

  function restorePreview() {
    if (!previewReady || previewOffset === undefined) return
    scroll.current?.scrollTo({ y: previewOffset, animated: false })
    previewOffset = undefined
  }

  function restore() {
    const anchor = target?.anchor
    if (!ready || !anchor || listTop === undefined || !current) return
    const row = rows.get(anchor.id)
    if (!row) return
    target = undefined
    current.anchor = anchor
    restored = anchor
    scroll.current?.scrollTo({ y: Math.max(0, listTop + row.y - anchor.top), animated: false })
    save()
  }

  return {
    forget, reset, stop,
    openDiscussion() {
      forget()
      const saved = { company, offset, expires: Date.now() + lifetime }
      if (web) {
        history.save(saved)
        previouslySaved = true
      } else local = saved
    },
    preview() {
      previewReady = true
      restorePreview()
    },
    async returning() {
      // Expo can focus the previous tab before the browser applies Back.
      // Never treat the outgoing history entry as the reader's destination.
      if (web && previouslySaved && !history.read()) {
        await new Promise<void>(resolve => {
          const timer = setTimeout(done, 250)
          function done() {
            clearTimeout(timer)
            window.removeEventListener("popstate", done)
            resolve()
          }
          window.addEventListener("popstate", done)
        })
      }
      const saved = web ? history.read() : local
      if (saved?.company !== company || saved.expires <= Date.now()) return false
      if ("offset" in saved) {
        if (!interrupted) previewOffset = saved.offset
        restorePreview()
        return false
      }
      return true
    },
    // Public pages render immediately. Their live viewport never enters
    // return history unless this same visit finishes verifying its viewer.
    identify(session: Promise<{ id: string } | null>) {
      const visit: Position = { company, owner: null, pages: 0, expires: Date.now() + lifetime }
      current = visit
      void session.then(user => {
        if (current !== visit) return
        visit.owner = user?.id ?? null
        verified = true
        save()
      }, () => { if (current === visit) forget() })
    },
    start(owner: string | null) {
      const saved = web ? history.read() : local
      forget()
      verified = true
      current = { company, owner, pages: 0, expires: Date.now() + lifetime }
      if (!interrupted && saved?.company === company && "owner" in saved && saved.owner === owner && saved.expires > Date.now()) {
        target = saved
      }
    },
    // Wait for all previously read pages, even if the anchor was the last
    // card on the preceding page. A retry keeps the same target until a drag.
    next(ids: Set<string>, more: boolean) {
      if (!current) return false
      current.pages++
      if (target && more && current.pages < target.pages) return true
      if (current.pages > maxPages) {
        forget()
        return false
      }
      if (!target?.anchor || !ids.has(target.anchor.id)) target = undefined
      if (target) {
        frame = requestAnimationFrame(() => { ready = true; restore() })
      } else save()
      return false
    },
    list(y: number) {
      // A late discussion preview or score breakdown can move the entire
      // review list after a successful return. Stop following on user input.
      if (restored && listTop !== y) {
        const row = rows.get(restored.id)
        if (row) scroll.current?.scrollTo({ y: Math.max(0, y + row.y - restored.top), animated: false })
      }
      listTop = y
      restore()
    },
    row(id: string, layout: { y: number; height: number }) {
      rows.set(id, { y: layout.y, height: layout.height })
      restore()
    },
    scroll(event: NativeScrollEvent) {
      offset = Math.max(0, event.contentOffset.y)
      if (!current || target || listTop === undefined || !current.pages) return
      if (current.anchor && event.contentOffset.y < listTop) return
      const height = event.layoutMeasurement.height
      let nearest = Infinity
      let anchor: Position["anchor"]
      for (const [id, row] of rows) {
        const top = listTop + row.y - event.contentOffset.y
        if (top >= height || top + row.height <= 0) continue
        const distance = Math.abs(top + row.height / 2 - height / 2)
        if (distance < nearest) {
          nearest = distance
          anchor = { id, top }
        }
      }
      // Returning to the controls above the list must not erase the last
      // visible review the reader was on before opening the rating form.
      if (anchor) {
        current.anchor = anchor
        save()
      }
    },
  }
}
