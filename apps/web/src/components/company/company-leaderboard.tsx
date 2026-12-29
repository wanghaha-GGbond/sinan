"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight, ChevronDown, SlidersHorizontal, Trophy } from "lucide-react"

import { CompanyRating } from "./star-rating"
import { CompanyLogo } from "@/components/company/company-logo"
import type { CompanyLeader, CompanyLeaderboardData } from "@/lib/server/company-leaders"
import { replaceUrlSearchParams, useUrlSearchParams } from "@/lib/use-url-search-params"
import styles from "./company-experience.module.css"

function PeriodScore({ label, rows, id }: { label: string; rows: CompanyLeader[]; id: string }) {
  const index = rows.findIndex(item => item.id === id)
  const entry = rows[index]
  return <div className="min-w-0 flex-1">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm tabular-nums">
      {entry?.score != null ? <>
        <CompanyRating score={entry.displayScore ?? entry.score} />
        <span className="text-xs text-muted-foreground">第 {index + 1} 名 · {entry.reviewCount.toLocaleString("zh-CN")} 份</span>
      </> : <span className="text-muted-foreground">未上榜</span>}
    </dd>
  </div>
}

export function CompanyLeaderboard({ year, month, featured }: CompanyLeaderboardData) {
  const params = useUrlSearchParams()
  const period = params.get("board") === "month" ? "month" : "year"
  const selected = period === "year" ? year : month
  const ranked = selected.leaders.length > 0
  const companies = ranked ? selected.leaders : featured
  const section = useRef<HTMLElement>(null)
  const [filterOpen, setFilterOpen] = useState(false)
  const industries = [...new Set(selected.leaders.map(row => row.industry).filter(Boolean))]
  const cities = [...new Set(selected.leaders.map(row => row.city).filter(Boolean))]
  const industry = industries.find(item => item === params.get("boardIndustry")) ?? ""
  const city = cities.find(item => item === params.get("boardCity")) ?? ""
  const filtered = Boolean(industry || city)
  // Filter the published list, never renumber the remaining companies as sector leaders.
  const rows = companies.map((company, index) => ({ company, rank: index + 1 })).filter(({ company }) =>
    (!industry || company.industry === industry) && (!city || company.city === city))
  const count = rows.length
  const limit = params.get("boardSize") === "all" ? count : params.get("boardSize") === "10" ? 10 : 5
  const expanded = limit > 5 && count > 5
  const visible = rows.slice(0, Math.max(10, limit))
  const nextLabel = (number: number) => !ranked ? "查看更多公司" : filtered ? `查看 ${number} 家` : `查看前 ${number} 名`
  const showFilters = filterOpen || filtered
  function update(changes: Record<string, string>) {
    const query = new URLSearchParams(window.location.search)
    for (const [key, value] of Object.entries(changes)) {
      if (value) query.set(key, value)
      else query.delete(key)
    }
    replaceUrlSearchParams(query)
  }
  function filter(changes: Record<string, string>) {
    update({ boardSize: "", compare: "", ...changes })
  }

  return (
    <section ref={section} className={`${styles.board} mt-1 scroll-mt-16 lg:mt-4`} aria-labelledby="company-leaders-heading">
      <div className="flex min-h-[60px] flex-wrap items-center justify-between gap-x-1 py-2 sm:gap-x-3">
        <div aria-live="polite" className="mr-auto">
          <h2 id="company-leaders-heading" className="flex items-center gap-1.5 text-base font-semibold max-[350px]:text-[15px] sm:text-lg">
            <Trophy className="size-4 text-[#a46b06] dark:text-[#e7b75e]" strokeWidth={1.7} aria-hidden />
            {period === "year" ? "年度" : "本月"}公司评分榜
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {selected.label}
            {ranked && process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" && <span>示例数据</span>}
          </p>
        </div>
        <div className={styles.period} role="group" aria-label="榜单周期">
          {(["year", "month"] as const).map(value => (
            <button key={value} type="button" aria-pressed={period === value}
              onClick={() => {
                if (value === period) return
                setFilterOpen(false)
                filter({ board: value === "year" ? "" : value, boardIndustry: "", boardCity: "" })
              }}
              className="min-h-11 min-w-11 text-[13px] font-medium hover:text-foreground sm:px-3">
              {value === "year" ? "年度" : "本月"}
            </button>
          ))}
        </div>
        {ranked && <button type="button" aria-expanded={showFilters} aria-controls="leader-filters"
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground aria-expanded:text-[var(--orbit)]"
          onClick={() => {
            if (filtered) filter({ boardCity: "", boardIndustry: "" })
            setFilterOpen(!showFilters)
          }}>
          <SlidersHorizontal className="size-4 shrink-0" aria-hidden />
          <span className="max-[435px]:sr-only">{filtered ? "清除榜内筛选" : showFilters ? "收起筛选" : "榜内筛选"}</span>
        </button>}
      </div>
      {ranked ? (
        <div hidden={!showFilters} id="leader-filters" className="pb-3">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <select aria-label="榜内行业" className="min-h-11 min-w-0 rounded-xl bg-muted px-2" value={industry}
              onChange={event => filter({ boardIndustry: event.target.value })}>
              <option value="">全部行业</option>
              {industries.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
            <select aria-label="榜内地区" className="min-h-11 min-w-0 rounded-xl bg-muted px-2" value={city}
              onChange={event => filter({ boardCity: event.target.value })}>
              <option value="">全部地区</option>
              {cities.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>
        </div>
      ) : <p className="border-t border-border py-3 text-sm leading-6 text-muted-foreground">
        暂无达到 3 人打分的公司。{count ? "可以先看看这些公司。" : ""}
      </p>}
      {count ? (
        <ol id="company-leaders-list" aria-label={ranked ? "公司评分排行" : "更多公司"}
          className="grid grid-cols-1 items-start gap-1.5 pb-1 lg:grid-cols-2 lg:gap-x-3 lg:gap-y-2">
          {visible.map(({ company, rank }, index) => {
            const open = ranked && params.get("compare") === company.id
            const base = `/company/${encodeURIComponent(company.id)}`
            return <li key={company.id} value={rank} data-rank={ranked ? rank : undefined} className={`${styles.row} min-w-0 ${index >= limit ? "hidden lg:block" : ""}`}>
              <div className="flex min-w-0 items-center">
                <Link href={base} prefetch={false}
                  className="group flex min-h-14 min-w-0 flex-1 items-center gap-1.5 rounded-xl py-1.5 pl-1.5 focus-visible:outline-2 focus-visible:outline-ring sm:gap-3 sm:pl-2.5">
                  {ranked && <span className={styles.rank}>{rank}</span>}
                  <CompanyLogo company={company} eager={index < 5} decorative className="size-8 shrink-0 rounded-lg p-1 sm:size-8" />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[15px] font-semibold leading-5 group-hover:underline" title={company.name}>{company.name}</span>
                      {ranked && company.score !== null && <CompanyRating score={company.displayScore ?? company.score} />}
                    </span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
                      <span className="truncate">{company.city}{company.industry && <span className={ranked ? "max-[390px]:hidden" : ""}> · {company.industry}</span>}</span>
                      {ranked && <span className="shrink-0">· {company.reviewCount.toLocaleString("zh-CN")} 份评分</span>}
                    </span>
                  </span>
                </Link>
                {ranked && <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                  aria-label={`${company.name}年度与月度评分对照`} aria-expanded={open} aria-controls={`leader-${company.id}`}
                  onClick={() => update({ compare: open ? "" : company.id })}>
                  <ChevronDown aria-hidden className={`size-4 ${open ? "rotate-180" : ""}`} />
                </button>}
              </div>
              {ranked && <div hidden={!open} id={`leader-${company.id}`} className="mx-1.5 mb-1.5 rounded-xl bg-muted px-3 pt-3">
                {open && <>
                  <p className="mb-2 text-xs text-muted-foreground min-[391px]:hidden">{company.city} · {company.industry}</p>
                  <dl className="flex gap-3">
                    <PeriodScore label={year.label} rows={year.leaders} id={company.id} />
                    <PeriodScore label={month.label} rows={month.leaders} id={company.id} />
                  </dl>
                  <div className="mt-2 grid grid-cols-2 border-t border-border text-center text-[13px] font-medium">
                    <Link href={base + "/community"} prefetch={false} className="min-h-11 content-center hover:underline">公司社区</Link>
                    <Link href={base + "/ratings"} prefetch={false} className="min-h-11 content-center text-[var(--orbit)] hover:underline">给公司打分</Link>
                  </div>
                </>}
              </div>}
            </li>
          })}
        </ol>
      ) : filtered ? (
        <p className="py-4 text-sm text-muted-foreground">本期上榜公司中没有匹配项，试试其他行业或地区。</p>
      ) : (
        <Link href="/rate" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary-deep hover:underline">
          给公司打分<ArrowRight className="size-4" aria-hidden />
        </Link>
      )}
      {(ranked || count > 5) && <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-1 text-xs">
        {ranked && <p className="my-1 text-muted-foreground" role="status">{filtered ? `榜内 ${count} 家 · 保留原名次` : "按均分排序 · 至少 3 人打分"}</p>}
        {count > 5 && <div className={`ml-auto flex flex-wrap items-center justify-end gap-3 sm:text-sm ${count <= 10 ? "lg:hidden" : ""}`}>
          {count > 10 && limit === 10 && (
            <button type="button" aria-controls="company-leaders-list" className="min-h-11 font-medium hover:underline" onClick={() => update({ boardSize: "all" })}>
              {nextLabel(count)}
            </button>
          )}
          <button type="button" aria-controls="company-leaders-list" aria-expanded={expanded}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 font-semibold text-[var(--orbit)] hover:underline"
            onClick={() => {
              if (expanded) section.current?.scrollIntoView({ block: "start" })
              update({ boardSize: expanded ? "" : window.matchMedia("(min-width: 64rem)").matches ? "all" : "10" })
            }}>
            {expanded ? (ranked ? "收起榜单" : "收起") : <>
              <span className="lg:hidden">{nextLabel(Math.min(count, 10))}</span>
              <span className="hidden lg:inline">{nextLabel(count)}</span>
            </>}
            <ChevronDown className={`size-4 ${expanded ? "rotate-180" : ""}`} aria-hidden />
          </button>
        </div>}
      </div>}
    </section>
  )
}
