"use client"

import { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { CompanyLeaderboard } from "./company-leaderboard"
import type { CompanyLeaderboardData } from "@/lib/server/company-leaders"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Building2, Plus, X } from "lucide-react"

import { DirectoryCard } from "./directory-card"
import { CompanyListSkeleton } from "@/components/company/company-list-skeleton"
import { SolidSearchInput } from "@/components/ui/solid-search-input"
import { directorySort, type DirectoryPage } from "@/lib/company-directory"
import { replaceUrlSearchParams, useUrlSearchParams } from "@/lib/use-url-search-params"

export function CompanyDirectory({ leaderboard }: { leaderboard?: CompanyLeaderboardData }) {
  return <Suspense fallback={<CompanyListSkeleton variant="directory" />}><DirectoryResults leaderboard={leaderboard} /></Suspense>
}

function DirectoryResults({ leaderboard }: { leaderboard?: CompanyLeaderboardData }) {
  const params = useUrlSearchParams()
  const query = params.get("q") ?? ""
  const [term, setTerm] = useState(query.trim())
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 220)
    return () => clearTimeout(timer)
  }, [query])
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
    if (key === "page") document.getElementById("company-results")?.scrollIntoView({block: "start"})
  }
  function resetFilters() { replaceUrlSearchParams(new URLSearchParams()) }
  const result = useQuery({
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
  const data = result.isPlaceholderData || term !== query.trim() ? undefined : result.data
  const cities = ["全部", ...new Set([...(result.data?.cities ?? []), ...(city === "全部" ? [] : [city])])]
  const filtered = Boolean(query || city !== "全部" || ratedOnly || sort !== "reviews")

  const addUrl = "/submit/review?mode=add-company&name=" + encodeURIComponent(query.trim())
  const leaders = useQuery<CompanyLeaderboardData>({
    queryKey: ["company-leaderboard"], initialData: leaderboard, enabled: !filtered,
    queryFn: async ({signal}) => {
      const response = await fetch("/api/companies/leaderboard", {signal, cache: "no-store"})
      if (!response.ok) throw new Error("榜单暂不可用")
      return response.json()
    }, staleTime: 30_000,
  })
  const control = "h-11 min-w-0 flex-1 truncate rounded-lg border border-input bg-card px-1.5 text-sm font-medium text-foreground max-[365px]:px-0.5 max-[365px]:text-xs focus-visible:outline-ring sm:max-w-40 sm:px-3"
  return (
    <div data-testid="company-directory">
      <div className="rounded-2xl bg-primary-tint p-3 sm:p-5">
        <div className="grid items-center gap-2.5 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="relative min-w-0">
            <SolidSearchInput value={query} onChange={value => update("q", value)} />
            {query && <button type="button" aria-label="清空搜索" className="absolute top-1 right-1 grid size-10 place-items-center rounded-lg bg-card text-muted-foreground" onClick={() => update("q","")}><X className="size-4" /></button>}
          </div>
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <select aria-label="城市" value={city} onChange={e => update("city", e.target.value === "全部" ? "" : e.target.value)} className={control}>
              {cities.map(item => <option key={item} value={item}>{item === "全部" ? "全部地区" : item}</option>)}
            </select>
            <select aria-label="排序" value={sort} onChange={e => update("sort", e.target.value === "reviews" ? "" : e.target.value)} className={control}>
              <option value="reviews">评价最多</option>
              <option value="score">评分最高</option>
              <option value="recommendation">推荐率最高</option>
              <option value="recent">最近收录</option>
            </select>
            <label className="inline-flex min-h-11 shrink-0 items-center gap-1 text-xs sm:text-sm">
              <input type="checkbox" className="size-4 accent-primary" checked={ratedOnly} onChange={e => update("rated", e.target.checked ? "1" : "")} />
              只看有评价
            </label>
          </div>
        </div>
        <div className="mt-1 flex min-w-0 items-center justify-between gap-2 text-xs">
          {!filtered ? <div className="flex min-w-0 gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none]">
            {["大型国企", "央企", "上市公司", "在华外企", "独角兽", "国际学校"].map(example =>
              <button key={example} type="button" className="min-h-9 rounded-md px-1.5 hover:underline" onClick={() => update("q", example)}>{example}</button>)}
          </div> : <button type="button" className="min-h-9 px-2 text-primary-deep underline" onClick={resetFilters}>清除筛选</button>}
          <Link href={addUrl} className="inline-flex min-h-9 shrink-0 items-center gap-1 font-semibold text-primary-deep hover:underline"><Plus className="size-3.5" />添加公司</Link>
        </div>
      </div>
      {!filtered && leaders.data && <CompanyLeaderboard {...leaders.data} />}
      <div id="company-results" className="flex scroll-mt-20 flex-wrap items-center justify-between gap-2 pt-6 pb-3" aria-live="polite">
        <h2 className="text-lg font-semibold">{filtered ? "搜索结果" : "全部公司"} {data && <span className="text-base font-medium tabular-nums text-primary-deep">{data.total.toLocaleString("zh-CN")}</span>}</h2>
        <p className="text-xs text-muted-foreground">{data ? filtered ? data.ratedCount + " 家有评价" : "覆盖 " + data.cities.length + " 个城市及地区" : "正在查找…"}</p>
      </div>
      {result.isError ? <div role="status">公司数据暂时不可用，请稍后再试。<button className="min-h-11 px-3 underline" onClick={() => void result.refetch()}>重试</button></div>
      : !data ? <CompanyListSkeleton variant="directory" /> : data.companies.length ? (
        <div data-testid="company-directory-grid" className="grid gap-3 sm:gap-4 lg:grid-cols-2">
          {data.companies.map(company => <DirectoryCard key={company.id} company={company} query={term} />)}
        </div>
      ) : (
        <div className="border-y border-border py-12 text-center">
          <Building2 className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 font-semibold text-foreground">{page > 1 ? "本页没有公司" : filtered ? "没有匹配的公司" : "还没有收录的公司"}</p>
          {filtered && <p className="mt-2 text-sm text-muted-foreground">试试其他关键词，或清除上方筛选。<Link className="mt-2 block py-3 font-semibold text-primary-deep" href={addUrl}>添加我的公司</Link></p>}
        </div>
      )}
      {(page > 1 || data?.nextPage) ? <nav aria-label="公司目录分页" className="mt-4 flex items-center justify-between gap-3 text-sm">
        <button type="button" className="min-h-11 rounded-lg border px-4 disabled:opacity-50" disabled={page <= 1} onClick={() => update("page", page === 2 ? "" : String(page - 1))}>上一页</button>
        <span aria-live="polite">第 {page} 页</span>
        <button type="button" className="min-h-11 rounded-lg border px-4 disabled:opacity-50" disabled={!data?.nextPage} onClick={() => data?.nextPage && update("page", String(data.nextPage))}>下一页</button>
      </nav> : null}
    </div>
  )
}
