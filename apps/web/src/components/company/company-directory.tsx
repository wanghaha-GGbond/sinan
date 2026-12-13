"use client"

import { Suspense } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Building2 } from "lucide-react"

import { CompanyCard } from "@/components/company/company-card"
import { CompanyListSkeleton } from "@/components/company/company-list-skeleton"
import { SolidSearchInput } from "@/components/ui/solid-search-input"
import { directorySort, type DirectoryPage } from "@/lib/company-directory"
import { replaceUrlSearchParams, useUrlSearchParams } from "@/lib/use-url-search-params"

export function CompanyDirectory() {
  return <Suspense fallback={<CompanyListSkeleton variant="directory" />}><DirectoryResults /></Suspense>
}

function DirectoryResults() {
  const params = useUrlSearchParams()
  const query = params.get("q") ?? ""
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
  }
  function resetFilters() { replaceUrlSearchParams(new URLSearchParams()) }
  const result = useQuery({
    queryKey: ["companies", "directory-page", query.trim(), city, sort, ratedOnly, page],
    queryFn: async ({ signal }): Promise<DirectoryPage> => {
      const search = new URLSearchParams({ page: String(page), sort })
      if (city !== "全部") search.set("city", city)
      if (query.trim()) search.set("q", query.trim())
      if (ratedOnly) search.set("rated", "1")
      const response = await fetch(`/api/companies/search?${search}`, { signal })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = await response.json() as DirectoryPage
      if (!Array.isArray(data.companies) || !Array.isArray(data.cities) || !Number.isInteger(data.total))
        throw new Error("公司目录数据格式有误")
      return data
    }, staleTime: 60_000, placeholderData: keepPreviousData, retry: false,
  })
  const data = result.isPlaceholderData ? undefined : result.data
  const cities = ["全部", ...new Set([...(result.data?.cities ?? []), ...(city === "全部" ? [] : [city])])]
  const filtered = Boolean(query || city !== "全部" || ratedOnly || sort !== "reviews")

  return (
    <div data-testid="company-directory">
      <div className="grid gap-3 rounded-lg border border-border bg-card p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto]">
        <SolidSearchInput value={query} onChange={value => update("q", value)} />
        <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2 text-muted-foreground">
          城市
          <select
            value={city}
            onChange={(event) => update("city", event.target.value === "全部" ? "" : event.target.value)}
            className="h-12 max-w-36 rounded-lg border border-input bg-card px-3 font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            {cities.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-muted-foreground">
          排序
          <select
            value={sort}
            onChange={(event) => update("sort", event.target.value === "reviews" ? "" : event.target.value)}
            className="h-12 rounded-lg border border-input bg-card px-3 font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="reviews">评价最多</option>
            <option value="score">评分最高</option>
            <option value="recommendation">推荐率最高</option>
            <option value="recent">最近收录</option>
          </select>
        </label>
        <label className="inline-flex min-h-11 items-center gap-2 text-foreground">
          <input type="checkbox" className="size-4 accent-primary" checked={ratedOnly} onChange={(event) => update("rated", event.target.checked ? "1" : "")} />
          只看有评价
        </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 py-3"><p className="text-sm text-muted-foreground" aria-live="polite">{data && `找到 ${data.total} 家公司 · ${data.ratedCount} 家有评价`}</p>{filtered && <button type="button" className="min-h-11 text-sm font-medium text-primary-deep underline" onClick={resetFilters}>清除筛选</button>}</div>
      {result.isError ? <div role="status">公司数据暂时不可用，请稍后再试。<button className="min-h-11 px-3 underline" onClick={() => void result.refetch()}>重试</button></div>
      : !data ? <CompanyListSkeleton variant="directory" /> : data.companies.length ? (
        <div data-testid="company-directory-grid" className="grid gap-3 sm:gap-4 lg:grid-cols-2">
          {data.companies.map(company => <CompanyCard key={company.id} company={company} />)}
        </div>
      ) : (
        <div className="border-y border-border py-12 text-center">
          <Building2 className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 font-semibold text-foreground">{page > 1 ? "本页没有公司" : filtered ? "没有匹配的公司" : "还没有收录的公司"}</p>
          {filtered && <p className="mt-2 text-sm text-muted-foreground">试试其他关键词，或清除上方筛选。</p>}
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
