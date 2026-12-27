"use client"
import { PostPhoto } from "./photo"
import { useRef, useState } from "react"
import "./planet.css"
import { PlanetBrowser, usePlanetOrbit } from "./planet-browser"
import { ExploreTopics, LoadMore, StreamBar } from "./forum-stream"
import { ForumHeader } from "./forum-header"
import Link from "next/link"
import dynamic from "next/dynamic"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { isFollowReceipt, isForumFollows } from "@sinan/shared"
import { formHeaders } from "@/lib/form-owner"
import { FollowingCompanies } from "./following-companies"
import { SlidersHorizontal, X } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { useForumCompanies } from "./use-forum-companies"
import { useCompanyCatalog } from "@/lib/queries/company-search"
import { useSearchParams } from "next/navigation"
import { replaceUrlSearchParams } from "@/lib/use-url-search-params"
import { withNext } from "@/lib/navigation"
import { forumCategories, forumCategorySchema, ForumError, type ForumPage, type ForumPost } from "@/lib/forum"
import { WebButton } from "@/components/ui/web-button"
import { CompanyLogo } from "@/components/company/company-logo"
import { ZaichangIcon } from "@/components/ui/zaichang-icon"
import type { CompanyListItem } from "@/lib/types"
import { DiscussionStarters } from "./discussion-starters"
import { PostComposer, type ComposerHandle, type DiscussionStarter } from "./post-composer"
import { ForumActions } from "./forum-actions"
import { ForumByline, ForumTitle } from "./forum-post"
import { threadHref } from "./forum-path"
import { rememberPost, useReadingReturn } from "./forum-reading"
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
  const { user: account, loading, sessionUnavailable, refresh } = useAuth()
  const user = loading || sessionUnavailable ? null : account
  const params = useSearchParams(), client = useQueryClient()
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
  const returnTo = `${company ? `/company/${company.id}/community` : "/community"}${params.size ? `?${params}` : ""}`
  // Membership includes quiet companies and is independent of the post filters.
  const followingHome = !companyId && !finding && !legacy && feed === "following"
  const readFollows = !!user && !finding && !legacy && (!!companyId || followingHome)
  const follows = useQuery({
    queryKey: ["forum", "follows", user?.id, followingHome ? "companies" : "ids"],
    enabled: readFollows,
    queryFn: async ({ signal }) => {
      const path = followingHome ? "/api/forum/follows?include=companies" : "/api/forum/follows"
      const data = await forumFetch<unknown>(path, { signal, headers: formHeaders(user?.id) })
      if (!isForumFollows(data)) throw new Error("关注列表格式不正确")
      return data
    },
    staleTime: 0, gcTime: 0, retry: false, networkMode: "always",
  })
  const followKey = ["forum-follow", user?.id, selected?.id]
  const change = useMutation({
    mutationKey: followKey, retry: false, gcTime: 0, networkMode: "always",
    mutationFn: async ({ owner, id, following }: { owner: string; id: string; following: boolean }) => {
      const data = await forumFetch<unknown>("/api/forum/follows", forumBody("PUT", { companyId: id, following }, owner))
      if (!isFollowReceipt(data, id, following)) throw new Error("未能确认关注结果，请重试。")
    },
    onSuccess: async (_, { owner }) => {
      await Promise.all(["follows", "posts"].map(key => client.invalidateQueries({ queryKey: ["forum", key, owner] })))
    },
  })
  const followError = change.variables?.owner === user?.id && change.variables?.id === selected?.id ? change.error : null
  const postsKey = ["forum", "posts", user?.id ?? "anonymous", companyId, feed, sort, category, q]
  const posts = useInfiniteQuery({
    queryKey: postsKey, initialPageParam: "",
    enabled: !legacy && !finding && (feed === "all" || (!loading && Boolean(user))),
    queryFn: async ({ pageParam, signal }) => {
      const query = new URLSearchParams({ feed, sort })
      if (companyId) query.set("companyId", companyId)
      if (category) query.set("category", category)
      if (q) query.set("q", q)
      if (pageParam) query.set("cursor", pageParam)
      const headers = feed !== "all" && user ? formHeaders(user.id) : undefined
      const result = await forumFetch<ForumPage>(`/api/forum/posts?${query}`, { signal, headers })
      if (!Array.isArray(result.posts)) throw new Error("帖子返回格式不正确")
      return result
    }, getNextPageParam: (page, _, __, seen) => page.nextCursor && !seen.includes(page.nextCursor) ? page.nextCursor : undefined,
    staleTime: 0, gcTime: 0, retry: false, refetchOnWindowFocus: false,
  })
  // Either private request can detect a cross-tab change before the browser
  // delivers the storage event. Never keep showing the successful side.
  const checkAccount = !legacy && !finding && ((sessionUnavailable && (feed !== "all" || !!companyId)) ||
    [followError, readFollows && follows.error, posts.error].some(error => error instanceof ForumError && (error.status === 401 || error.status === 409)))
  function recheck() {
    change.reset()
    client.clear()
    void refresh()
  }
  const rows = checkAccount ? [] : Array.from(new Map((posts.data?.pages.flatMap(p => p.posts) ?? []).map(p => [p.id, p])).values())
  const publicStream = feed === "all" && !category && !q
  function refreshPosts() {
    if (posts.isFetching) return
    // Restart from the head instead of replaying every cursor on refresh.
    client.setQueryData<typeof posts.data>(postsKey, data => data && ({ pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) }))
    void posts.refetch()
    window.scrollTo({ top: 0, behavior: "instant" })
  }
  function chooseStream(nextView: string) {
    const next = new URLSearchParams(params)
    if (nextView === "following") next.set("feed", "following"); else next.delete("feed")
    if (nextView === "useful") next.set("sort", "useful"); else next.delete("sort")
    replaceUrlSearchParams(next)
  }
  const reopened = useReadingReturn(returnTo, user?.id, !loading && !legacy && !finding, posts)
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
  const categoryFilter = forumCategorySchema.safeParse(category).data
  const focusCategory = (!company ? orbit.room.category : undefined) ?? categoryFilter
  function compose(starter?: DiscussionStarter) {
    if (checkAccount) {
      document.getElementById("forum-account-check")?.focus()
      return
    }
    if (!starter && showStarters && (focusCompany || focusCategory)) {
      starter = { companyId: focusCompany?.id ?? "", category: focusCategory ?? "question", title: "" }
    }
    if (!starter && categoryFilter) starter = { companyId, category: categoryFilter, title: "" }
    composer.current?.open(starter)
  }
  function follow() {
    if (!selected || !user || !follows.isSuccess || client.isMutating({ mutationKey: followKey })) return
    change.mutate({ owner: user.id, id: selected.id, following: !follows.data.companyIds.includes(selected.id) })
  }
  const ranges = <div className="flex min-h-12 flex-wrap items-center gap-0 sm:gap-2" aria-label="动态范围">{([["all", "全部动态"], ["following", "关注的公司"], ["mine", "我的发布"]] as const).map(([v, label]) => <button key={v} type="button" aria-pressed={feed === v} onClick={() => filter("feed", v === "all" ? "" : v)} className={`min-h-12 border-b-2 px-1.5 text-xs sm:px-2 sm:text-sm ${feed === v ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{label}</button>)}</div>
  const [showFilters, setShowFilters] = useState(false)
  const followButton = selected && (user
    ? <WebButton className="rounded-full" size="sm" variant="secondary" disabled={change.isPending || !follows.isSuccess} onClick={follow}>
        {change.isPending ? "更新中…" : follows.data?.companyIds.includes(selected.id) ? "已关注" : "关注公司"}
      </WebButton>
    : <WebButton asChild variant="secondary" size="sm" className="rounded-full"><Link href={withNext("/login", returnTo)}>关注公司</Link></WebButton>)
  const reviewHref = `/submit/review${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ""}`
  const activeFilters = [
    { key: "feed", label: feed === "mine" ? "我的发布" : feed === "following" ? "关注的公司" : "" },
    { key: "category", label: categoryFilter ? forumCategories[categoryFilter] : "" },
    { key: "q", label: q && `“${q}”` },
    { key: "sort", label: sort === "useful" ? "最多赞同" : "" },
  ].filter(item => item.label)
  const compactEmpty = followingHome && !q && !category
  const editEmptyQuery = !!q && !rows.length && posts.isSuccess && (!company || !showFilters) && (!followingHome || follows.isSuccess)
  const filterChips = activeFilters.filter(item => item.key !== "q" || !editEmptyQuery)
  const filters = <div className="space-y-3 pb-4">
          {ranges}
          <ForumSearch key={q} query={q} onSearch={value => filter("q", value)} />
          <select aria-label="论坛排序" value={sort} onChange={e => filter("sort", e.target.value === "latest" ? "" : e.target.value)} className="min-h-11 w-full rounded-xl border border-border bg-card px-3 text-base"><option value="latest">最新发布</option><option value="useful">最多赞同</option></select>
          <div className="flex flex-wrap gap-2" aria-label="论坛话题">{[["", "全部话题"], ...Object.entries(forumCategories)].map(([v, label]) => <button type="button" key={v} aria-pressed={category === v} onClick={() => filter("category", v)} className={`min-h-11 rounded-full border px-3 text-xs ${category === v ? "border-primary bg-primary-tint text-primary-deep" : "border-border bg-card text-muted-foreground"}`}>{label}</button>)}</div>
  </div>
  return <>
    {!company && <ForumHeader active={finding ? "companies" : legacy ? "reviews" : ""}
      boardHref={boardHref} switchBoard={directory ? undefined : switchBoard} reviewHref={reviewHref}
      returnTo={directory ? "/companies" : returnTo} onCompose={() => compose()}
      filtered={!finding && !legacy && activeFilters.length > 0}
      filters={filters} />}
    <section data-water={company ? "company" : "hub"} data-testid="forum-hub" className={`${company ? "mt-3" : "planet-hub bg-background sm:px-6"} break-normal`}>
    {!company && <h1 className="sr-only">社区</h1>}
    <div className="mx-auto w-full max-w-5xl">
    {checkAccount ? <div role="alert" className="p-5 text-center">
      <p className="text-sm">账号状态已变化或暂时无法确认，请重新核验。</p>
      <WebButton id="forum-account-check" variant="secondary" className="mt-3" onClick={recheck}>重新核验账号</WebButton>
    </div> : finding ? directory ? <CompanyDirectoryPanel /> : <CompanyDiscovery /> : legacy ? <><CompanyReviewFeed companyId={companyId} companies={catalog.data ?? []} /><ReviewDiscussions /></> : <div className={company ? "grid items-start gap-6 sm:my-4 lg:grid-cols-[minmax(0,1fr)_280px]" : "planet-layout"}>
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
          <div className="col-span-full mt-2 grid grid-cols-2 gap-1 border-t border-border">
          <Link className="inline-flex min-h-11 items-center text-sm text-primary-deep" href={companyHref()}>全部公司</Link>
          <Link className="inline-flex min-h-11 items-center text-sm text-muted-foreground" href={`/companies?q=${encodeURIComponent(search.trim())}`}>浏览公司目录 →</Link>
          </div>
        </div>
      </aside>
      <div className="water-feed planet-feed min-w-0 overflow-clip bg-card">
        {selected && !company && <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-6"><div><h2 className="text-sm font-semibold">{selected.name}论坛</h2><Link className="mt-1 inline-flex min-h-11 items-center text-xs text-muted-foreground underline" href={`/company/${selected.id}`}>公司资料与评分</Link><Link className="ml-3 inline-flex min-h-11 items-center text-xs text-primary-deep" href={reviewHref}>评价这家公司</Link></div>{followButton}</div>}
        {readFollows && !followingHome && follows.isError && <p role="alert" className="text-sm text-destructive">关注列表暂不可用。<button type="button" onClick={() => void follows.refetch()} className="ml-2 min-h-11 underline">重试关注列表</button></p>}
        {followError && <p role="alert" className="text-sm text-destructive">{followError instanceof TypeError ? "关注操作失败，请检查网络后重试。" : followError.message}</p>}
        <div className={company ? "forum-company-tools" : undefined}>
          <PostComposer inline={!!company} companyId={companyId} selected={selected} returnTo={returnTo} composerRef={composer} />
          {company && <div className="forum-company-actions">
            {followButton}
            <button type="button" className="relative grid size-11 place-items-center rounded-full hover:bg-muted"
              aria-controls="forum-filters" aria-expanded={showFilters} aria-label="筛选" onClick={() => setShowFilters(!showFilters)}>
              <SlidersHorizontal className="size-4" aria-hidden />
              {activeFilters.length > 0 && <span className="absolute right-2 top-2 size-1.5 rounded-full bg-primary" />}
            </button>
          </div>}
        </div>
        {company && <div id="forum-filters" hidden={!showFilters} className="border-b border-border px-3" data-testid="community-filters">
          {filters}
        </div>}
        {(!company || !showFilters) && filterChips.length > 0 && <div aria-label="当前筛选" className="flex flex-wrap gap-x-3 border-b border-border px-4 sm:px-5">
          {filterChips.map(({ key, label }) => <button type="button" key={key} onClick={() => filter(key, "")}
            className="flex min-h-11 min-w-11 max-w-full items-center gap-1 text-sm hover:underline" aria-label={`移除筛选：${label}`}>
            <span className="truncate">{label}</span><X className="size-4 shrink-0" aria-hidden />
          </button>)}
        </div>}
        {feed !== "mine" && <StreamBar key={JSON.stringify(postsKey)} company={companyId} feed={feed} sort={sort} first={rows[0]?.id}
          watch={publicStream && sort === "latest" && posts.isSuccess} busy={posts.isFetching} refresh={refreshPosts} choose={chooseStream} />}
        {followingHome && user && <FollowingCompanies key={user.id} owner={user.id} query={follows} />}
        {feed !== "all" && !user && !loading ? <div className="rounded-xl border border-border bg-card p-6"><WebButton asChild variant="secondary"><Link href={withNext("/login", returnTo)}>登录后查看{feed === "mine" ? "我的发布" : "关注动态"}</Link></WebButton></div>
          : followingHome && user && !rows.length && !posts.isError && !follows.isSuccess ? null
          : posts.isPending ? <p role="status" className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">正在加载论坛…</p>
          : posts.isError && !posts.isFetchNextPageError && !rows.length ? <div role="alert" className="rounded-xl border border-border bg-card p-6"><p className="text-sm">论坛暂时无法加载</p><WebButton variant="secondary" size="sm" className="mt-3" onClick={() => void posts.refetch()}>重试论坛</WebButton></div>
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
          : rows.length === 0 ? <div className={`mx-auto max-w-sm px-4 text-center ${compactEmpty ? "py-3" : "py-7 sm:py-10"}`}>
              {!compactEmpty && <ZaichangIcon name="quiet" className="mx-auto h-16 w-24 text-primary-deep" />}
              <h2 className={compactEmpty ? "text-sm font-semibold" : "mt-3 text-base font-semibold"}>{feed === "following" && follows.data?.companyIds.length === 0
                ? "你还没有关注公司"
                : q || category || (!company && companyId) ? "没有符合筛选的帖子"
                : feed === "mine" ? "你还没有发布帖子"
                : feed === "following" ? "关注的公司还没有公开帖子" : "还没有公开帖子"}</h2>
              {editEmptyQuery && <>
                <p className="mb-4 mt-1 text-sm text-muted-foreground">试试更短的关键词，或减少筛选条件。</p>
                <ForumSearch key={q} query={q} retry onSearch={value => filter("q", value)} />
              </>}
              <div className={`flex flex-wrap justify-center gap-2 ${compactEmpty ? "mt-2" : "mt-3"}`}>
                {(q || category || (!company && companyId)) && <WebButton variant="quiet" onClick={clearFilters}>清除筛选</WebButton>}
                {feed === "following" ? <WebButton asChild variant="secondary"><Link href="/community">发现公司论坛</Link></WebButton>
                  : <WebButton variant="secondary" onClick={() => compose()}>发起讨论</WebButton>}
              </div>
            </div>
          : rows.map(post => {
              const topic = new URLSearchParams(params)
              topic.set("category", post.category)
              const path = company ? `/company/${company.id}/community` : "/community"
              const href = threadHref(post.id, returnTo)
              return <ForumPostCard key={post.id} post={post} topicHref={path + "?" + topic} href={href}
                embedded={!!company} reopened={reopened === post.id}
                remember={open => rememberPost(client, user?.id, post.id, href, posts.data?.pages.length ?? 1, open)} />
            })}
        {posts.isFetchNextPageError && <p role="alert" className="text-sm text-destructive">后续帖子加载失败，已加载内容保留。</p>}
        {posts.isRefetchError && !!rows.length && <p role="alert" className="text-sm text-destructive">刷新失败，请重试。</p>}
        {posts.hasNextPage && <LoadMore subject="帖子" busy={posts.isFetching} failed={posts.isFetchNextPageError}
          load={() => void posts.fetchNextPage({ cancelRefetch: false })} />}
        {posts.isSuccess && !posts.hasNextPage && publicStream && !companyId && <ExploreTopics write={compose} refresh={refreshPosts} />}
        {posts.isSuccess && !posts.hasNextPage && !!rows.length && companyId && <div className="flex justify-center gap-5 p-4 text-sm text-[var(--orbit)]">
          <button className="min-h-11" type="button" onClick={() => compose()}>发起新讨论</button>
          <Link className="inline-flex min-h-11 items-center" href="/community">接着逛社区 →</Link></div>}
      </div>
    </div>}
  </div></section></>
}
function ForumSearch({ query, retry = false, onSearch }: { query: string; retry?: boolean; onSearch: (value: string) => void }) {
  const [value, setValue] = useState(query)
  return <form id={retry ? "forum-retry" : "forum-search"} role="search" aria-label={retry ? "调整搜索条件" : "论坛帖子搜索"}
    className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); onSearch(value.trim()) }}>
    <input id={retry ? "forum-retry-search" : "forum-post-search"} type="search" maxLength={80} value={value}
      aria-label={retry ? "修改关键词" : "搜索帖子"} onChange={event => setValue(event.target.value)}
      placeholder="搜索讨论内容" className="min-h-11 min-w-0 flex-1 basis-32 rounded-xl border border-input bg-card px-3 text-base" />
    <WebButton type="submit" variant={retry ? "primary" : "secondary"}>{retry ? "重新搜索" : "搜索"}</WebButton>
    {query && !retry && <WebButton type="button" variant="quiet" onClick={() => onSearch("")}>清除搜索</WebButton>}
  </form>
}

function ForumPostCard({ post, href, topicHref, embedded, reopened, remember }: {
  post: ForumPost; href: string; topicHref: string; embedded: boolean; reopened: boolean; remember: (open: boolean) => void
}) {
  const [reading, setReading] = useState<boolean | null>(reopened || null)
  const repliesId = "forum-replies-" + post.id
  return <article data-testid="forum-post" className="forum-card transition-colors">
    <ForumByline post={post} topicHref={topicHref} embedded={embedded} />
    <Link prefetch={false} href={href} className="forum-excerpt" id={"forum-post-" + post.id} onNavigate={() => remember(!!reading)}>
      <h2><ForumTitle title={post.title} /></h2>
      <p className="line-clamp-3 whitespace-pre-wrap">{post.content}</p>
    </Link>
    {post.hasPhoto && <PostPhoto id={post.id} />}
    {post.status === "visible" && !reading && post.latestReply && <button type="button" onClick={() => setReading(true)}
      className="mt-2 min-h-11 w-full border-l-2 border-border py-1 pl-2.5 text-left text-sm leading-[21px] text-muted-foreground hover:text-foreground">
      <span className="line-clamp-2"><strong className="mr-2 font-medium text-[var(--orbit)]">最新回复</strong>{post.latestReply}</span>
    </button>}
    {post.status === "visible"
      ? <ForumActions postId={post.id} usefulCount={post.usefulCount} isUseful={post.isUseful}>
          <button type="button" aria-expanded={!!reading} aria-controls={reading === null ? undefined : repliesId}
            onClick={event => {
              if (!reading) {
                const button = event.currentTarget
                // Leave the start of the conversation in view even when the
                // reader tapped a reply action just above the mobile tab bar.
                if (button.getBoundingClientRect().bottom > window.innerHeight - 340) {
                  button.scrollIntoView({ block: "start", behavior: "instant" })
                }
              }
              setReading(value => !value)
            }} className="forum-expand">
            <ZaichangIcon name="reply" />{reading ? "收起回复" : post.replyCount + " 条回复"}
          </button>
        </ForumActions>
      : <p className="my-3 text-xs text-muted-foreground">{post.status === "pending_review" ? "等待审核" : post.status === "rejected" ? "未通过审核" : "暂不公开"} · 仅自己可见</p>}
    {reading !== null && post.status === "visible" && <div className="flow-thread" id={repliesId} inert={!reading}>
      <div><InlineThread postId={post.id} inline originHref={href} onOpenParent={() => remember(true)} /></div>
    </div>}
  </article>
}
