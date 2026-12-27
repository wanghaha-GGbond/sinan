"use client"

import Link from "next/link"
import { Suspense, useEffect, useState, useSyncExternalStore } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ArrowRight } from "lucide-react"

import { DirectoryCard } from "@/components/company/directory-card"
import { WebButton } from "@/components/ui/web-button"
import { WebEmptyState } from "@/components/ui/web-empty-state"
import { WebSearchField } from "@/components/ui/web-search-field"
import type { DirectoryPage } from "@/lib/company-directory"
import { useCompanySuggestions } from "@/lib/queries/company-search"
import { replaceUrlSearchParams, useUrlSearchParams } from "@/lib/use-url-search-params"

export default function SearchPage() {
  return <Suspense fallback={<p role="status" className="p-6 text-sm text-muted-foreground">加载中…</p>}><SearchContent /></Suspense>
}

const subscribeToHydration = () => () => {}

function SearchContent() {
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false)
  const searchParams = useUrlSearchParams()
  const query = searchParams.get("q") ?? ""
  const [term, setTerm] = useState(query.trim())

  function setQuery(value: string) {
    const next = new URLSearchParams(window.location.search)
    if (value) next.set("q", value)
    else next.delete("q")
    replaceUrlSearchParams(next)
  }

  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])

  // The paged directory includes independent employee ratings. The legacy
  // autocomplete endpoint only returns scores from written reviews.
  const search = useQuery<DirectoryPage>({
    queryKey: ["companies", "directory-search", term],
    enabled: Boolean(term),
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ q: term, page: "1", sort: "reviews" })
      const response = await fetch(`/api/companies/search?${params}`, { signal })
      if (!response.ok) throw new Error("搜索暂时不可用")
      const data = await response.json()
      if (!Array.isArray(data.companies)) throw new Error("搜索结果格式有误")
      return data
    },
  })
  const hasQuery = Boolean(query.trim())
  const results = hasQuery ? search.data?.companies ?? [] : []
  const loading = hasQuery && (query.trim() !== term || search.isFetching)
  const error = hasQuery && !loading && search.isError
  const empty = hasQuery && !loading && !error && !results.length

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-5 sm:px-6 sm:py-9">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[26px] font-bold tracking-tight sm:text-3xl">搜索公司</h1>
        <Link href="/companies" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium hover:underline">
          公司评分榜<ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
      <fieldset disabled={!hydrated} aria-busy={!hydrated} className="min-w-0">
        <WebSearchField value={query} onChange={setQuery} onSubmit={() => setTerm(query.trim())} />
      </fieldset>
      {loading && <p role="status" className="text-sm text-muted-foreground">{results.length ? "正在更新搜索结果…" : "搜索中…"}</p>}
      {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
        搜索暂时不可用
        <WebButton variant="secondary" onClick={() => void search.refetch()}>重试</WebButton>
      </div>}
      {empty && <WebEmptyState
        framed
        title="没有找到这家公司"
        description="试试公司简称、品牌名或股票代码。"
        action={
          <WebButton asChild variant="primary" className="mt-3">
            <Link href={`/submit/review?mode=add-company&name=${encodeURIComponent(term)}`}>添加公司</Link>
          </WebButton>
        }
      />}
      {(!hasQuery || empty) && <Suggestions query={query.trim()} onPick={item => { setQuery(item); setTerm(item) }} />}
      {results.length > 0 && <>
        <div aria-busy={loading} className="grid gap-4 md:grid-cols-2">
          {results.map(company => <DirectoryCard key={company.id} company={company} query={loading ? "" : term} />)}
        </div>
        {!loading && <WebButton asChild variant="secondary" className="self-center">
          <Link href={`/companies?q=${encodeURIComponent(term)}`}>在公司库中{search.data?.nextPage ? "查看全部结果" : "筛选"}<ArrowRight className="size-4" aria-hidden /></Link>
        </WebButton>}
      </>}
    </section>
  )
}

function Suggestions({ query, onPick }: { query: string; onPick: (item: string) => void }) {
  const { data = [] } = useCompanySuggestions()
  const suggestions = data.filter(item => item !== query)
  if (!suggestions.length) return null
  return <div>
    <h2 className="mb-2 text-sm font-medium text-muted-foreground">{query ? "换个关键词试试" : "试试这些公司"}</h2>
    <div className="flex flex-wrap gap-2">
      {suggestions.map(item => (
        <button key={item} type="button" onClick={() => onPick(item)}
          className="min-h-11 max-w-full rounded-xl bg-muted px-3 py-2 text-sm leading-5 [overflow-wrap:anywhere] [word-break:normal] hover:bg-muted-hover">
          {item}
        </button>
      ))}
    </div>
  </div>
}
