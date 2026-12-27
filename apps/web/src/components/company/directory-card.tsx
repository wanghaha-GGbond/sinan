import Link from "next/link"
import type { ReactNode } from "react"

import { CompanyRating, companyDisplayScore } from "./star-rating"
import { CompanyTypeBadge, companyTypeLabel, companyTypeIsSample } from "./company-type-badge"
import { CompanyLogo } from "./company-logo"

import type { DirectoryCompany } from "@/lib/company-directory"
import { FollowCompany } from "./follow-company"
import styles from "./company-experience.module.css"
import { companyRatingSampleCount } from "@/lib/company-rating-samples"

export function DirectoryCard({ company, query = "", showRecommendation = false, discovery }: {
  company: DirectoryCompany; query?: string; showRecommendation?: boolean; discovery?: ReactNode
}) {
  const displayName = company.shortName ?? company.name
  const reviewCount = company.reviewCount ?? 0
  const score = company.employeeStars ?? companyDisplayScore(company.directionScore, companyRatingSampleCount(company))
  const recommendation = showRecommendation && companyRatingSampleCount(company) > 0 &&
    typeof company.recommendationRate === "number" && company.recommendationRate >= 0 && company.recommendationRate <= 100
    ? company.recommendationRate : null
  const identity = company
  const code = identity.aliases?.find(term => /^\d{6}$/.test(term))
  const fullName = identity.registeredName !== displayName ? identity.registeredName : null
  const summary = [fullName, code].filter(Boolean).join(" · ")
  const compact = (value: string) => value.normalize("NFKC").toLowerCase().replace(/\s+/g, "")
  const term = compact(query)
  const matchedAlias = term && !["国际学校", "在华外企", "科技独角兽", "上市公司", "央企", "大型国企", "独角兽", "国企", "外企"].includes(term) && !compact(displayName).includes(term)
    ? identity.aliases?.find(alias => compact(alias) === term && alias !== code && alias !== fullName)
      ?? [identity.englishName, ...(identity.aliases ?? [])].find(alias => alias && alias !== code && alias !== fullName && compact(alias).includes(term))
    : null

  const base = `/company/${company.id}`
  const demo = companyTypeIsSample(company) || (process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" && !!company.ratingCount)
  return (
    <article className={`${styles.directoryCard} discovery-card relative flex min-w-0 flex-col pt-3`}>
      <Link
        href={base}
        data-testid={discovery ? "company-feed-item" : "company-directory-item"}
        prefetch={false}
        className="group flex min-h-11 min-w-0 flex-1 gap-2.5 pr-11 text-foreground after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={`查看${displayName}，${score === null ? "暂无评分" : `公司评分 ${score.toFixed(1)} 分（满分 5 分）`}，${reviewCount} 条评价，公司 MBTI ${companyTypeLabel(company)}${demo ? "（含示例）" : ""}`}
      >
        <CompanyLogo company={company} className="mt-0.5 size-9 shrink-0 rounded-lg p-1 sm:size-9" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className="min-w-0 truncate text-[15px] font-semibold leading-5 group-hover:underline sm:text-base" title={displayName}>{displayName}</h3>
            <CompanyRating score={score} />
          </div>
          <p className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs leading-4 text-muted-foreground">
            <CompanyTypeBadge company={company} />
            <span className="max-w-full truncate">{company.city} · {company.industry}</span>
            {company.size && <span className="max-sm:hidden">{company.size}</span>}
          </p>
          {matchedAlias && <p className="mt-1 text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">匹配名称 · {matchedAlias}</p>}
          {discovery ?? (summary && <p className={`mt-1 truncate text-xs leading-5 text-muted-foreground ${!term && !code ? "max-sm:sr-only" : ""}`} title={summary}>{summary}</p>)}
          {recommendation !== null && <p className="mt-1 text-xs text-muted-foreground">推荐率 {recommendation}%</p>}
        </div>
      </Link>
      <div className={`${styles.bookmark} absolute top-1 right-0`}><FollowCompany id={company.id} name={displayName} /></div>
      <div className="relative flex flex-wrap items-center justify-between gap-x-1 text-xs text-muted-foreground">
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 py-1 tabular-nums">
          {company.ratingCount ? <span>{company.ratingCount.toLocaleString("zh-CN")} 份评分</span> : null}
          {reviewCount > 0 && <span>{reviewCount.toLocaleString("zh-CN")} 条评价</span>}
          {demo && <span>含示例</span>}
        </p>
        <div className="ml-auto flex items-center gap-3 text-[13px] font-medium sm:gap-5">
          <Link href={`${base}/community`} aria-label={`进入${displayName}公司社区`} className="inline-flex min-h-11 items-center hover:underline">
            公司社区
          </Link>
          <Link href={`${base}/ratings`} aria-label={`给${displayName}打分`} className="inline-flex min-h-11 items-center text-[var(--orbit)] hover:underline">
            给公司打分
          </Link>
        </div>
      </div>
    </article>
  )
}
