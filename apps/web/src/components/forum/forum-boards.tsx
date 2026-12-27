"use client"

import Link from "next/link"
import { useState } from "react"
import { ArrowUpRight, ChevronRight, Orbit, LayoutGrid, Search, X } from "lucide-react"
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
  explore: boolean
  toggle: () => void
  companyHref: (id?: string) => string
}

export function ForumBoards({ posts, companies, selected, companyId, feed, category, embedded, explore, toggle, companyHref }: Props) {
  const [expanded, setExpanded] = useState(false)
  const [search, setSearch] = useState("")
  const picker = useForumCompanies(search, !!search.trim())
  const visible = posts.filter(p => p.status === "visible")
  const rooms = new Map<string, Room>()
  if (selected) rooms.set(selected.id, selected)
  for (const p of visible) {
    if (!rooms.has(p.companyId)) rooms.set(p.companyId, { id: p.companyId, name: p.companyName, shortName: p.companyName })
  }
  for (const c of companies) rooms.set(c.id, c)
  const suggestions = Array.from(rooms.values()).slice(0, 8)
  const matches = search.trim() ? picker.data ?? [] : suggestions
  function visit(event: { preventDefault(): void }, query: string) {
    if (embedded) return
    event.preventDefault()
    setExpanded(false)
    setSearch("")
    if (window.location.search !== query) replaceUrlSearchParams(new URLSearchParams(query), "push")
  }
  const queryFor = (id: string) => "?companyId=" + encodeURIComponent(id)
  const tabs = [
    { text: "全部", query: "", current: !companyId && feed === "all" && !category },
    { text: "关注", query: "?feed=following", current: !companyId && feed === "following" },
  ]
  return <>
    {!embedded && <section className="board-switch" aria-label="社区星球">
      <div className="board-strip" key={companyId + feed + category}>
        {tabs.map(t => <Link key={t.text} href={"/community" + t.query} prefetch={false}
          aria-current={t.current ? "page" : undefined} onNavigate={e => visit(e, t.query)}>{t.text}</Link>)}
        {category && !companyId && Object.hasOwn(forumCategories, category) && <span className="board-topic"># {forumCategories[category as ForumPost["category"]]}</span>}
        {suggestions.map(c => <Link key={c.id} href={"/community" + queryFor(c.id)} prefetch={false}
          aria-current={companyId === c.id ? "page" : undefined} aria-label={"进入" + (c.shortName || c.name) + "公司论坛"}
          onNavigate={e => visit(e, queryFor(c.id))}>
          <CompanyLogo company={c} className="board-mark" /><span>{c.shortName || c.name}</span>
        </Link>)}
      </div>
      <button type="button" className="board-more" aria-label="星球探索" aria-pressed={explore} onClick={toggle}><Orbit size={19} /></button>
      <button type="button" aria-label={expanded ? "收起星球目录" : "展开星球目录"} aria-expanded={expanded}
        aria-controls="board-directory" onClick={() => setExpanded(!expanded)} className="board-more lg:hidden">
        {expanded ? <X size={19}/> : <LayoutGrid size={18}/>}
      </button>
    </section>}
    <aside id="board-directory" className={"water-directory board-directory " + (expanded ? "block" : "hidden lg:block")} aria-label="公司论坛目录">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">公司星球</h2>
        <Link prefetch={false} href={"/companies?q=" + encodeURIComponent(search.trim())} className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground">公司目录<ArrowUpRight size={14}/></Link>
      </div>
      <label className="flex items-center gap-2 rounded-xl bg-muted px-3">
        <Search size={16} className="shrink-0 text-muted-foreground"/>
        <input aria-label="查找公司论坛" type="search" maxLength={80} value={search} onChange={e => setSearch(e.target.value)}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-base lg:text-sm" placeholder="公司、品牌或证券代码"/>
      </label>
      <div className="board-index">
        {search.trim() && (picker.waiting ? <p role="status">查找中…</p> : picker.isError ?
          <button type="button" onClick={() => void picker.refetch()}>重试查找</button> : !matches.length && <p>没有匹配的公司</p>)}
        {matches.map(c => {
          const post = visible.find(p => p.companyId === c.id)
          return <Link key={c.id} prefetch={false} href={companyHref(c.id)}
            onNavigate={e => {
              if (embedded) return
              const params = new URL(companyHref(c.id), window.location.origin).searchParams
              params.set("companyId", c.id)
              visit(e, "?" + params.toString())
            }}
            aria-current={companyId === c.id ? "page" : undefined}>
            <CompanyLogo company={c} className="board-mark" />
            <span className="min-w-0 flex-1"><strong className="block truncate font-medium">{c.shortName || c.name}</strong>
              {post && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{post.title}</span>}
            </span>
            <ChevronRight size={15} className="shrink-0 text-muted-foreground"/>
          </Link>
        })}
      </div>
      {(companyId || category || feed !== "all") && <Link prefetch={false} href={companyHref()} className="inline-flex min-h-11 items-center text-sm">全部公司</Link>}
      <div className="flex flex-wrap gap-x-4 border-t border-border text-sm">
        {Object.entries(forumCategories).map(([key, title]) =>
          <Link key={key} prefetch={false} href={"/community?category=" + key} onNavigate={e => visit(e, "?category=" + key)}
            className="inline-flex min-h-11 items-center text-muted-foreground hover:text-foreground"># {title}</Link>)}
      </div>
    </aside>
  </>
}
