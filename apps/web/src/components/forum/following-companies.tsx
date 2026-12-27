"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useQueryClient, type UseQueryResult } from "@tanstack/react-query"
import type { ForumFollows } from "@sinan/shared"
import { ChevronDown, ChevronRight, X } from "lucide-react"
import { CompanyLogo } from "@/components/company/company-logo"
import { historyEntry, useRestorePosition, type ReadingPosition } from "@/components/common/reading-position"

const positionKey = ["following-company-position"]
type Position = ReadingPosition & { expanded: boolean }
const normalize = (text: string) => text.trim().normalize("NFKC").toLowerCase()

export function FollowingCompanies({ owner, query }: { owner: string; query: UseQueryResult<ForumFollows> }) {
  const client = useQueryClient()
  const toggle = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  // Keep only a link anchor, never the search text or the membership list.
  // Account changes clear this tab's QueryClient before the next viewer loads.
  const [saved] = useState(() => {
    const record = client.getQueryData<Position>(positionKey)
    return record?.owner === owner && record.entry === historyEntry() ? record : undefined
  })
  const [expanded, setExpanded] = useState(Boolean(saved?.expanded))
  const [search, setSearch] = useState("")
  useRestorePosition(positionKey, saved, query)

  if (query.isPending) return <p role="status" className="px-4 py-3 text-sm text-muted-foreground">正在加载关注列表…</p>
  const count = query.data?.companyIds.length
  const companies = query.data?.companies
  if (query.isError || (count && !companies)) return <div role="alert" className="flex flex-wrap items-center justify-between gap-x-2 border-b border-border px-4 py-1 text-sm">
    <span>{query.isError ? "关注列表暂不可用。" : `已关注 ${count} 家，暂时无法显示公司名称。`}</span>
    <button type="button" className="min-h-11 font-medium underline" disabled={query.isFetching}
      onClick={() => void query.refetch()}>{query.isFetching ? "正在重试…" : "重试关注列表"}</button>
  </div>
  if (!companies?.length) return null

  const many = companies.length > 3
  const labels = companies.map(c => c.shortName?.trim() || c.name)
  const showAll = many || companies.some((company, i) => company.name !== labels[i] || labels[i].length > 4)
  const open = expanded && showAll
  const term = many ? normalize(search) : ""
  const matches = !open ? companies.slice(0, 3) : term
    ? companies.filter(c => normalize(c.name).includes(term) || normalize(c.shortName ?? "").includes(term))
    : companies

  function remember(id: string) {
    const link = document.getElementById(id)
    if (!link) return
    client.setQueryData<Position>(positionKey, {
      owner, targetId: id, entry: historyEntry(), top: link.getBoundingClientRect().top,
      depth: 1, expanded: open, returning: true,
    })
  }
  function collapse() {
    setExpanded(false)
    setSearch("")
    toggle.current?.focus({ preventScroll: true })
    toggle.current?.scrollIntoView({ block: "nearest", behavior: "instant" })
  }
  return <section aria-label="已关注公司" className="border-b border-border px-4 pb-3 sm:px-5"
    onKeyDown={event => {
      if (!open || event.key !== "Escape" || event.nativeEvent.isComposing) return
      event.preventDefault()
      collapse()
    }}>
    <div className="flex min-h-11 items-center justify-between gap-2 text-sm">
      <h2 className="font-semibold">已关注 {companies.length} 家</h2>
      {showAll && <button type="button" className="inline-flex min-h-11 min-w-11 scroll-my-20 items-center justify-center gap-1 rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        ref={toggle} aria-expanded={open} aria-controls="followed-companies"
        onClick={() => open ? collapse() : setExpanded(true)}>
        {open ? "收起" : many ? "查看全部" : "查看全名"}<ChevronDown className={open ? "size-4 rotate-180" : "size-4"} aria-hidden />
      </button>}
    </div>
    <div id="followed-companies">
      {open && many && <div className="relative mb-2">
        <input ref={input} type="search" autoComplete="off" spellCheck={false} maxLength={80} aria-label="查找已关注公司"
          placeholder="搜索公司全名或简称" value={search} onChange={event => setSearch(event.currentTarget.value)}
          className="min-h-11 w-full rounded-lg border border-input bg-background pr-12 pl-3 text-base focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-search-cancel-button]:hidden" />
        {search && <button type="button" aria-label="清除公司搜索" className="absolute top-0 right-0 grid size-11 place-items-center rounded-lg"
          onClick={() => { setSearch(""); input.current?.focus() }}><X className="size-4" aria-hidden /></button>}
      </div>}
      {!matches.length ? <p role="status" className="py-2 text-sm text-muted-foreground">没有匹配的已关注公司</p> :
        <ul className={open ? "divide-y divide-border" : "grid grid-flow-col auto-cols-fr gap-1.5"}>
          {matches.map(company => {
            const short = company.shortName?.trim() || company.name
            const full = open || labels.indexOf(short) !== labels.lastIndexOf(short)
            const id = "followed-company-" + company.id
            return <li key={company.id} className="min-w-0">
              <Link id={id} prefetch={false} href={`/company/${company.id}/community`} aria-label={`进入${company.name}公司社区`}
                onNavigate={() => remember(id)}
                className={`flex min-h-11 scroll-my-20 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring ${open ? "gap-2.5 px-1 py-2 text-sm hover:bg-muted" : "justify-center gap-1 border border-border px-1 text-xs hover:bg-muted sm:gap-2 sm:text-sm"}`}>
                <CompanyLogo decorative company={company} className={open ? "size-8 p-1 text-sm sm:size-8" : "size-6 p-1 text-xs sm:size-7"} />
                <span className={`min-w-0 [overflow-wrap:anywhere] ${open ? "flex-1" : "line-clamp-2"}`}>
                  {full ? company.name : short}
                </span>
                {open && <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
              </Link>
            </li>
          })}
        </ul>}
    </div>
  </section>
}
