"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight, ChevronLeft, ChevronRight, Star } from "lucide-react"

import { CompanyLogo } from "@/components/company/company-logo"
import type { CompanyLeaderboardData } from "@/lib/server/company-leaders"

type Period = "year" | "month"

export function CompanyLeaderboard({ year, month, featured }: CompanyLeaderboardData) {
  const [period, setPeriod] = useState<Period>("year")
  const [canScroll, setCanScroll] = useState({ left: false, right: false })
  const trackRef = useRef<HTMLDivElement>(null)
  const selected = period === "year" ? year : month
  const ranked = selected.leaders.length > 0
  const cards = ranked ? selected.leaders : featured

  const updateScroll = useCallback(() => {
    const track = trackRef.current
    if (!track) return
    const next = {
      left: track.scrollLeft > 2,
      right: track.scrollLeft + track.clientWidth < track.scrollWidth - 2,
    }
    setCanScroll((current) => current.left === next.left && current.right === next.right ? current : next)
  }, [])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    track.scrollLeft = 0
    const frame = requestAnimationFrame(updateScroll)
    const observer = new ResizeObserver(updateScroll)
    observer.observe(track)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [period, cards, updateScroll])

  function slide(direction: -1 | 1) {
    const track = trackRef.current
    if (!track) return
    track.scrollBy({
      left: direction * track.clientWidth * 0.8,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    })
  }

  return (
    <section className="mt-5 rounded-2xl border border-border bg-gradient-to-br from-primary-tint to-muted/40 py-4 dark:bg-card sm:mt-7 sm:py-5" aria-labelledby="company-leaders-heading">
      <div className="flex items-center justify-between gap-2 px-4 sm:gap-4 sm:px-5">
        <div>
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{selected.label}</p>
          <h2 id="company-leaders-heading" className="mt-1 text-base font-semibold text-foreground sm:text-xl">{period === "year" ? "年度" : "本月"}公司评分榜</h2>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <div className="inline-flex rounded-lg border border-border bg-white p-0.5 dark:bg-background" role="group" aria-label="榜单周期">
            {(["year", "month"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={period === value}
                onClick={() => setPeriod(value)}
                className={`min-h-10 rounded-md px-2.5 text-sm font-medium transition-colors ${period === value ? "bg-primary-hover text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >{value === "year" ? "年度" : "本月"}</button>
            ))}
          </div>
          <div className="hidden items-center gap-1 sm:flex">
            <button type="button" aria-label="上一组公司" title="上一组公司" disabled={!canScroll.left} onClick={() => slide(-1)} className="grid size-9 place-items-center rounded-full border border-border bg-white text-foreground disabled:opacity-35 dark:bg-background"><ChevronLeft className="size-4" /></button>
            <button type="button" aria-label="下一组公司" title="下一组公司" disabled={!canScroll.right} onClick={() => slide(1)} className="grid size-9 place-items-center rounded-full border border-border bg-white text-foreground disabled:opacity-35 dark:bg-background"><ChevronRight className="size-4" /></button>
          </div>
        </div>
      </div>

      <p className="mt-1 px-4 text-xs text-muted-foreground sm:px-5">
        {process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" && <span className="mr-1.5 font-semibold text-primary-deep">示例数据</span>}
        {ranked ? `按本${period === "year" ? "年度" : "月"}的平均分排序，至少 3 人打分。` : `${period === "year" ? "年度" : "本月"}榜单尚待更多评分，先看看这些公司。`}
      </p>

      {cards.length ? (
        <div
          ref={trackRef}
          onScroll={updateScroll}
          className="mt-3 flex scroll-px-4 snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-5"
          aria-label={ranked ? "公司评分排行" : "更多公司"}
        >
          {cards.map((company, index) => (
            <Link
              key={company.id}
              href={`/company/${company.id}`}
              className="group flex w-[162px] shrink-0 snap-start flex-col rounded-lg border border-border bg-card p-3.5 text-foreground shadow-[0_2px_8px_rgba(20,29,34,0.045)] transition-[border-color,box-shadow,transform] duration-200 ease-[var(--ease-out-quart)] hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-[0_8px_20px_rgba(20,29,34,0.09)] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-ring sm:w-[216px] sm:p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <CompanyLogo company={company} className="size-10" />
                {ranked && <span className="rounded-full bg-primary-tint px-2 py-1 text-xs font-bold text-primary-deep">#{index + 1}</span>}
              </div>
              <h3 className="mt-2 truncate font-semibold group-hover:underline">{company.name}</h3>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{company.industry} · {company.city}</p>
              {ranked && <div className="mt-3 flex items-center justify-between gap-1 border-t border-border pt-2">
                {company.score !== null && (
                  <span className="inline-flex items-center gap-1 font-semibold tabular-nums"><Star className="size-4 fill-emerald-700 text-emerald-700" aria-hidden="true" />{company.score.toFixed(1)}<span className="text-xs font-normal text-muted-foreground">/5</span></span>
                )}
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">{company.reviewCount} 份评分</span>
              </div>}
            </Link>
          ))}
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 pt-4 sm:px-5">
          <p className="text-sm text-muted-foreground">暂无可展示的公司。</p>
          <Link href="/rate" className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-emerald-700 hover:underline">给公司打分<ArrowRight className="size-4" aria-hidden="true" /></Link>
        </div>
      )}
    </section>
  )
}
