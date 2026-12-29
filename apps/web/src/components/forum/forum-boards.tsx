"use client"

import Link from "next/link"
import { useRef, useState, type ReactNode } from "react"
import { ArrowUpRight, ChevronRight, LayoutGrid, Search, X } from "lucide-react"
import { CompanyLogo } from "@/components/company/company-logo"
import { forumCategories, type ForumPost } from "@/lib/forum"
import { replaceUrlSearchParams } from "@/lib/use-url-search-params"
import { useForumCompanies, type ForumCompany } from "./use-forum-companies"

type Room = Pick<ForumCompany, "id" | "name" | "shortName">
type Props = {
  posts: ForumPost[]
  companies: Room[]
  selected?: Room
  companyId: string
  feed: string
  category: string
  embedded: boolean
  stream: ReactNode
  companyHref: (id?: string) => string
}

export function ForumBoards({ posts, companies, selected, companyId, feed, category, embedded, stream, companyHref }: Props) {
  const [expanded, setExpanded] = useState(false)
  const [search, setSearch] = useState("")
  const toggle = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const picker = useForumCompanies(search, !!search.trim())
  // Reuse only public rows for the initial shortcuts. No additional company
  // request on home, and no private or pending post titles in the directory.
  const rooms = new Map<string, Room>()
  const recent = new Map<string, string>()
  if (selected) rooms.set(selected.id, selected)
  for (const post of posts) {
    if (post.status !== "visible" || recent.has(post.companyId)) continue
    recent.set(post.companyId, post.title)
    if (!rooms.has(post.companyId)) rooms.set(post.companyId, { id: post.companyId, name: post.companyName, shortName: null })
  }
  for (const company of companies) rooms.set(company.id, company)
  const suggestions = Array.from(rooms.values()).slice(0, 8)
  const matches = search.trim() ? picker.data ?? [] : suggestions

  function collapse() {
    setExpanded(false)
    setSearch("")
    if (expanded) toggle.current?.focus({ preventScroll: true })
  }
  function visit(event: { preventDefault(): void }, query: string) {
    // In-place changes keep the shared editor's per-company draft buffer.
    // An ordinary href still works in a new tab and from an embedded forum.
    if (embedded) return
    event.preventDefault()
    collapse()
    if (window.location.search !== query) replaceUrlSearchParams(new URLSearchParams(query), "push")
  }
  function shortcut(c: Room) {
    const query = "?companyId=" + encodeURIComponent(c.id)
    return <Link key={c.id} href={"/community" + query} prefetch={false}
      aria-current={companyId === c.id ? "page" : undefined} aria-label={"进入" + (c.shortName || c.name) + "公司论坛"}
      onNavigate={event => visit(event, query)}>
      <CompanyLogo decorative company={c} className="board-mark" /><span>{c.shortName || c.name}</span>
    </Link>
  }
  return <>
    {!embedded && <section className="board-switch" aria-label="社区星球">
      <div className="board-strip" key={companyId + feed + category}>
        {(companyId || category || feed === "mine") && <Link href="/community" prefetch={false}
          onNavigate={event => visit(event, "")}>全部</Link>}
        {selected && shortcut(selected)}
        {stream}
        {suggestions.filter(c => c.id !== selected?.id).map(shortcut)}
      </div>
      <button ref={toggle} type="button" aria-label={expanded ? "收起星球目录" : "展开星球目录"} aria-expanded={expanded}
        aria-controls="board-directory" onClick={() => {
          if (expanded) collapse()
          else {
            setExpanded(true)
            requestAnimationFrame(() => field.current?.focus())
          }
        }} className="board-more lg:hidden">
        {expanded ? <X size={19} aria-hidden /> : <LayoutGrid size={18} aria-hidden />}
      </button>
    </section>}
    <aside id="board-directory" className={"water-directory board-directory " + (expanded ? "block" : "hidden lg:block")}
      aria-label="公司论坛目录" onKeyDown={event => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing && expanded) {
          event.preventDefault()
          collapse()
        }
      }}>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">公司星球</h2>
        <Link prefetch={false} href={"/companies?q=" + encodeURIComponent(search.trim())} className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground">公司目录<ArrowUpRight size={14} aria-hidden /></Link>
      </div>
      <label className="flex items-center gap-2 rounded-xl bg-muted px-3">
        <Search size={16} className="shrink-0 text-muted-foreground" aria-hidden />
        <input ref={field} aria-label="查找公司论坛" type="search" maxLength={80} value={search} onChange={event => setSearch(event.target.value)}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-base lg:text-sm" placeholder="公司、品牌或证券代码" />
      </label>
      <div className="board-index">
        {search.trim() && (picker.waiting ? <p role="status">查找中…</p> : picker.isError ?
          <button type="button" onClick={() => void picker.refetch()}>重试查找</button> : !matches.length && <p role="status">没有匹配的公司</p>)}
        {matches.map(c => {
          const title = recent.get(c.id)
          return <Link key={c.id} prefetch={false} href={companyHref(c.id)} aria-label={c.name}
            onNavigate={event => {
              const params = new URL(companyHref(c.id), window.location.origin).searchParams
              params.set("companyId", c.id)
              visit(event, "?" + params.toString())
            }} aria-current={companyId === c.id ? "page" : undefined}>
            <CompanyLogo decorative company={c} className="board-mark" />
            <span className="min-w-0 flex-1"><strong className="block truncate font-medium">{c.shortName || c.name}</strong>
              {title && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{title}</span>}
            </span>
            <ChevronRight size={15} className="shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        })}
      </div>
      {(companyId || category || feed !== "all") && <Link prefetch={false} href={companyHref()}
        onNavigate={event => visit(event, new URL(companyHref(), window.location.origin).search)}
        className="inline-flex min-h-11 items-center text-sm">全部公司</Link>}
      <div className="flex flex-wrap gap-x-4 border-t border-border text-sm">
        {Object.entries(forumCategories).map(([key, title]) =>
          <Link key={key} prefetch={false} href={"/community?category=" + key} onNavigate={event => visit(event, "?category=" + key)}
            aria-current={!companyId && category === key ? "page" : undefined}
            className="inline-flex min-h-11 items-center text-muted-foreground hover:text-foreground aria-[current=page]:text-[var(--orbit)]"># {title}</Link>)}
      </div>
    </aside>
  </>
}
