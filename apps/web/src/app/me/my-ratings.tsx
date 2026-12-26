"use client"

import { useEffect, useEffectEvent, useRef, useState } from "react"
import Link from "next/link"
import { ChevronDown, ChevronRight, Star } from "lucide-react"
import { isMyRatingsPage, type MyRatingsPage } from "@sinan/shared"
import { useAuth } from "@/lib/auth-context"
import { formHeaders } from "@/lib/form-owner"
import { usePersonalReading } from "./personal-reading"

export function MyRatings() {
  const { user, refresh } = useAuth()
  const [page, setPage] = useState<MyRatingsPage & { depth: number }>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const inflight = useRef<AbortController | null>(null)
  const reading = usePersonalReading("rating", user?.id, {
    pageCount: page?.depth ?? 0, hasNextPage: !!page?.nextCursor,
    fetchNextPage: load, isFetching: busy, isError: failed,
  })
  const [open, setOpen] = useState(reading.resume)
  const loadFirst = useEffectEvent(load)
  useEffect(() => {
    if (!reading.resume) return
    const frame = requestAnimationFrame(() => void loadFirst())
    return () => cancelAnimationFrame(frame)
  }, [reading.resume])
  useEffect(() => () => inflight.current?.abort(), [])

  async function load() {
    if (inflight.current || !user) return
    const controller = new AbortController()
    inflight.current = controller
    setBusy(true)
    setFailed(false)
    try {
      const query = page?.nextCursor ? "?cursor=" + encodeURIComponent(page.nextCursor) : ""
      const response = await fetch("/api/me/ratings" + query, {
        cache: "no-store", headers: formHeaders(user.id), signal: controller.signal,
      })
      if (response.status === 401 || response.status === 409) {
        reading.cancel()
        setPage(undefined)
        await refresh()
        return
      }
      if (!response.ok) throw new Error()
      const data: unknown = await response.json()
      if (!isMyRatingsPage(data) || (data.nextCursor && data.nextCursor === page?.nextCursor)) throw new Error()
      const combined = [...(page?.ratings ?? []), ...data.ratings]
      setPage({ ratings: Array.from(new Map(combined.map(row => [row.companyId, row])).values()),
        nextCursor: data.nextCursor, depth: (page?.depth ?? 0) + 1 })
    } catch {
      if (!controller.signal.aborted) setFailed(true)
    } finally {
      inflight.current = null
      setBusy(false)
    }
  }

  return <section className="rounded-2xl border border-border bg-card px-4" aria-label="公司打分">
    <div className="flex flex-wrap items-center justify-between gap-x-2 py-2">
      <button className="inline-flex min-h-11 items-center gap-2 text-left text-base font-semibold"
        aria-expanded={open} aria-controls="my-ratings"
        onClick={() => {
          if (!open && !page) void load()
          setOpen(!open)
        }}>
        <Star aria-hidden className="size-4" />我的打分
        <ChevronDown aria-hidden className={`size-4 text-muted-foreground transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </button>
      <Link href="/rate" className="inline-flex min-h-11 items-center text-sm font-semibold hover:underline">给我的公司打分</Link>
    </div>
    <div id="my-ratings" hidden={!open} className="border-t border-border pb-2" aria-busy={busy}>
      <p className="pt-3 pb-1 text-xs leading-5 text-muted-foreground">仅自己可见。点击公司可修改打分，同一家公司只计一次。</p>
      {page?.ratings.map(row => <Link key={row.companyId} href={`/company/${row.companyId}/ratings`}
        id={`personal-rating-${row.companyId}`} onNavigate={() => reading.remember("personal-rating-" + row.companyId)}
        className="flex min-h-14 items-center justify-between gap-3 rounded-xl py-2 text-sm hover:bg-muted">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{row.companyName}</span>
          <time dateTime={row.updatedAt} className="text-xs text-muted-foreground">{new Date(row.updatedAt).toLocaleDateString("zh-CN")} 更新</time>
        </span>
        <span className="inline-flex items-center gap-1 font-semibold"><Star aria-hidden className="size-4 fill-current" />{row.stars} 星</span>
        <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
      </Link>)}
      {page?.ratings.length === 0 && <p className="py-3 text-sm">你还没有给公司打过分。</p>}
      {busy ? <p role="status" className="py-3 text-sm text-muted-foreground">正在读取打分…</p> :
        (failed || page?.nextCursor) && <button onClick={load} className="min-h-11 w-full text-sm font-semibold hover:underline">
          {failed ? "打分记录加载失败，点击重试" : "更多打分"}
        </button>}
    </div>
  </section>
}
