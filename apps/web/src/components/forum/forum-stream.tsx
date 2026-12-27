"use client"

import { useEffect, useRef, useState } from "react"
import { useInfiniteQuery } from "@tanstack/react-query"
import { ArrowUp, ChevronRight, PenLine, RefreshCw } from "lucide-react"
import Link from "next/link"
import { conversationTopic, isDiscoveryPage } from "@sinan/shared/src/forum-discovery"
import { forumFetch } from "./forum-client"
import { CompanyLogo } from "@/components/company/company-logo"
import type { DiscussionStarter } from "./post-composer"

// Keep a real button for keyboard users, failed requests and older browsers.
// A short, already-visible page should not start a chain of requests on mount.
export function LoadMore({ busy, failed, load, subject, eager = false }: {
  busy: boolean; failed: boolean; load: () => void; subject: string; eager?: boolean
}) {
  const sentinel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const button = sentinel.current
    if (!button || failed || busy || !("IntersectionObserver" in window)) return
    let inRange = false
    let started = false
    function next() {
      if (!inRange || started) return
      started = true
      load()
    }
    const observer = new IntersectionObserver(entries => {
      inRange = entries.some(e => e.isIntersecting)
      if (eager || window.scrollY > 0) next()
    }, { rootMargin: "0px 0px 460px" })
    observer.observe(button)
    window.addEventListener("scroll", next, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener("scroll", next)
    }
  }, [load, failed, busy, eager])
  return <button type="button" ref={sentinel} disabled={busy} onClick={load}
    className="min-h-14 w-full text-sm font-semibold text-[var(--orbit)] hover:bg-muted disabled:text-muted-foreground">
    {busy ? "正在加载…" : (failed ? "重试更多" : "更多") + subject}
  </button>
}

export function StreamBar({ company, sort, feed, first, watch, busy, refresh, choose }: {
  company: string; sort: string; feed: string; first?: string; watch: boolean; busy: boolean
  refresh: () => void; choose: (view: string) => void
}) {
  const [arrival, setArrival] = useState<string>()
  useEffect(() => {
    if (!watch) return
    const controller = new AbortController()
    let checking = false
    async function probe() {
      if (document.hidden || checking) return
      checking = true
      try {
        const url = "/api/forum/posts?preview=latest" + (company ? "&companyId=" + encodeURIComponent(company) : "")
        const result = await forumFetch<{ id: string | null }>(url, { signal: controller.signal })
        if (!controller.signal.aborted) setArrival(result.id || undefined)
      } catch { /* A background check should never obscure the current page. */ }
      finally { checking = false }
    }
    const timer = setInterval(probe, 45000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [watch, company, first])
  const active = feed === "all" ? sort : feed
  return <div className="flex items-center gap-5 border-b border-border px-4 sm:px-5" role="group" aria-label="动态排序">
    {[["latest", "最新"], ["useful", "最多赞同"], ...(!company ? [["following", "关注"]] : [])].map(([view, label]) =>
      <button key={view} type="button" aria-pressed={active === view} onClick={() => choose(view)}
        className="min-h-12 min-w-11 border-b-2 border-transparent text-sm font-medium text-muted-foreground hover:text-foreground aria-pressed:border-[var(--orbit)] aria-pressed:font-bold aria-pressed:text-[var(--orbit)]">{label}</button>)}
    <button type="button" aria-label="刷新讨论" disabled={busy} onClick={refresh} className="stream-refresh ml-auto grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-muted">
      <RefreshCw size={16} aria-hidden className={busy ? "motion-safe:animate-spin" : ""} /></button>
    {watch && arrival && arrival !== first && <button type="button" disabled={busy} onClick={refresh}
      className="fixed top-20 left-1/2 z-40 flex min-h-11 -translate-x-1/2 items-center gap-1 rounded-full bg-[#1465de] px-4 text-sm font-semibold text-white shadow-md">
      <ArrowUp size={16} aria-hidden />有新讨论</button>}
  </div>
}

export function ExploreTopics({ write, refresh }: { write: (starter: DiscussionStarter) => void; refresh: () => void }) {
  const topics = useInfiniteQuery({
    queryKey: ["forum", "explore"], initialPageParam: "",
    queryFn: async ({ pageParam, signal }) => {
      const data = await forumFetch<unknown>("/api/forum/explore" + (pageParam ? "?after=" + encodeURIComponent(pageParam) : ""), { signal })
      if (!isDiscoveryPage(data) || (data.nextCursor && data.nextCursor <= pageParam)) throw new Error("无效的公司列表")
      return data
    },
    getNextPageParam: page => page.nextCursor ?? undefined, staleTime: 300000, retry: false,
  })
  const items = topics.data?.pages.flatMap(p => p.companies) ?? []
  return <section aria-label="探索公司话题" className="border-t border-border px-4 pb-6 sm:px-5">
    <div className="flex items-center justify-between gap-2 pt-5 pb-1"><h2 className="text-lg font-bold">接着逛 · 公司话题</h2>
      <button type="button" onClick={refresh} className="min-h-11 text-sm text-[var(--orbit)]">刷新动态 ↑</button></div>
    <p className="pb-3 text-sm text-muted-foreground">公开帖子已读完。挑个话题，邀请同行聊聊。</p>
    {items.map((company, i) => {
      const { category, title, cue } = conversationTopic(i)
      return <article key={company.id} data-testid="discovery-topic" className="border-t border-border py-4 [content-visibility:auto] [contain-intrinsic-size:auto_190px]">
        <Link prefetch={false} href={`/company/${company.id}/community`} className="flex min-h-11 items-center gap-2.5">
          <CompanyLogo decorative company={company} className="size-9 p-1.5 text-xs sm:size-9" />
          <span className="min-w-0 flex-1"><strong className="block truncate text-sm">{company.name}</strong>
            <span className="block truncate text-xs text-muted-foreground">{[company.industry, company.city].filter(Boolean).join(" · ")}</span></span>
          <ChevronRight size={16} aria-hidden className="text-muted-foreground" />
        </Link>
        <h3 className="mt-3 text-lg leading-snug font-semibold">{title}</h3>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{cue}</p>
        <div className="mt-3 flex items-center gap-5 text-sm">
          <button type="button" onClick={() => write({ companyId: company.id, category, title })}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--orbit-soft)] px-4 font-semibold text-[var(--orbit)]">
            <PenLine size={15} aria-hidden />聊这个话题</button>
          <Link prefetch={false} className="inline-flex min-h-11 items-center text-muted-foreground hover:text-foreground"
            href={`/company/${company.id}/ratings`}>给公司打分</Link>
        </div>
      </article>
    })}
    {topics.isError && <p role="alert" className="text-sm text-muted-foreground">公司话题加载失败。</p>}
    {topics.isPending || topics.hasNextPage || topics.isError ? <LoadMore eager subject="话题" busy={topics.isFetching}
      failed={topics.isError} load={() => void (topics.data ? topics.fetchNextPage({ cancelRefetch: false }) : topics.refetch())} />
      : <button type="button" className="min-h-12 w-full text-sm text-[var(--orbit)]" onClick={refresh}>回到顶部，看看新讨论 ↑</button>}
  </section>
}
