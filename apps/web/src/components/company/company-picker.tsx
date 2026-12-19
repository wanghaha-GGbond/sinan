"use client"

import { useEffect, useState } from "react"
import { Search } from "lucide-react"
import Link from "next/link"
import { useCompanySearch } from "@/lib/queries/company-search"
import { CompanyLogo } from "./company-logo"

export type CompanyChoice = { id: string; name: string; industry?: string; city?: string; website?: string | null; logoUrl?: string | null }

export function CompanyPicker({ onPick }: { onPick: (item: CompanyChoice) => void }) {
  const [query, setQuery] = useState("")
  const [term, setTerm] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 240)
    return () => clearTimeout(timer)
  }, [query])
  const search = useCompanySearch({ q: term }, !!term)
  return <div className="space-y-2">
    <label className="flex items-center gap-2 rounded-xl border border-input bg-card px-4 focus-within:ring-2 focus-within:ring-primary">
      <Search className="size-5 shrink-0 text-muted-foreground" />
      <input aria-label="搜索我的公司" placeholder="输入公司名、品牌或股票代码" type="search" maxLength={160}
        className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none" value={query} onChange={e => setQuery(e.target.value)} />
    </label>
    {query.trim() && <div className="max-h-80 overflow-y-auto rounded-xl border border-border bg-card p-2 text-sm">
      {search.isFetching || query.trim() !== term ? <p className="p-3">正在查找…</p> : search.isError ?
        <button type="button" className="min-h-11 px-3" onClick={() => void search.refetch()}>加载失败，点击重试</button> :
        search.data?.length ? search.data.slice(0, 10).map(item =>
          <button key={item.id} type="button" onClick={() => onPick({ id: item.id, name: item.shortName || item.name,
            industry: item.industry, city: item.city, website: item.website, logoUrl: item.logoUrl })}
            className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-muted">
            <CompanyLogo company={item} className="size-10" />
            <span className="min-w-0"><strong className="block truncate">{item.shortName || item.name}</strong>
              <span className="block truncate text-xs text-muted-foreground">{item.city} · {item.registeredName || item.industry}</span></span>
          </button>) : <Link className="block p-3 font-semibold text-primary" href={"/submit/review?mode=add-company&name=" + encodeURIComponent(term)}>未找到匹配公司，申请收录</Link>}
    </div>}
  </div>
}
