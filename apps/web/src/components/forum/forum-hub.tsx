"use client"
import { useRef, useState } from "react"
import "./planet.css"
import { PlanetBrowser, usePlanetOrbit } from "./planet-browser"
import { ForumHeader } from "./forum-header"
import Link from "next/link"
import dynamic from "next/dynamic"
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"
import { SlidersHorizontal } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { useForumCompanies } from "./use-forum-companies"
import { useCompanyCatalog } from "@/lib/queries/company-search"
import { replaceUrlSearchParams, useUrlSearchParams } from "@/lib/use-url-search-params"
import { withNext } from "@/lib/navigation"
import { forumCategories, forumCategorySchema, type ForumPage, type ForumPost } from "@/lib/forum"
import { WebButton } from "@/components/ui/web-button"
import { CompanyLogo } from "@/components/company/company-logo"
import { ZaichangIcon } from "@/components/ui/zaichang-icon"
import type { CompanyListItem } from "@/lib/types"
import { DiscussionStarters } from "./discussion-starters"
import { PostComposer, type ComposerHandle, type DiscussionStarter } from "./post-composer"
import { ForumActions } from "./forum-actions"
import { forumFetch, forumBody } from "./forum-client"

const InlineThread = dynamic(() => import("./forum-thread").then(m => m.ForumThread), { loading: () => <p role="status" className="py-3 text-sm text-muted-foreground">正在加载回复…</p> })
const LegacyReviewCommunity = dynamic(() => import("./legacy-review-community").then(m => m.LegacyReviewCommunity))
const CompanyReviewFeed = dynamic(() => import("./company-review-feed").then(m => m.CompanyReviewFeed))
const CompanyDiscovery = dynamic(() => import("@/components/company/company-discovery").then(m => m.CompanyDiscovery), { loading: () => <p role="status" className="p-6 text-sm text-muted-foreground">正在加载公司…</p> })
const CompanyDirectoryPanel = dynamic(() => import("@/components/company/company-directory-panel").then(m => m.CompanyDirectoryPanel), { loading: () => <p role="status" className="p-6 text-sm text-muted-foreground">正在加载公司目录…</p> })

function ReviewDiscussions() {
  const [opened, setOpened] = useState(false)
  return <details className="border-t border-border" data-testid="legacy-review-discussions" onToggle={event => { if (event.currentTarget.open) setOpened(true) }}>
    <summary className="min-h-12 cursor-pointer px-4 py-4 text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring sm:px-6">评价下的追问与补充</summary>
    {opened ? <LegacyReviewCommunity embedded /> : null}
  </details>
}

