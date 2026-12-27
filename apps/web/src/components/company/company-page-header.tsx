import Link from "next/link"
import type { ReactNode } from "react"
import { ArrowLeftRight, ArrowUpRight, ChevronRight, MessagesSquare, PenLine, UsersRound } from "lucide-react"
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
  const layout = `flex min-w-0 items-center gap-2.5 sm:gap-3 ${compact ? "py-2" : "pt-1 sm:pt-2"}`
  return href
    ? <Link prefetch={false} href={href} aria-label={label} className={`group min-h-11 rounded-lg focus-visible:outline-ring ${layout}`}>{children}</Link>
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
  const subpageName = "min-w-0 truncate text-base font-semibold leading-5 sm:text-lg"
  const score = company.employeeStars ?? companyDisplayScore(company.directionScore, companyRatingSampleCount(company))
  const samples = company.employeeStars != null ? company.ratingCount : companyRatingSampleCount(company)
  const sampleData = companyTypeIsSample(company) || (process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" && !!company.ratingCount)
  const reviewUrl = `/submit/review?companyId=${encodeURIComponent(company.id)}`
  return <>
    <nav aria-label="面包屑" className={`${compact ? "hidden lg:flex" : "flex"} min-w-0 items-center gap-1.5 text-xs text-muted-foreground`}>
      <Link prefetch={false} href="/community" className="inline-flex min-h-11 shrink-0 items-center hover:underline">社区</Link>
      <ChevronRight className="size-3.5 shrink-0" aria-hidden />
      <Link prefetch={false} href="/companies" className="inline-flex min-h-11 shrink-0 items-center hover:underline">找公司</Link>
      <ChevronRight className="size-3.5 shrink-0" aria-hidden />
      {overview ? <span className="truncate">{company.name}</span> : <Link prefetch={false} href={base} className="min-h-11 min-w-0 truncate leading-[44px] hover:underline">{company.name}</Link>}
      {overview && <Link prefetch={false} href={`/compare?left=${encodeURIComponent(company.id)}`}
        className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 font-semibold text-[var(--orbit)] hover:underline">
        <ArrowLeftRight aria-hidden className="size-3.5" />对比公司
      </Link>}
    </nav>
    <header data-testid="company-page-header">
      <div className={reviews ? "flex items-center justify-between gap-2" : "contents"}>
        <CompanyIdentity href={compact ? base : undefined} label={company.name} compact={compact}>
          <CompanyLogo company={company} eager decorative className={compact ? "size-9 rounded-lg p-1 sm:size-10" : "size-11 rounded-xl p-1.5 sm:size-12"} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              {overview
                ? <h1 className="min-w-0 truncate text-xl font-bold leading-tight tracking-tight sm:text-2xl" title={company.name}>{company.name}</h1>
                : <span title={company.name} className={`${subpageName} group-hover:underline`}>{company.name}</span>}
              {(overview || score != null) && <CompanyRating score={score} />}
            </div>
            <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-xs leading-5 text-muted-foreground">
              {overview ? <a href="#cbti" className={styles.typeLink}>
                <CompanyTypeBadge company={company} />
                <ChevronRight aria-hidden className="size-3" />
              </a> : <SectionTitle className="font-medium">{active === "同事圈" ? active : active === "承诺" ? "公司承诺记录" : "公司" + active}</SectionTitle>}
              <span className="max-w-full truncate">{company.city}<span className={reviews ? "max-[410px]:hidden" : ""}> · {company.industry}</span></span>
              {overview && company.size && <span>{company.size}</span>}
              {company.claimedStatus === "claimed" && <span className="text-[var(--orbit)]">企业已认证</span>}
            </div>
          </div>
        </CompanyIdentity>
        {reviews && <WebButton asChild size="sm" className="shrink-0 gap-1 px-2.5 sm:px-4">
          <Link prefetch={false} href={reviewUrl}><PenLine className="size-4 max-[360px]:hidden" aria-hidden />写评价</Link>
        </WebButton>}
      </div>
      {overview && <>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-xs leading-5 text-muted-foreground">
          {samples ? <span>{samples.toLocaleString("zh-CN")} 份评分{sampleData ? "（含示例）" : ""}</span> : sampleData ? <span>MBTI 含示例</span> : null}
          {count > 0 && <Link prefetch={false} href={`${base}/reviews`} className="inline-flex min-h-11 items-center hover:underline">{count.toLocaleString("zh-CN")} 条公开评价</Link>}
          {count > 0 && <span>{company.verifiedIdentityCount ?? 0} 位验证贡献者</span>}
          {website && <a href={website} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-end gap-1 hover:underline">
            官网<ArrowUpRight className="size-3.5" aria-hidden />
          </a>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3">
          <div className="grid w-full grid-cols-[1fr_1.12fr_1.25fr] gap-1 text-[13px] font-semibold sm:flex sm:w-auto sm:gap-6 sm:text-sm">
            <Link prefetch={false} href={base + "/ratings"} className="inline-flex min-h-11 items-center justify-center text-background hover:opacity-90">
              <span className="grid min-h-8 w-full place-items-center rounded-full bg-[var(--orbit)] px-4 sm:min-w-24">打分</span>
            </Link>
            <Link prefetch={false} href={reviewUrl} className="inline-flex min-h-11 items-center justify-center gap-1 hover:underline">
              <PenLine className="size-3.5" aria-hidden />写评价
            </Link>
            <Link prefetch={false} href={base + "/community"} className="inline-flex min-h-11 items-center justify-center gap-1 hover:underline">
              <MessagesSquare className="size-3.5" aria-hidden />公司社区
            </Link>
          </div>
          {dialogueEnabled({ NEXT_PUBLIC_DIALOGUE_ENABLED: process.env.NEXT_PUBLIC_DIALOGUE_ENABLED }) && <Link prefetch={false} className="inline-flex min-h-11 items-center text-sm hover:underline" href={`/community/dialogues?companyId=${encodeURIComponent(company.id)}`}>对话活动</Link>}
        </div>
        <Link prefetch={false} href={base + "/colleagues"} className="my-1 flex min-h-11 items-center gap-2 text-[var(--orbit)] hover:underline">
          <UsersRound className="size-4 shrink-0" aria-hidden />
          <span className="shrink-0 text-[13px] font-semibold">加入同事圈</span>
          <span className="text-xs leading-5 text-muted-foreground">认证现任或曾任经历后加入</span>
          <ChevronRight className="ml-auto size-4 shrink-0" aria-hidden />
        </Link>
      </>}
      <CompanySectionNav id={company.id} active={active} />
    </header>
  </>
}
