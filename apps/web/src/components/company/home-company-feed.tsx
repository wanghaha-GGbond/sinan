"use client"

import Link from "next/link"
import { useState, useSyncExternalStore } from "react"
import { ArrowUpRight, ShieldCheck, UserRound } from "lucide-react"

import { WebButton } from "@/components/ui/web-button"
import { useQuery } from "@tanstack/react-query"
import { directoryQuery } from "@/lib/queries/directory-query"

import { CompanyCard } from "./company-card"
import { CompanyListSkeleton } from "./company-list-skeleton"

const subscribeToHydration = () => () => {}
const clientReady = () => true
const serverReady = () => false

export function HomeCompanyFeed() {
  const hydrated = useSyncExternalStore(subscribeToHydration, clientReady, serverReady)
  const [visibleCount, setVisibleCount] = useState(6)
  const [activeTab, setActiveTab] = useState<"recommended" | "latest">("recommended")
  const sort = activeTab === "latest" ? "recent" : "reviews"
  const { data, isPending, error, refetch } = useQuery(directoryQuery({ sort }))
  const companies = data?.companies.slice(0, visibleCount) ?? []

  function retry() {
    void refetch()
  }

  return (
    <div>
      <div role="tablist" aria-label="推荐信息流" aria-busy={!hydrated} className="flex gap-3 px-4 sm:px-6">
        {([["recommended", "推荐"], ["latest", "最新"]] as const).map(([value, label]) => (
          <button key={value} type="button" role="tab" id={`feed-tab-${value}`} aria-controls="company-feed-panel"
            aria-selected={activeTab === value} disabled={!hydrated}
            onClick={() => { setActiveTab(value); setVisibleCount(6) }}
            className={`relative min-h-11 min-w-11 text-sm font-medium hover:text-foreground disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-ring ${activeTab === value ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-[var(--orbit)]" : "text-muted-foreground"}`}>
            {label}
          </button>
        ))}
      </div>
      <div id="company-feed-panel" className="px-4 sm:px-6" role="tabpanel" aria-labelledby={`feed-tab-${activeTab}`}>
      {isPending ? <CompanyListSkeleton /> : error && !data ? (
        <div role="status" className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-5">
          <p className="text-sm text-muted-foreground">公司数据暂时不可用，请稍后再试</p>
          <WebButton type="button" variant="secondary" size="sm" onClick={retry}>重试</WebButton>
        </div>
      ) : companies.length === 0 ? <p className="border-b border-border px-4 py-5 text-sm text-muted-foreground">首批公司正在审核入库，欢迎稍后再来。</p>
        : companies.map((company) => <CompanyCard key={company.id} company={company} />)}
      {data && data.companies.length > visibleCount ?
        <WebButton variant="quiet" className="w-full text-[var(--orbit)]" onClick={() => setVisibleCount(count => count + 6)}>查看更多公司</WebButton> :
        data?.nextPage && <Link className="flex min-h-11 items-center justify-center text-sm font-medium text-[var(--orbit)] hover:underline"
          href={`/companies?sort=${sort}&page=${data.nextPage}#company-results`}>到公司库继续浏览</Link>}
      </div>
    </div>
  )
}

const desktopQuery = "(min-width: 64rem)"
function subscribeToDesktop(onChange: () => void) {
  const media = window.matchMedia(desktopQuery)
  media.addEventListener("change", onChange)
  return () => media.removeEventListener("change", onChange)
}

export function HomeCompanySidebar() {
  const desktop = useSyncExternalStore(subscribeToDesktop, () => window.matchMedia(desktopQuery).matches, serverReady)
  const { data, isPending, error } = useQuery({ ...directoryQuery({ sort: "recent" }), enabled: desktop })
  const newlyListed = data?.companies.filter(company => !company.reviewCount && !company.ratingCount).slice(0, 5) ?? []
  const items = [
    { href: "/company-verification", label: "职业身份认证", icon: ShieldCheck },
    { href: "/me", label: "个人主页", icon: UserRound },
  ]
  return <aside className="self-start border-t border-border p-4 sm:p-6 lg:sticky lg:top-20 lg:border-0" aria-label="新收录公司与功能">
    <section aria-label="新收录公司" className="hidden lg:block">
      <h2 className="text-sm font-semibold">新收录公司</h2>
      {isPending ? <p className="py-4 text-sm text-muted-foreground">正在加载…</p> : error && !data ? <p className="py-4 text-sm text-muted-foreground">暂时无法读取</p> : newlyListed.length ? (
        <div className="mt-3 divide-y divide-border">
          {newlyListed.map((company) => <Link key={company.id} href={`/company/${company.id}`} className="block py-3 hover:bg-muted-hover focus-visible:outline-2 focus-visible:outline-ring">
            <span className="block break-words text-sm font-medium">{company.shortName ?? company.name}</span>
            <span className="mt-1 block text-xs text-muted-foreground">{company.industry} · {company.city}</span>
          </Link>)}
        </div>
      ) : <p className="py-4 text-sm text-muted-foreground">近期暂无未评价的公司</p>}
      <Link href="/companies" className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary-deep hover:underline">查看全部公司</Link>
    </section>
    <details className="group mt-4 border-t border-border pt-4" open>
    <summary className="min-h-11 cursor-pointer text-sm font-semibold">参与在场</summary>
    <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-1">
      {items.map(({ href, label, icon: Icon }) => <Link key={href} href={href} className="flex min-h-11 min-w-0 items-center gap-2 text-sm font-medium hover:text-[var(--orbit)]"><Icon className="size-4 shrink-0" aria-hidden="true" />{label}</Link>)}
    </div>
    <Link href="/community" className="mt-4 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary-deep">公司讨论<ArrowUpRight className="size-4" aria-hidden="true" /></Link>
    </details>
  </aside>
}