export function ForumHub({ company, directory = false }: { company?: CompanyListItem; directory?: boolean }) {
  const { user, loading } = useAuth(), params = useUrlSearchParams(), client = useQueryClient()
  const companyId = company?.id ?? params.get("companyId") ?? ""
  const feed = params.get("feed") === "mine" ? "mine" : params.get("feed") === "following" ? "following" : "all"
  const sort = params.get("sort") === "useful" ? "useful" : "latest", category = params.get("category") ?? "", q = params.get("q") ?? ""
  const finding = !company && (directory || params.get("view") === "companies")
  const legacy = !finding && !company && params.get("view") === "reviews"
  const catalog = useCompanyCatalog(legacy)
  const [search, setSearch] = useState("")
  const composer = useRef<ComposerHandle>(null)
  const picker = useForumCompanies(search, !!search.trim() && !legacy && !finding)
  const named = useForumCompanies("", !!companyId && !company && !legacy && !finding, companyId)
  const selected = company ?? named.data?.find(c => c.id === companyId)
  const [followError, setFollowError] = useState(""), [followingBusy, setFollowingBusy] = useState(false), followLock = useRef(false)
  const returnTo = `${company ? `/company/${company.id}/community` : "/community"}${params.size ? `?${params}` : ""}`
  const follows = useQuery({ queryKey: ["forum", "follows", user?.id], enabled: !loading && Boolean(user) && !finding && !legacy && (!!companyId || feed === "following"), queryFn: () => forumFetch<{ companyIds: string[] }>("/api/forum/follows"), staleTime: 0, gcTime: 0, retry: false })
  const posts = useInfiniteQuery({
    queryKey: ["forum", "posts", user?.id ?? "anonymous", companyId, feed, sort, category, q], initialPageParam: "",
    enabled: !legacy && !finding && (feed === "all" || (!loading && Boolean(user))),
    queryFn: async ({ pageParam, signal }) => {
      const query = new URLSearchParams({ feed, sort })
      if (companyId) query.set("companyId", companyId)
      if (category) query.set("category", category)
      if (q) query.set("q", q)
      if (pageParam) query.set("cursor", pageParam)
      const result = await forumFetch<ForumPage>(`/api/forum/posts?${query}`, { signal })
      if (!Array.isArray(result.posts)) throw new Error("帖子返回格式不正确")
      return result
    }, getNextPageParam: page => page.nextCursor ?? undefined, staleTime: 0, gcTime: 0, retry: false,
  })
  const rows = Array.from(new Map((posts.data?.pages.flatMap(p => p.posts) ?? []).map(p => [p.id, p])).values())
  const emptyFeed = posts.isSuccess && !rows.some(post => post.status === "visible")
  const suggestions = useForumCompanies("", !company && !finding && !legacy && emptyFeed && !companyId && feed === "all")
  // Populate the sidebar from the current feed without a second startup request.
  const matching = search.trim() ? picker.data ?? [] : Array.from(new Map(rows.filter(p => p.status === "visible")
    .map(p => [p.companyId, { id: p.companyId, name: p.companyName, shortName: p.companyName }])).values()).slice(0, 8)
  function filter(key: string, value: string) { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); replaceUrlSearchParams(next) }
  function switchBoard(value: string) {
    if ((params.get("view") ?? "") === value) return
    const next = value === "companies" ? new URLSearchParams() : new URLSearchParams(params)
    if (value) next.set("view", value); else next.delete("view")
    replaceUrlSearchParams(next, "push")
  }
  function boardHref(value: string) {
    const next = directory || value === "companies" ? new URLSearchParams() : new URLSearchParams(params)
    if (value) next.set("view", value); else next.delete("view")
    if (company) next.set("companyId", company.id)
    return `/community${next.size ? `?${next}` : ""}`
  }
  function companyHref(id?: string) {
    const next = new URLSearchParams()
    for (const key of ["feed", "category", "sort", "q"]) {
      const value = params.get(key)
      if (value) next.set(key, value)
    }
    return `${id ? `/company/${id}/community` : "/community"}${next.size ? `?${next}` : ""}`
  }
  function clearFilters() {
    const next = new URLSearchParams(params)
    next.delete("category"); next.delete("companyId"); next.delete("cursor"); next.delete("q")
    replaceUrlSearchParams(next)
  }
  const showStarters = feed === "all" && !q && posts.isSuccess && rows.length === 0 && !legacy && !finding
  const directoryQuery = companyId ? named : suggestions
  const candidates = directoryQuery.data
  const orbit = usePlanetOrbit({
    companies: companyId || emptyFeed ? candidates ?? [] : [],
    posts: rows, selected: companyId, category, scope: returnTo,
  })
  const focusCompany = companyId ? selected : candidates?.find(c => c.id === orbit.room.companyId)
  const focusCategory = (!company ? orbit.room.category : undefined) ?? forumCategorySchema.safeParse(category).data
  function compose(starter?: DiscussionStarter) {
    if (!starter && showStarters && (focusCompany || focusCategory)) {
      starter = { companyId: focusCompany?.id ?? "", category: focusCategory ?? "question", title: "" }
    }
    composer.current?.open(starter)
  }
  async function follow() {
    if (!selected || !user || followLock.current || !follows.data) return
    followLock.current = true; setFollowingBusy(true); setFollowError("")
    const following = !follows.data.companyIds.includes(selected.id)
    try {
      const result = await forumFetch<{ companyId: string; following: boolean }>("/api/forum/follows", forumBody("PUT", { companyId: selected.id, following }))
      if (result.companyId !== selected.id || result.following !== following) throw new Error("未能确认关注结果")
      await client.invalidateQueries({ queryKey: ["forum"] })
    } catch (e) { setFollowError(e instanceof Error ? e.message : "操作失败") }
    finally { followLock.current = false; setFollowingBusy(false) }
  }
  const ranges = <div className="flex min-h-12 flex-wrap items-center gap-0 sm:gap-2" aria-label="动态范围">{([["all", "全部动态"], ["following", "关注的公司"], ["mine", "我的发布"]] as const).map(([v, label]) => <button key={v} type="button" aria-pressed={feed === v} onClick={() => filter("feed", v === "all" ? "" : v)} className={`min-h-12 border-b-2 px-1.5 text-xs sm:px-2 sm:text-sm ${feed === v ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{label}</button>)}</div>
  const compact = !user && feed === "all"
  const reviewHref = `/submit/review${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ""}`
  const filters = <div className="space-y-3 pb-4">
          {(!company || compact) && ranges}
          <ForumSearch key={q} query={q} onSearch={value => filter("q", value)} />
          <select aria-label="论坛排序" value={sort} onChange={e => filter("sort", e.target.value === "latest" ? "" : e.target.value)} className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm"><option value="latest">最新发布</option><option value="useful">最多赞同</option></select>
          <div className="flex flex-wrap gap-2" aria-label="论坛话题">{[["", "全部话题"], ...Object.entries(forumCategories)].map(([v, label]) => <button type="button" key={v} aria-pressed={category === v} onClick={() => filter("category", v)} className={`min-h-11 rounded-full border px-3 text-xs ${category === v ? "border-primary bg-primary-tint text-primary-deep" : "border-border bg-card text-muted-foreground"}`}>{label}</button>)}</div>
  </div>
  return <>
    {!company && <ForumHeader active={finding ? "companies" : legacy ? "reviews" : ""}
      boardHref={boardHref} switchBoard={directory ? undefined : switchBoard} reviewHref={reviewHref}
      returnTo={directory ? "/companies" : returnTo} onCompose={() => compose()}
      filtered={!finding && !legacy && Boolean(q || category || sort === "useful" || feed !== "all")}
      filters={filters} />}
    <section data-water={company ? "company" : "hub"} data-testid="forum-hub" className={`${company ? "mt-5" : "planet-hub bg-background sm:px-6"} break-normal`}>
    {!company && <h1 className="sr-only">社区</h1>}
    <div className="mx-auto w-full max-w-5xl">
    {finding ? directory ? <CompanyDirectoryPanel /> : <CompanyDiscovery /> : legacy ? <><CompanyReviewFeed companyId={companyId} companies={catalog.data ?? []} /><ReviewDiscussions /></> : <div className={company ? "grid items-start gap-6 sm:my-4 lg:grid-cols-[minmax(0,1fr)_280px]" : "planet-layout"}>
      {!company && <PlanetBrowser orbit={orbit} />}
      <aside className="water-directory sticky top-20 order-last hidden min-w-0 rounded-2xl border border-border bg-card p-5 lg:block" aria-label="公司论坛目录">
        <h2 className="text-sm font-semibold">公司讨论</h2>
        <input aria-label="查找公司论坛" type="search" maxLength={80} value={search} onChange={e => setSearch(e.target.value)}
          placeholder="公司、品牌或证券代码" className="my-3 min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring" />
        <div className="flex flex-col gap-1">
          {matching.map(c => <Link key={c.id} prefetch={false} href={companyHref(c.id)} aria-current={companyId === c.id ? "page" : undefined}
            className="inline-flex min-h-11 items-center gap-2.5 rounded-lg px-2 text-sm hover:bg-muted aria-[current=page]:bg-primary-tint">
            <CompanyLogo company={c} className="size-8 rounded-lg p-1.5 text-xs sm:size-8" /><span className="truncate">{c.shortName || c.name}</span>
          </Link>)}
          {search.trim() && (picker.waiting ? <p role="status">查找中…</p> : picker.isError ?
            <button type="button" onClick={() => void picker.refetch()}>重试查找</button> : !matching.length && <p className="py-2 text-sm">没有匹配的公司</p>)}
          <Link className="mt-2 inline-flex min-h-11 items-center border-t border-border text-sm text-primary-deep" href={companyHref()}>全部公司</Link>
          <Link className="inline-flex min-h-11 items-center text-sm text-muted-foreground" href={`/companies?q=${encodeURIComponent(search.trim())}`}>浏览公司目录 →</Link>
        </div>
      </aside>
      <div className="water-feed planet-feed min-w-0 overflow-clip bg-card">
        {selected && <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-6"><div><h2 className="text-sm font-semibold">{selected.name}论坛</h2><Link className="mt-1 inline-flex min-h-11 items-center text-xs text-muted-foreground underline" href={`/company/${selected.id}`}>公司资料与评分</Link><Link className="ml-3 inline-flex min-h-11 items-center text-xs text-primary-deep" href={reviewHref}>评价这家公司</Link></div>{user ? <WebButton size="sm" variant="secondary" disabled={followingBusy || !follows.data} onClick={() => void follow()}>{follows.data?.companyIds.includes(selected.id) ? "已关注" : "关注公司"}</WebButton> : <WebButton asChild variant="secondary" size="sm"><Link href={withNext("/login", returnTo)}>关注公司</Link></WebButton>}</div>}
        {follows.isError && user && <p role="alert" className="text-sm text-destructive">关注列表暂不可用。<button type="button" onClick={() => void follows.refetch()} className="ml-2 min-h-11 underline">重试关注列表</button></p>}
        {followError && <p role="alert" className="text-sm text-destructive">{followError}</p>}
        <div className="relative">
        <PostComposer inline={!!company} companyId={companyId} selected={selected} returnTo={returnTo} composerRef={composer} compact={compact} />
        {company && <div className={compact ? "px-2 sm:px-4" : "relative flex flex-wrap items-center justify-between border-b border-border px-2 sm:px-4"}>
          {!compact && ranges}
        <details key={`${companyId}:${q}:${category}:${sort}`} open={Boolean(q || category || sort === "useful")} className="w-full px-2" data-testid="community-filters">
          <summary className={`absolute right-2 flex min-h-12 min-w-11 cursor-pointer list-none items-center justify-center gap-2 text-xs text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring ${compact ? "top-2" : "top-0"}`}><SlidersHorizontal className="size-4" aria-hidden="true" /><span className={compact ? "sr-only" : ""}>筛选</span>{q || category || sort === "useful" ? <span className="size-1.5 rounded-full bg-primary" /> : null}</summary>
          {filters}
        </details></div>}</div>
        {feed !== "all" && !user && !loading ? <div className="rounded-xl border border-border bg-card p-6"><WebButton asChild variant="secondary"><Link href={withNext("/login", returnTo)}>登录后查看{feed === "mine" ? "我的发布" : "关注动态"}</Link></WebButton></div>
          : posts.isPending ? <p role="status" className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">正在加载论坛…</p>
          : posts.isError && !posts.isFetchNextPageError ? <div role="alert" className="rounded-xl border border-border bg-card p-6"><p className="text-sm">论坛暂时无法加载</p><WebButton variant="secondary" size="sm" className="mt-3" onClick={() => void posts.refetch()}>重试论坛</WebButton></div>
          : showStarters ? <>
            {!selected && directoryQuery.isPending ?
              <p role="status" className="p-6 text-sm text-muted-foreground">正在加载公司话题…</p>
              : !selected && (companyId || !candidates?.length) ? <div className="p-6 text-center">
                {directoryQuery.isError
                  ? <p role="alert">公司暂时加载失败。<WebButton variant="quiet" onClick={() => void directoryQuery.refetch()}>重试加载公司</WebButton></p>
                  : <p>{companyId ? "找不到这家公司" : "暂时没有可选公司"}</p>}
                <Link className="inline-flex min-h-11 items-center text-sm underline" href="/companies">浏览公司目录</Link>
              </div>
              : <DiscussionStarters key={companyId + ":" + category + ":" + (focusCompany?.id ?? focusCategory)}
                  companies={candidates ?? []} company={focusCompany} category={focusCategory}
                  scoped={Boolean(companyId)} busy={loading} onCompose={compose} />}
            {(category || (!company && companyId)) && <WebButton className="w-full" variant="quiet" onClick={clearFilters}>清除筛选</WebButton>}
          </>
          : rows.length === 0 ? <div className="px-5 py-12 text-center"><ZaichangIcon name="quiet" className="mx-auto h-24 w-36 text-primary-deep" /><h2 className="mt-3 text-base font-semibold">{feed === "following" && follows.data?.companyIds.length === 0 ? "你还没有关注公司" : q || category || (!company && companyId) ? "没有符合筛选的帖子" : feed === "mine" ? "你还没有发布帖子" : feed === "following" ? "关注的公司还没有新帖子" : "还没有公开帖子"}</h2><div className="mt-4 flex flex-wrap justify-center gap-2">{q || category || (!company && companyId) ? <WebButton variant="secondary" onClick={clearFilters}>清除筛选</WebButton> : null}{feed === "following" ? <WebButton asChild variant="secondary"><Link href="/community">发现公司论坛</Link></WebButton> : <WebButton variant="secondary" onClick={() => compose()}>发起讨论</WebButton>}</div></div>
          : rows.map(post => <ForumPostCard key={post.id} post={post} />)}
        {posts.isFetchNextPageError && <p role="alert" className="text-sm text-destructive">后续帖子加载失败，已加载内容保留。</p>}
        {posts.hasNextPage && <WebButton variant="secondary" disabled={posts.isFetchingNextPage} className="w-full" onClick={() => void posts.fetchNextPage()}>{posts.isFetchingNextPage ? "正在加载…" : posts.isFetchNextPageError ? "重试更多帖子" : "更多帖子"}</WebButton>}
      </div>
    </div>}
  </div></section></>
}
function ForumSearch({ query, onSearch }: { query: string; onSearch: (value: string) => void }) {
  const [value, setValue] = useState(query)
  return <form role="search" aria-label="论坛帖子搜索" className="flex gap-2" onSubmit={event => { event.preventDefault(); onSearch(value.trim()) }}><label className="sr-only" htmlFor="forum-post-search">搜索帖子</label><input id="forum-post-search" type="search" maxLength={80} value={value} onChange={event => setValue(event.target.value)} placeholder="搜索讨论内容" className="min-h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-sm" /><WebButton type="submit" variant="secondary">搜索</WebButton>{query ? <WebButton type="button" variant="quiet" onClick={() => onSearch("")}>清除搜索</WebButton> : null}</form>
}
function ForumPostCard({ post }: { post: ForumPost }) {
  const [reading, setReading] = useState<boolean | null>(null)
  return <article data-testid="forum-post" className="border-b border-border px-4 pb-3 pt-5 transition-colors last:border-0 hover:bg-muted/20 sm:px-6">
    <div className="flex items-start gap-3"><CompanyLogo company={{ id: post.companyId, name: post.companyName }} className="size-10 sm:size-10" /><div className="min-w-0 flex-1"><Link prefetch={false} href={`/company/${post.companyId}/community`} className="text-sm font-semibold hover:underline">{post.companyName}</Link><p className="mt-1 text-xs text-muted-foreground">{post.authorLabel} · {new Date(post.createdAt).toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" })}</p></div><span className="shrink-0 rounded-full bg-primary-tint px-2.5 py-1 text-xs text-primary-deep">{forumCategories[post.category]}</span></div>
    <Link prefetch={false} href={`/community/${post.id}`} className="mt-3 block rounded-sm focus-visible:outline-2 focus-visible:outline-ring"><h2 className="break-words text-[18px] font-semibold leading-7 tracking-tight sm:text-xl">{post.title}</h2><p className="mt-1.5 line-clamp-3 whitespace-pre-wrap break-words text-[15px] leading-6 text-foreground/80">{post.content}</p></Link>
    {post.status !== "visible" && <p className="mt-3 text-xs text-muted-foreground">{post.status === "pending_review" ? "等待审核" : post.status === "rejected" ? "未通过审核" : "暂不公开"} · 仅自己可见</p>}
    <div className="mt-2 flex flex-wrap items-center justify-between gap-1">{post.status === "visible" ? <ForumActions postId={post.id} usefulCount={post.usefulCount} isUseful={post.isUseful} /> : <span />}<button type="button" aria-expanded={!!reading} onClick={() => setReading(value => !value)}
      className="inline-flex min-h-11 items-center gap-1.5 text-xs text-muted-foreground hover:text-primary-deep">
      <ZaichangIcon name="reply" className="size-4" />{reading ? "收起回复" : post.replyCount + " 条回复"}
    </button></div>
    {reading !== null && <div className="flow-thread" inert={!reading}>
      <div><InlineThread postId={post.id} inline /></div>
    </div>}
  </article>
}
