import Link from "next/link"
import { MessagesSquare, Star } from "lucide-react"

import { companyDisplayScore } from "./star-rating"
import { CompanyTypeBadge, companyTypeLabel, companyTypeIsSample } from "./company-type-badge"
import { CompanyLogo } from "./company-logo"

import type { DirectoryCompany } from "@/lib/company-directory"
import { FollowCompany } from "./follow-company"
import styles from "./company-experience.module.css"
import { companyRatingSampleCount } from "@/lib/company-rating-samples"

export function DirectoryCard({ company, query = "", showRecommendation = false }: { company: DirectoryCompany; query?: string; showRecommendation?: boolean }) {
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
  return (
    <article className={`${styles.directoryCard} discovery-card relative flex min-w-0 flex-col rounded-2xl border border-border bg-card px-4 pt-4 sm:px-5 sm:pt-5`}>
      <Link
        href={base}
        data-testid="company-directory-item"
        className="group flex min-w-0 flex-1 flex-col text-foreground after:absolute after:inset-0 after:rounded-xl focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={`查看${displayName}，${score === null ? "暂无评分" : `公司评分 ${score.toFixed(1)} 分（满分 5 分）`}，${reviewCount} 条评价，公司 MBTI ${companyTypeLabel(company)}${companyTypeIsSample(company) ? "示例" : ""}`}
      >
        <div className="flex min-w-0 items-start gap-3 pr-8">
          <CompanyLogo company={company} className="size-11 shrink-0 rounded-xl sm:size-12" />
          <div className="min-w-0 flex-1">
            <h3 className="min-w-0 text-lg font-bold leading-tight [overflow-wrap:anywhere] group-hover:underline sm:text-xl">{displayName}</h3>
            <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              {score === null
                ? <span className="text-xs text-muted-foreground">暂无评分</span>
                : <span className="inline-flex items-center gap-1 text-lg font-bold tabular-nums"><Star className={`${styles.scoreStar} size-4`} aria-hidden />{score.toFixed(1)}</span>}
              <CompanyTypeBadge company={company} compact />
            </div>
            <p className="mt-1 flex flex-wrap gap-x-2 text-[13px] leading-5 text-muted-foreground [word-break:normal] sm:text-sm">
              <span>{company.industry}</span><span>{company.city}</span>{company.size && <span>{company.size}</span>}
            </p>
          </div>
        </div>
        {matchedAlias && <p className="mt-2 text-sm [word-break:normal]">匹配名称 · {matchedAlias}</p>}
        {summary && <p className="mt-2 line-clamp-2 text-sm leading-5 text-muted-foreground [word-break:normal]">{summary}</p>}
        <p className={`mt-auto flex flex-wrap gap-x-3 pb-3 text-xs tabular-nums text-muted-foreground ${company.ratingCount || reviewCount ? "pt-2.5" : ""}`}>
          {recommendation !== null && <span className="font-semibold text-foreground">推荐率 {recommendation}%</span>}
          {!company.ratingCount && companyTypeIsSample(company) && <span>MBTI 含示例</span>}
          {company.ratingCount ? <span>{company.ratingCount.toLocaleString("zh-CN")} 份评分{process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" && "（含示例）"}</span> : null}
          <span className={reviewCount ? undefined : "sr-only"}>{reviewCount.toLocaleString("zh-CN")} 条评价</span>
        </p>
      </Link>
      <div className="absolute top-2 right-1.5 sm:top-3 sm:right-3"><FollowCompany id={company.id} name={displayName} /></div>
      <div className="relative grid grid-cols-2 gap-2 border-t border-border py-1 text-sm">
        <Link href={`${base}/community`} aria-label={`进入${displayName}公司社区`} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg font-medium hover:bg-muted">
          <MessagesSquare className="size-4" aria-hidden />公司社区
        </Link>
        <Link href={`${base}/ratings`} aria-label={`给${displayName}打分`} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full font-semibold text-[var(--orbit)] hover:bg-[var(--orbit-soft)]">
          <Star className="size-4" aria-hidden />给公司打分
        </Link>
      </div>
    </article>
  )
}
