import Link from "next/link"
import type { ReactNode } from "react"
import { ArrowUpRight, Star, ChevronRight, MapPin, MessagesSquare, PenLine } from "lucide-react"
import { CompanyLogo } from "./company-logo"
import { CompanyRating, companyDisplayScore } from "./star-rating"
import { CompanySectionNav } from "./company-section-nav"
import { WebButton } from "@/components/ui/web-button"
import { publicCompanyWebsite } from "@/lib/company-identity"
import type { CompanyListItem } from "@/lib/types"
import { dialogueEnabled } from "@/lib/dialogue-feature"
import { companyRatingSampleCount } from "@/lib/company-rating-samples"

function CompanyIdentity({ href, label, compact, children }: { href?: string; label: string; compact: boolean; children: ReactNode }) {
  const layout = `flex min-w-0 items-center gap-3 sm:gap-4 ${compact ? "py-3" : "pt-4 sm:pt-5"}`
  return href
    ? <Link href={href} aria-label={label} className={`group min-h-11 rounded-lg focus-visible:outline-ring ${layout}`}>{children}</Link>
    : <div className={layout}>{children}</div>
}

export function CompanyPageHeader({ company, active }: { company: CompanyListItem; active: "概览" | "评价" | "评分" | "承诺" | "论坛" }) {
  const count = company.reviewCount ?? 0
  const base = `/company/${encodeURIComponent(company.id)}`
  const website = publicCompanyWebsite(company.website)
  const overview = active === "概览"
  const reviews = active === "评价"
  const compact = reviews || active === "评分" || active === "论坛"
  const subpageName = "min-w-0 text-lg font-bold leading-snug [word-break:normal] sm:text-xl"
  const score = company.employeeStars ?? companyDisplayScore(company.directionScore, companyRatingSampleCount(company))
  const samples = company.employeeStars != null ? company.ratingCount : companyRatingSampleCount(company)
  const reviewUrl = `/submit/review?companyId=${encodeURIComponent(company.id)}`
  return <>
    <nav aria-label="面包屑" className={`${compact ? "hidden lg:flex" : "flex"} min-w-0 items-center gap-1.5 text-sm text-muted-foreground`}>
      <Link href="/community" className="inline-flex min-h-11 shrink-0 items-center hover:underline">社区</Link>
      <ChevronRight className="size-3.5 shrink-0" aria-hidden />
      <Link href="/companies" className="inline-flex min-h-11 shrink-0 items-center hover:underline">找公司</Link>
      <ChevronRight className="size-3.5 shrink-0" aria-hidden />
      {overview ? <span className="truncate">{company.name}</span> : <Link href={base} className="min-h-11 min-w-0 truncate leading-[44px] hover:underline">{company.name}</Link>}
    </nav>
    <header data-testid="company-page-header" className="rounded-xl border border-border bg-card px-4 sm:px-6">
      <div className={reviews ? "flex items-center justify-between gap-2" : "contents"}>
      <CompanyIdentity href={compact ? base : undefined} label={company.name} compact={compact}>
        <CompanyLogo company={company} className={compact ? "size-11 sm:size-12" : "size-12 sm:size-14"} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {overview ? (
              <h1 className="min-w-0 text-xl font-bold leading-snug tracking-tight [word-break:normal] sm:text-2xl">{company.name}</h1>
            ) : <>
              {compact
                ? <span title={company.name} className={`${subpageName} group-hover:underline ${reviews ? "line-clamp-2 max-sm:text-base" : ""}`}>{company.name}</span>
                : <Link href={base} className={`${subpageName} hover:underline`}>{company.name}</Link>}
              <h1 className={`text-sm font-medium text-muted-foreground ${reviews ? "max-[361px]:sr-only" : ""}`}>公司{active === "承诺" ? "承诺记录" : active}</h1>
            </>}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs leading-5 text-muted-foreground [word-break:normal] sm:text-sm">
            <span className={reviews ? "max-[361px]:hidden" : undefined}>{company.industry}</span>
            <span className="inline-flex items-center gap-1"><MapPin className="size-3.5 shrink-0" aria-hidden />{company.city}</span>
            {!compact && company.size && <span>{company.size}</span>}
            {company.claimedStatus === "claimed" && <span className="text-primary-deep">企业已认证</span>}
          </p>
        </div>
        {overview && <div className="flex shrink-0 flex-col items-end text-sm font-medium sm:flex-row sm:gap-5">
          <a href="#cbti" className="inline-flex min-h-11 items-center gap-1 hover:underline">
            {company.cbti?.code ?? "CBTI"}<ChevronRight className="size-4" aria-hidden />
          </a>
          {website && <a href={website} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-muted-foreground hover:underline">
            官网<ArrowUpRight className="size-4" aria-hidden />
          </a>}
        </div>}
      </CompanyIdentity>
      {reviews && <WebButton asChild size="sm" className="shrink-0 gap-1 px-2.5 sm:px-4">
        <Link href={reviewUrl}><PenLine className="size-4 max-[360px]:hidden" aria-hidden />写评价</Link>
      </WebButton>}
      </div>
      {overview && company.description && <p className="mt-3 max-w-prose text-sm leading-6 text-foreground/80 [word-break:normal]">{company.description}</p>}
      {!compact && <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 py-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          <CompanyRating score={score} prominent />
          <div className="text-xs leading-5 text-muted-foreground sm:text-sm">
            {samples ? <p>{samples.toLocaleString("zh-CN")} 份评分{process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" && company.ratingCount ? "（含示例）" : ""}</p> : null}
            {count > 0 && <Link href={`${base}/reviews`} className="inline-flex min-h-11 items-center hover:underline">{count.toLocaleString("zh-CN")} 条公开评价</Link>}
            {count > 0 && <span className="ml-2">{company.verifiedIdentityCount ?? 0} 位验证贡献者</span>}
          </div>
        </div>
        <div className="grid w-full grid-cols-3 items-center gap-2 sm:flex sm:w-auto sm:gap-3">
          <WebButton className="gap-1.5 bg-foreground px-1 text-background sm:px-4" asChild><Link href={base + "/ratings"}><Star className="size-4" aria-hidden />打分</Link></WebButton>
          <WebButton className="gap-1.5 px-1 sm:px-4" asChild variant="secondary"><Link href={reviewUrl}><PenLine className="size-4 max-[365px]:hidden" aria-hidden />写评价</Link></WebButton>
          <WebButton className="gap-1.5 px-1 sm:px-4" asChild variant="secondary"><Link href={base + "/community"}><MessagesSquare className="size-4 max-[400px]:hidden" aria-hidden />公司社区</Link></WebButton>
        </div>
        {dialogueEnabled({ NEXT_PUBLIC_DIALOGUE_ENABLED: process.env.NEXT_PUBLIC_DIALOGUE_ENABLED }) ? <WebButton asChild variant="quiet"><Link href={`/community/dialogues?companyId=${encodeURIComponent(company.id)}`}>对话活动</Link></WebButton> : null}
      </div>}
      <CompanySectionNav id={company.id} active={active} />
    </header>
  </>
}
