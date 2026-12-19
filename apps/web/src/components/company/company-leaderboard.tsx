"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight, ChevronDown, Star } from "lucide-react"

import { CompanyLogo } from "@/components/company/company-logo"
import type { CompanyLeaderboardData } from "@/lib/server/company-leaders"

type Period = "year" | "month"

const medals = [
  "bg-amber-100 text-amber-900",
  "bg-slate-200 text-slate-700",
  "bg-orange-100 text-orange-900",
]

export function CompanyLeaderboard({ year, month, featured }: CompanyLeaderboardData) {
  const [period, setPeriod] = useState<Period>("year")
  const [expanded, setExpanded] = useState(false)
  const section = useRef<HTMLElement>(null)
  const selected = period === "year" ? year : month
  const ranked = selected.leaders.length > 0
  const companies = ranked ? selected.leaders : featured
  // Five rows on either layout. Wide screens fit two companies per row.
  const visible = expanded ? companies : companies.slice(0, 10)

  return (
    <section ref={section} className="mt-5 scroll-mt-16 overflow-hidden rounded-2xl border border-border bg-card sm:mt-7" aria-labelledby="company-leaders-heading">
      <div className="flex items-center justify-between gap-2 bg-primary-tint px-3 py-3 sm:px-5">
        <div>
          <h2 id="company-leaders-heading" className="text-base font-bold text-foreground sm:text-xl">
            {period === "year" ? "年度" : "本月"}公司评分榜
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {selected.label}{process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" && <span className="font-medium text-primary-deep"> · 示例数据</span>}
          </p>
        </div>
        <div className="flex shrink-0 rounded-xl border border-border bg-card p-0.5" role="group" aria-label="榜单周期">
          {(["year", "month"] as const).map(value => (
            <button key={value} type="button" aria-pressed={period === value}
              onClick={() => {
                if (value !== period) { setPeriod(value); setExpanded(false) }
              }}
              className={`min-h-10 rounded-lg px-2.5 text-sm font-medium ${period === value ? "bg-primary-hover text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              {value === "year" ? "年度" : "本月"}
            </button>
          ))}
        </div>
      </div>
      {!ranked && <p className="px-4 pt-3 text-sm text-muted-foreground">
        暂无达到 3 人打分的公司。{companies.length ? "你可以先看看这些公司。" : ""}
      </p>}
      {companies.length ? (
        <ol id="company-leaders-list" aria-label={ranked ? "公司评分排行" : "更多公司"}
          className="grid grid-cols-1 px-3 sm:px-5 lg:grid-cols-2 lg:gap-x-8">
          {visible.map((company, index) => (
            <li key={company.id} className={`min-w-0 border-b border-border/70 ${!expanded && index >= 5 ? "hidden lg:block" : ""}`}>
              <Link href={`/company/${company.id}`}
                className="group flex min-h-[52px] items-center gap-2 py-1.5 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring sm:gap-3 sm:py-2">
                {ranked && <span className={`grid size-5 shrink-0 place-items-center rounded-md text-xs font-bold tabular-nums ${medals[index] ?? "text-muted-foreground"}`}>
                  {index + 1}
                </span>}
                <CompanyLogo company={company} className="size-8 shrink-0 p-1 sm:size-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold leading-5 group-hover:underline sm:text-base">{company.name}</span>
                  <span className="block truncate text-xs leading-4 text-muted-foreground">{company.industry} · {company.city}</span>
                </span>
                {ranked && company.score !== null && <span className="shrink-0 text-right tabular-nums">
                  <span className="flex items-center justify-end gap-1 text-sm font-bold text-primary-deep">
                    <Star className="size-3.5 fill-current" aria-hidden="true" />{company.score.toFixed(1)}
                  </span>
                  <span className="block text-xs leading-4 text-muted-foreground">{company.reviewCount} 份评分</span>
                </span>}
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <Link href="/rate" className="inline-flex min-h-11 items-center gap-1 px-4 text-sm font-semibold text-primary-deep hover:underline">
          给公司打分<ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      )}
      {(ranked || companies.length > 5) && <div className={`flex min-h-11 items-center justify-between gap-1 px-3 sm:px-5 ${ranked ? "" : "lg:hidden"}`}>
        {ranked && <p className="text-xs text-muted-foreground">按均分排序 · 至少 3 人打分</p>}
        {companies.length > 5 && (
          <button type="button" aria-controls="company-leaders-list" aria-expanded={expanded}
            className={`ml-auto inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-primary-deep hover:underline ${companies.length <= 10 ? "lg:hidden" : ""}`}
            onClick={() => {
              if (expanded) section.current?.scrollIntoView({ block: "start" })
              setExpanded(!expanded)
            }}>
            {expanded ? (ranked ? "收起榜单" : "收起") : ranked ? `查看前 ${companies.length} 名` : "查看更多公司"}
            <ChevronDown className={`size-4 ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
        )}
      </div>}
    </section>
  )
}
