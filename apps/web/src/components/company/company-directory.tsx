"use client"

import { Suspense, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { CompanyLeaderboard } from "./company-leaderboard"
import type { CompanyLeaderboardData } from "@/lib/server/company-leaders"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Building2, ChevronDown, Plus, Search, X } from "lucide-react"

import { DirectoryCard } from "./directory-card"
import { CompanyListSkeleton } from "@/components/company/company-list-skeleton"
import { directorySort, type DirectoryPage } from "@/lib/company-directory"
import { replaceUrlSearchParams, useUrlSearchParams } from "@/lib/use-url-search-params"

export function CompanyDirectory({ leaderboard }: { leaderboard?: CompanyLeaderboardData }) {
  return <Suspense fallback={<CompanyListSkeleton variant="directory" />}><DirectoryResults leaderboard={leaderboard} /></Suspense>
}

function DirectoryResults({ leaderboard }: { leaderboard?: CompanyLeaderboardData }) {
  const params = useUrlSearchParams()
  const committed = params.get("q") ?? ""
  const [composition, setComposition] = useState<string | null>(null)
  const query = composition ?? committed
  const searchBox = useRef<HTMLInputElement>(null)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [term, setTerm] = useState(committed.trim())
  useEffect(() => {
    const timer = setTimeout(() => setTerm(committed.trim()), 220)
    return () => clearTimeout(timer)
  }, [committed])
  const searching = composition !== null || term !== committed.trim()
  const city = params.get("city") || "全部"
  const sort = directorySort(params.get("sort"))
  const requestedPage = Number(params.get("page"))
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 1_000_000 ? requestedPage : 1
  const ratedOnly = params.get("rated") === "1"
  function update(key: string, value: string) {
    const next = new URLSearchParams(window.location.search)
    if (key !== "page") next.delete("page")
    if (value) next.set(key, value)
    else next.delete(key)
    replaceUrlSearchParams(next)
    if (key === "page") requestAnimationFrame(() => document.getElementById("company-results")?.scrollIntoView({ block: "start" }))
  }
  function clearSearch() {
    setComposition(null)
    setTerm("")
    update("q", "")
    searchBox.current?.focus()
  }
  function resetFilters() {
    setComposition(null)
    setTerm("")
    setCategoriesOpen(false)
    const next = new URLSearchParams(window.location.search)
    // Returning from a filtered directory should restore the same leaderboard.
    for (const key of ["q", "sort", "city", "rated", "page"]) next.delete(key)
    replaceUrlSearchParams(next)
    searchBox.current?.focus()
  }
  const result = useQuery({
    enabled: !searching,
    queryKey: ["companies", "directory-page", term, city, sort, ratedOnly, page],
    queryFn: async ({ signal }): Promise<DirectoryPage> => {
      const search = new URLSearchParams({ page: String(page), sort })
      if (city !== "全部") search.set("city", city)
      if (term) search.set("q", term)
      if (ratedOnly) search.set("rated", "1")
      const response = await fetch(`/api/companies/search?${search}`, { signal })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = await response.json() as DirectoryPage
      if (!Array.isArray(data.companies) || !Array.isArray(data.cities) || !Number.isInteger(data.total))
        throw new Error("公司目录数据格式有误")
      return data
    }, staleTime: 60_000, placeholderData: keepPreviousData, retry: false,
  })
  const data = result.isPlaceholderData || searching ? undefined : result.data
  const cities = ["全部", ...new Set([...(result.data?.cities ?? []), ...(city === "全部" ? [] : [city])])]
  const restrictions = [
    ...(city !== "全部" ? [{ key: "city", label: city, remove: "取消地区筛选" }] : []),
    ...(ratedOnly ? [{ key: "rated", label: "有评价或评分", remove: "取消评价和评分限制" }] : []),
  ]
  const filtered = Boolean(query.trim() || restrictions.length || sort !== "reviews")

  const addUrl = "/submit/review?mode=add-company&name=" + encodeURIComponent(query.trim())
  const leaders = useQuery<CompanyLeaderboardData>({
    queryKey: ["company-leaderboard"], initialData: leaderboard, enabled: !filtered && page === 1,
    queryFn: async ({signal}) => {
      const response = await fetch("/api/companies/leaderboard", {signal, cache: "no-store"})
      if (!response.ok) throw new Error("榜单暂不可用")
      return response.json()
    }, staleTime: 30_000,
  })
  const control = "h-11 w-full min-w-0 cursor-pointer appearance-none truncate rounded-lg bg-transparent pl-1 pr-5 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-ring max-[365px]:text-xs"
  const chevron = "pointer-events-none absolute right-1 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
  return (
    <div data-testid="company-directory">
      <div className="grid items-center gap-x-6 gap-y-1 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="flex min-h-12 min-w-0 items-center gap-2 rounded-2xl border border-border bg-card pl-3 pr-1 focus-within:border-[var(--orbit)] focus-within:ring-1 focus-within:ring-[var(--orbit)]">
          <Search className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
          <input
            ref={searchBox} value={query} aria-label="搜索公司" enterKeyHint="search" maxLength={160}
            placeholder="公司、品牌或股票代码"
            className="h-11 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-sm placeholder:text-muted-foreground"
            onCompositionStart={event => setComposition(event.currentTarget.value)}
            onCompositionEnd={event => {
              setComposition(null)
              update("q", event.currentTarget.value)
            }}
            onChange={event => {
              setCategoriesOpen(false)
              if (composition !== null) setComposition(event.currentTarget.value)
              else update("q", event.currentTarget.value)
            }}
            onKeyDown={event => {
              if (composition !== null || event.nativeEvent.isComposing || event.keyCode === 229) return
              if (event.key === "Escape") { setCategoriesOpen(false); clearSearch() }
              if (event.key === "Enter") { setTerm(query.trim()); event.currentTarget.blur() }
            }} />
          {query ? (
            <button type="button" aria-label="清空搜索" className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:text-foreground" onClick={clearSearch}>
              <X className="size-[18px]" aria-hidden />
            </button>
          ) : (
            <button type="button" aria-expanded={categoriesOpen} aria-controls="company-categories"
              className="inline-flex min-h-11 shrink-0 items-center gap-1 px-2 text-sm font-medium text-muted-foreground hover:text-foreground aria-expanded:text-foreground"
              onClick={() => setCategoriesOpen(!categoriesOpen)}>
              分类<ChevronDown className={`size-3.5 ${categoriesOpen ? "rotate-180" : ""}`} aria-hidden />
            </button>
          )}
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(5.5rem,1.1fr)_auto] items-center gap-2 sm:gap-5">
          <div className="relative">
            <select aria-label="城市" value={city} onChange={e => update("city", e.target.value === "全部" ? "" : e.target.value)} className={control}>
              {cities.map(item => <option key={item} value={item}>{item === "全部" ? "全部地区" : item}</option>)}
            </select>
            <ChevronDown className={chevron} aria-hidden />
          </div>
          <div className="relative">
            <select aria-label="排序" value={sort} onChange={e => update("sort", e.target.value === "reviews" ? "" : e.target.value)} className={control}>
              <option value="reviews">评价最多</option>
              <option value="score">评分最高</option>
              <option value="recommendation">推荐率最高</option>
              <option value="recent">最近收录</option>
            </select>
            <ChevronDown className={chevron} aria-hidden />
          </div>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm max-[365px]:text-xs">
            <input type="checkbox" aria-label="只看有评价或评分" className="size-4 accent-primary" checked={ratedOnly} onChange={e => update("rated", e.target.checked ? "1" : "")} />
            <span><span className="max-[400px]:hidden">只看</span>有评价或评分</span>
          </label>
        </div>
      </div>
      <div id="company-categories" hidden={!categoriesOpen || Boolean(query)} className="mb-2">
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1 text-sm sm:grid-cols-6">
          {["大型国企", "央企", "上市公司", "在华外企", "独角兽", "国际学校"].map(example =>
            <button key={example} type="button" className="min-h-11 rounded-lg hover:bg-card" onClick={() => {
              setCategoriesOpen(false)
              update("q", example)
            }}>{example}</button>)}
        </div>
      </div>
      {leaders.data && <div hidden={filtered || page > 1}><CompanyLeaderboard {...leaders.data} /></div>}
      <div id="company-results" className={`flex scroll-mt-20 flex-wrap items-center justify-between gap-x-2 pb-2 ${filtered ? "mt-1 border-t border-border pt-2 lg:mt-5" : "pt-4"}`}>
        <div aria-live="polite" className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-lg font-bold">{filtered ? "搜索结果" : "全部公司"} {data && <span className="text-base font-medium tabular-nums text-muted-foreground">{data.total.toLocaleString("zh-CN")}</span>}</h2>
          {data && <span className="hidden text-xs text-muted-foreground sm:inline">{filtered ? data.ratedCount + " 家有评价或评分" : "覆盖 " + data.cities.length + " 个城市及地区"}</span>}
        </div>
        {filtered
          ? <button type="button" className="min-h-11 text-sm font-medium text-muted-foreground hover:underline" onClick={resetFilters}>清除筛选</button>
          : <Link href={addUrl} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted-foreground hover:underline"><Plus className="size-4" aria-hidden />添加公司</Link>}
      </div>
      {!!restrictions.length && <div role="group" aria-label="已选筛选条件" className="mb-2 flex flex-wrap gap-x-2">
        {restrictions.map(item => <button key={item.key} type="button" aria-label={item.remove + " " + item.label}
          className="group flex min-h-11 min-w-0 items-center rounded-full" onClick={() => update(item.key, "")}>
          <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-sm font-medium group-hover:bg-foreground group-hover:text-background">
            <span className="truncate">{item.label}</span><X className="size-3.5 shrink-0" aria-hidden />
          </span>
        </button>)}
      </div>}
      {result.isError && !searching ? <div role="status" className="rounded-xl bg-muted px-4 py-6 text-center text-sm">公司数据暂时不可用，请稍后再试。<button className="min-h-11 px-3 font-semibold underline" onClick={() => void result.refetch()}>重试</button></div>
      : !data ? <CompanyListSkeleton variant="directory" resultsOnly /> : data.companies.length ? (
        <div data-testid="company-directory-grid" className="grid gap-3 sm:gap-4 lg:grid-cols-2">
          {data.companies.map(company => <DirectoryCard key={company.id} company={company} query={term} showRecommendation={sort === "recommendation"} />)}
        </div>
      ) : (
        <div role="status" className="rounded-xl border border-border bg-card px-4 py-9 text-center">
          <Building2 className="mx-auto size-8 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-semibold text-foreground">{page > 1 ? "本页没有公司" : filtered ? "没有匹配的公司" : "还没有收录的公司"}</p>
          {page > 1
            ? <button className="mt-2 min-h-11 px-3 text-sm font-medium underline" onClick={() => update("page", "")}>返回第一页</button>
            : filtered && <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">{restrictions.length
              ? "点上方已选条件旁的 × 取消限制，保留搜索词。"
              : "试试公司简称或股票代码，也可以清除筛选。"}</p>}
        </div>
      )}
      {filtered && data && page === 1 && <div className="mt-4 flex flex-wrap items-center justify-center gap-x-2 text-sm text-muted-foreground">
        找不到自己的公司？
        <Link className="inline-flex min-h-11 items-center font-semibold text-primary-deep hover:underline" href={addUrl}>添加我的公司</Link>
      </div>}
      {(page > 1 || data?.nextPage) ? <nav aria-label="公司目录分页" className="mt-4 flex items-center justify-between gap-2 text-sm">
        <button type="button" className="min-h-11 shrink-0 rounded-lg border px-3 disabled:opacity-50" disabled={page <= 1} onClick={() => update("page", page === 2 ? "" : String(page - 1))}>上一页</button>
        <span aria-live="polite">第 {page} 页</span>
        <button type="button" className="min-h-11 shrink-0 rounded-lg border px-3 disabled:opacity-50" disabled={!data?.nextPage} onClick={() => data?.nextPage && update("page", String(data.nextPage))}>下一页</button>
      </nav> : null}
    </div>
  )
}
