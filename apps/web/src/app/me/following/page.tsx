"use client"

import Link from "next/link"
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, Check, Search } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { withNext } from "@/lib/navigation"
import { CompanyLogo } from "@/components/company/company-logo"
import { CompanyBookmark } from "@/components/company/follow-company"
import { changedViewer, matchesCompany, useCompanyFollows } from "@/components/company/company-follows"
import { SessionUnavailable } from "@/components/common/session-unavailable"
import { historyEntry, useRestorePosition, type ReadingPosition } from "@/components/common/reading-position"
import { WebButton } from "@/components/ui/web-button"

const positionKey = ["following-page-position"]
type Position = ReadingPosition & { selected: string[]; expires: number }

function FollowingList({ owner }: { owner: string }) {
  const { refresh } = useAuth()
  const client = useQueryClient()
  const query = useCompanyFollows(owner, true)
  const [saved] = useState(() => {
    const previous = client.getQueryData<Position>(positionKey)
    if (previous?.owner === owner && previous.entry === historyEntry() && previous.expires > Date.now()) return previous
  })
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState(saved?.selected ?? [])
  useRestorePosition(positionKey, saved, query, 138)

  if (query.isPending) return <p role="status" className="py-6 text-sm">正在加载关注列表…</p>
  if (query.isError) {
    const recheck = changedViewer(query.error)
    return <div role="alert" className="py-6 text-center text-sm">
      <p>{recheck ? "账号已变化，请重新核验。" : "关注列表暂时不可用。"}</p>
      <WebButton className="mt-4" disabled={query.isFetching} onClick={() => {
        if (recheck) { client.clear(); void refresh() }
        else void query.refetch()
      }}>{recheck ? "重新核验账号" : "重试关注列表"}</WebButton>
    </div>
  }

  const companies = query.data.companies ?? []
  if (!companies.length) return <div className="mt-5 rounded-2xl bg-muted/60 px-4 py-8 text-center">
    <h2 className="font-semibold">还没有关注公司</h2>
    <p className="mt-2 text-sm text-muted-foreground">在公司库点击书签，就能在这里找到它。</p>
    <WebButton asChild className="mt-5"><Link href="/companies">去公司库</Link></WebButton>
  </div>
  const picked = selected.filter(id => query.data.companyIds.includes(id))
  const matches = companies.filter(company => matchesCompany(company, search))
  const compare = picked.length === 2 ? `/compare?left=${picked[0]}&right=${picked[1]}` : null

  // The history entry holds no selection. Only this account's in-memory cache
  // can restore it, after the server has reconfirmed the memberships.
  function remember(targetId: string) {
    const link = document.getElementById(targetId)
    const entry = historyEntry()
    if (!link || !entry || entry === location.pathname) return
    client.setQueryData<Position>(positionKey, {
      owner, targetId, entry, selected: picked, expires: Date.now() + 5 * 60_000,
      top: link.getBoundingClientRect().top, depth: 1, returning: true,
    })
  }

  return <>
    <label className="mt-3 flex items-center gap-2 rounded-xl border border-border bg-muted/60 px-3 focus-within:border-[var(--orbit)]">
      <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <input type="search" aria-label="查找已关注公司" placeholder="搜索公司名或简称" autoComplete="off" maxLength={80}
        value={search} onChange={e => setSearch(e.target.value)}
        className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-sm" />
    </label>
    <div className="sticky top-14 z-elevated flex min-h-16 flex-wrap items-center justify-between gap-2 border-b border-border bg-background py-2">
      <p className="text-sm font-medium" role="status">已关注 {companies.length} 家</p>
      <div className="flex items-center gap-2 text-sm">
        {picked.length > 0 && <button type="button" className="min-h-11 min-w-11 text-muted-foreground hover:underline" onClick={() => setSelected([])}>清空</button>}
        {compare ? <WebButton asChild size="sm"><Link id="following-compare" href={compare} prefetch={false}
          onNavigate={() => remember("following-compare")}>对比公司 2/2</Link></WebButton> :
          <WebButton size="sm" disabled>对比公司 {picked.length}/2</WebButton>}
      </div>
    </div>
    {!matches.length && <p role="status" className="py-6 text-sm text-muted-foreground">没有匹配的已关注公司</p>}
    <ul className="divide-y divide-border">
      {matches.map(company => {
        const { id, name } = company
        const checked = picked.includes(id)
        const short = company.shortName?.trim() || name
        return <li key={id} className="flex min-w-0 items-center gap-0.5 py-2 sm:gap-3">
          <button type="button" aria-label={`选择${name}对比`} aria-pressed={checked} disabled={picked.length === 2 && !checked}
            onClick={() => setSelected(checked ? picked.filter(value => value !== id) : [...picked, id])}
            className="group grid size-11 shrink-0 scroll-my-36 place-items-center rounded-lg hover:bg-muted disabled:opacity-40">
            <span className="grid size-5 place-items-center rounded-md border border-muted-foreground group-aria-pressed:border-transparent group-aria-pressed:bg-primary group-aria-pressed:text-primary-foreground">
              {checked && <Check aria-hidden size={15} />}
            </span>
          </button>
          <Link id={"detail-" + id} prefetch={false} href={`/company/${id}`} onNavigate={() => remember("detail-" + id)}
            aria-label={`查看${name}详情`} className="flex min-h-11 min-w-0 flex-1 scroll-my-36 items-center gap-2 rounded-lg hover:bg-muted">
            <CompanyLogo company={company} decorative className="size-8 p-1 text-sm sm:size-10" />
            <span className="min-w-0 [overflow-wrap:anywhere]"><strong className="block text-sm">{short}</strong>
              {short !== name && <span className="block text-xs leading-5 text-balance text-muted-foreground">{name}</span>}
            </span>
          </Link>
          <Link id={"community-" + id} href={`/company/${id}/community`} prefetch={false} onNavigate={() => remember("community-" + id)}
            aria-label={`进入${name}公司社区`} className="inline-flex min-h-11 min-w-11 shrink-0 scroll-my-36 items-center justify-center text-sm text-[var(--orbit)] hover:underline">社区</Link>
          <CompanyBookmark id={id} owner={owner} name={name} following />
        </li>
      })}
    </ul>
  </>
}

export default function FollowingPage() {
  const { user, loading, sessionUnavailable } = useAuth()
  return <section className="mx-auto min-h-[70vh] w-full max-w-section px-4 pt-2 pb-6 sm:px-8 sm:pt-5">
    <div className="flex items-center gap-2">
      <Link href="/me" aria-label="返回我的" className="-ml-2 grid size-11 place-items-center rounded-full hover:bg-muted"><ArrowLeft aria-hidden size={19} /></Link>
      <h1 className="text-lg font-bold">我关注的公司</h1>
      <Link className="ml-auto inline-flex min-h-11 items-center text-sm text-[var(--orbit)] hover:underline" href="/companies">公司库</Link>
    </div>
    {loading ? <p role="status" className="py-6 text-sm">正在核验账号…</p>
      : sessionUnavailable ? <SessionUnavailable />
      : user ? <FollowingList owner={user.id} key={user.id} />
      : <WebButton asChild className="mt-6"><Link href={withNext("/login", "/me/following")}>登录后查看我关注的公司</Link></WebButton>}
  </section>
}
