"use client"

import { useEffect, useRef, useState } from "react"
import { ChevronRight, Search, X } from "lucide-react"
import Link from "next/link"
import { useCompanySearch } from "@/lib/queries/company-search"
import { CompanyLogo } from "./company-logo"

export type CompanyChoice = { id: string; name: string; industry?: string; city?: string; website?: string | null; logoUrl?: string | null }
const batchSize = 10

export function CompanyPicker({ onPick }: { onPick: (item: CompanyChoice) => void }) {
  const [query, setQuery] = useState("")
  const [term, setTerm] = useState("")
  const [composing, setComposing] = useState(false)
  const [limit, setLimit] = useState(batchSize)
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const keyword = query.trim()
  useEffect(() => {
    if (composing || keyword === term) return
    const timer = setTimeout(() => setTerm(keyword), 240)
    return () => clearTimeout(timer)
  }, [keyword, term, composing])

  const waiting = composing || keyword !== term
  const search = useCompanySearch({ q: term }, !!term && !waiting)
  const loading = waiting || search.isFetching || search.isPlaceholderData
  const matches = loading || search.isError ? [] : search.data ?? []
  const items = matches.slice(0, limit)

  function clear() {
    setQuery("")
    setTerm("")
    setLimit(batchSize)
    field.current?.focus()
  }

  function focusItem(index: number) {
    if (index < 0) field.current?.focus()
    else list.current?.querySelectorAll<HTMLButtonElement>("[data-company-choice]")[index]?.focus()
  }

  return <div className="space-y-2">
    <div className="flex items-center gap-2 rounded-xl border border-input bg-card pr-1 pl-3 focus-within:ring-2 focus-within:ring-primary">
      <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <input id="rate-company-search" ref={field} aria-label="搜索我的公司" aria-describedby="rate-search-help"
        placeholder="输入公司名、品牌或股票代码" type="search" maxLength={160} enterKeyHint="search"
        className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-sm [&::-webkit-search-cancel-button]:hidden"
        value={query} onChange={event => { setQuery(event.currentTarget.value); setLimit(batchSize) }}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={event => { setComposing(false); setQuery(event.currentTarget.value) }}
        onKeyDown={event => {
          if (composing || event.nativeEvent.isComposing || event.keyCode === 229) return
          if (event.key === "Escape") { event.preventDefault(); clear() }
          if (event.key === "Enter") {
            event.preventDefault()
            setTerm(keyword)
            if (items.length) focusItem(0)
            else event.currentTarget.blur()
          }
          if (items.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault()
            focusItem(event.key === "ArrowDown" ? 0 : items.length - 1)
          }
        }} />
      {query && <button type="button" aria-label="清空搜索" onClick={clear}
        className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:text-foreground">
        <X className="size-[18px]" aria-hidden />
      </button>}
    </div>
    <span id="rate-search-help" className="sr-only">按上下方向键浏览公司，回车选择，Esc 返回搜索框。</span>
    {keyword && !composing && <div key={term} ref={list} aria-label="匹配的公司" role="group"
      className="max-h-80 overflow-y-auto overscroll-contain rounded-xl border border-border bg-card p-1 text-sm sm:p-2">
      {loading ? <p role="status" className="p-3">正在查找…</p> : search.isError ?
        <button type="button" className="min-h-11 px-3" onClick={() => void search.refetch()}>加载失败，点击重试</button> :
        items.length ? <>
          <p role="status" className="sr-only">已显示 {items.length} 家公司</p>
          {items.map((item, index) => {
            const name = item.shortName || item.name
            const fullName = item.registeredName || item.name
            return <button key={item.id} data-company-choice type="button"
              onClick={() => onPick({ id: item.id, name, industry: item.industry, city: item.city, website: item.website, logoUrl: item.logoUrl })}
              onKeyDown={event => {
                if (event.key === "Escape") { field.current?.focus(); return }
                if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
                event.preventDefault()
                focusItem(event.key === "ArrowUp" ? index - 1 : Math.min(index + 1, items.length - 1))
              }}
              className="flex min-h-14 w-full scroll-my-2 items-center gap-3 rounded-lg p-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
              <CompanyLogo company={item} className="size-10 sm:size-11" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere] [word-break:normal]">
                <strong className="block">{name}</strong>
                {fullName !== name && <span className="mt-0.5 block text-sm text-balance">{fullName}</span>}
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{[item.city, item.industry].filter(Boolean).join(" · ")}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          })}
          {items.length < matches.length
            ? <button type="button" className="min-h-11 w-full font-medium hover:underline" onClick={() => {
              setLimit(limit + batchSize)
              requestAnimationFrame(() => focusItem(limit))
            }}>显示更多公司</button>
            : matches.length >= batchSize && <Link className="flex min-h-11 items-center justify-center font-semibold hover:underline"
                href={"/companies?q=" + encodeURIComponent(keyword)} prefetch={false}>在公司库查看全部结果</Link>}
        </> : <div className="px-3 pt-3">
          <p role="status">试试公司简称、品牌或股票代码。</p>
          <Link className="inline-flex min-h-11 items-center font-semibold text-primary-deep hover:underline"
            href={"/submit/review?mode=add-company&name=" + encodeURIComponent(term)}>未找到匹配公司，申请收录</Link>
        </div>}
    </div>}
  </div>
}
