import Link from "next/link"
import type { ReactNode } from "react"
import { ArrowUpRight, Star, ChevronRight, MapPin, MessagesSquare, PenLine, UsersRound } from "lucide-react"
import { CompanyTypeBadge, companyTypeIsSample } from "./company-type-badge"
import { CompanyLogo } from "./company-logo"
import { CompanyRating, companyDisplayScore } from "./star-rating"
import { CompanySectionNav, type CompanySection } from "./company-section-nav"
import styles from "./company-experience.module.css"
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

export function CompanyPageHeader({ company, active }: { company: CompanyListItem; active: CompanySection }) {
  const count = company.reviewCount ?? 0
  const base = `/company/${encodeURIComponent(company.id)}`
  const website = publicCompanyWebsite(company.website)
  const overview = active === "概览"
  const reviews = active === "评价"
  // The colleague room renders its own heading, including the company name.
  const SectionTitle = active === "同事圈" ? "span" : "h1"
  const compact = !overview
  const subpageName = "min-w-0 text-lg font-bold leading-snug [word-break:normal] sm:text-xl"
  const score = company.employeeStars ?? companyDisplayScore(company.directionScore, companyRatingSampleCount(company))
  const samples = company.employeeStars != null ? company.ratingCount : companyRatingSampleCount(company)
  const sampleData = companyTypeIsSample(company) || (process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" && !!company.ratingCount)
  const reviewUrl = `/submit/review?companyId=${encodeURIComponent(company.id)}`
  return <>
    <nav aria-label="面包屑" className={`${compact ? "hidden lg:flex" : "flex"} min-w-0 items-center gap-1.5 text-sm text-muted-foreground`}>
      <Link href="/community" className="inline-flex min-h-11 shrink-0 items-center hover:underline">社区</Link>
      <ChevronRight className="size-3.5 shrink-0" aria-hidden />
      <Link href="/companies" className="inline-flex min-h-11 shrink-0 items-center hover:underline">找公司</Link>
      <ChevronRight className="size-3.5 shrink-0" aria-hidden />
      {overview ? <span className="truncate">{company.name}</span> : <Link href={base} className="min-h-11 min-w-0 truncate leading-[44px] hover:underline">{company.name}</Link>}
    </nav>
    <header data-testid="company-page-header" className={`${styles.identity} px-4 sm:px-6`}>
      <div className={reviews ? "flex items-center justify-between gap-2" : "contents"}>
      <CompanyIdentity href={compact ? base : undefined} label={company.name} compact={compact}>
        <CompanyLogo company={company} decorative className={compact ? "size-11 rounded-xl sm:size-12" : "size-14 rounded-2xl sm:size-16"} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {overview ? (
              <h1 className="min-w-0 text-2xl font-bold leading-tight tracking-tight [word-break:normal] sm:text-3xl">{company.name}</h1>
            ) : <>
              <span title={company.name} className={`${subpageName} group-hover:underline ${reviews ? "line-clamp-2 max-sm:text-base" : ""}`}>{company.name}</span>
              <SectionTitle className={`text-sm font-medium text-muted-foreground ${reviews ? "max-[361px]:sr-only" : ""}`}>{active === "同事圈" ? active : active === "承诺" ? "公司承诺记录" : "公司" + active}</SectionTitle>
            </>}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs leading-5 text-muted-foreground [word-break:normal] sm:text-sm">
            <span className={reviews ? "max-[361px]:hidden" : undefined}>{company.industry}</span>
            <span className="inline-flex items-center gap-1"><MapPin className="size-3.5 shrink-0" aria-hidden />{company.city}</span>
            {!compact && company.size && <span>{company.size}</span>}
            {company.claimedStatus === "claimed" && <span className="text-primary-deep">企业已认证</span>}
          </p>
        </div>
        {overview && website && <a href={website} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm text-muted-foreground hover:underline">
          官网<ArrowUpRight className="size-4" aria-hidden />
        </a>}
      </CompanyIdentity>
      {reviews && <WebButton asChild size="sm" className="shrink-0 gap-1 px-2.5 sm:px-4">
        <Link href={reviewUrl}><PenLine className="size-4 max-[360px]:hidden" aria-hidden />写评价</Link>
      </WebButton>}
      </div>
      {!compact && <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 py-4">
        <div className="min-w-0 max-sm:w-full">
          <div className="flex flex-wrap items-center justify-between gap-1 sm:justify-start sm:gap-4">
            <CompanyRating score={score} prominent />
            <a href="#cbti" className={styles.typeLink}>
              <CompanyTypeBadge company={company} />
              <ChevronRight aria-hidden className="size-3.5" />
            </a>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] leading-5 text-muted-foreground sm:text-sm">
            {samples ? <p>{samples.toLocaleString("zh-CN")} 份评分{sampleData ? "（含示例）" : ""}</p> : sampleData ? <p>MBTI 含示例</p> : null}
            {count > 0 && <Link href={`${base}/reviews`} className="inline-flex min-h-11 items-center hover:underline">{count.toLocaleString("zh-CN")} 条公开评价</Link>}
            {count > 0 && <span>{company.verifiedIdentityCount ?? 0} 位验证贡献者</span>}
          </div>
        </div>
        <div className="grid w-full grid-cols-3 items-center gap-2 sm:flex sm:w-auto sm:gap-3">
          <WebButton className="gap-1.5 rounded-full bg-[var(--orbit)] px-1 text-background hover:bg-[var(--orbit)] hover:opacity-90 sm:px-4" asChild><Link href={base + "/ratings"}><Star className="size-4" aria-hidden />打分</Link></WebButton>
          <WebButton className="gap-1.5 rounded-full px-1 sm:px-4" asChild variant="secondary"><Link href={reviewUrl}><PenLine className="size-4 max-[365px]:hidden" aria-hidden />写评价</Link></WebButton>
          <WebButton className="gap-1.5 rounded-full px-1 sm:px-4" asChild variant="secondary"><Link href={base + "/community"}><MessagesSquare className="size-4 max-[400px]:hidden" aria-hidden />公司社区</Link></WebButton>
        </div>
        {dialogueEnabled({ NEXT_PUBLIC_DIALOGUE_ENABLED: process.env.NEXT_PUBLIC_DIALOGUE_ENABLED }) ? <WebButton asChild variant="quiet"><Link href={`/community/dialogues?companyId=${encodeURIComponent(company.id)}`}>对话活动</Link></WebButton> : null}
      </div>}
      {overview && <Link prefetch={false} href={base + "/colleagues"}
        className="mb-3 flex min-h-12 items-center gap-2.5 rounded-xl bg-[var(--orbit-soft)] px-3 py-2 text-[var(--orbit)] hover:underline">
        <UsersRound className="size-5 shrink-0" aria-hidden />
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="text-sm font-semibold">加入同事圈</span>
          <span className="text-xs leading-5">认证现任或曾任经历后参与讨论</span>
        </span>
        <ChevronRight className="ml-auto size-4 shrink-0" aria-hidden />
      </Link>}
      <CompanySectionNav id={company.id} active={active} />
    </header>
  </>
}
