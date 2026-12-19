import Link from "next/link"
import { ArrowRight, Star } from "lucide-react"

import { companyDisplayScore } from "./star-rating"
import { CompanyLogo } from "./company-logo"

import type { DirectoryCompany } from "@/lib/company-directory"
import { FollowCompany } from "./follow-company"
import { companyRatingSampleCount } from "@/lib/company-rating-samples"

export function DirectoryCard({ company, query = "" }: { company: DirectoryCompany; query?: string }) {
  const displayName = company.shortName ?? company.name
  const reviewCount = company.reviewCount ?? 0
  const score = company.employeeStars ?? companyDisplayScore(company.directionScore, companyRatingSampleCount(company))
  const identity = company
  const code = identity.aliases?.find(term => /^\d{6}$/.test(term))
  const fullName = identity.registeredName !== displayName ? identity.registeredName : null
  const school = company.industry.startsWith("教育 / ")
  const summary = [fullName, code, company.description || company.highlights?.slice(0, 2).join(" · ")].filter(Boolean).join(" · ")
  const compact = (value: string) => value.normalize("NFKC").toLowerCase().replace(/\s+/g, "")
  const term = compact(query)
  const matchedAlias = term && !["国际学校", "在华外企", "科技独角兽", "上市公司", "央企", "大型国企", "独角兽", "国企", "外企"].includes(term) && !compact(displayName).includes(term)
    ? identity.aliases?.find(alias => compact(alias) === term && alias !== code && alias !== fullName)
      ?? [identity.englishName, ...(identity.aliases ?? [])].find(alias => alias && alias !== code && alias !== fullName && compact(alias).includes(term))
    : null

  return (
    <article className="discovery-card relative flex min-h-36 min-w-0 flex-col rounded-2xl border border-border bg-card p-4 sm:p-5">
      <Link
        href={`/company/${company.id}`}
        data-testid="company-directory-item"
        className="group flex flex-1 flex-col text-foreground after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={`查看${displayName}，${score === null ? "暂无评分" : `公司评分 ${score.toFixed(1)} 分（满分 5 分）`}，${reviewCount} 条评价`}
      >
        <div className="flex min-w-0 items-start gap-3 pr-9">
          <CompanyLogo company={company} className="size-11 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="min-w-0 break-words text-base font-semibold leading-snug group-hover:underline sm:text-lg">{displayName}</h3>
              {score === null ? <span className="sr-only">暂无评分</span> : <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums"><span>{score.toFixed(1)}</span><Star className="size-3.5 fill-current text-primary" aria-hidden="true" /></span>}
            </div>
            <p className="mt-0.5 truncate text-sm text-muted-foreground">{company.industry} · {company.city}{company.size ? ` · ${company.size}` : ""}</p>
          </div>
        </div>
        {matchedAlias ? <p className="mt-2 break-words text-sm text-primary-deep">匹配名称 · {matchedAlias}</p> : null}
        {summary ? <p className="mt-3 line-clamp-2 break-words text-sm leading-5 text-muted-foreground">{summary}</p> : null}
        <div className="mt-auto flex items-center justify-between gap-3 pt-3">
          <span className="text-xs text-muted-foreground">{company.ratingCount ? company.ratingCount + (process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" ? " 份评分（含示例） · " : " 份评分 · ") : ""}{reviewCount ? `${reviewCount.toLocaleString()} 条评价` : "暂无评价"}</span>
          <span className="inline-flex min-h-8 items-center gap-1 text-sm font-semibold text-primary-deep group-hover:underline">{school ? "查看学校" : "查看公司"}<ArrowRight className="size-4" aria-hidden="true" /></span>
        </div>
      </Link>
      <div className="absolute top-2 right-2 sm:top-3 sm:right-3"><FollowCompany id={company.id} name={displayName} /></div>
      <Link href={`/company/${company.id}/ratings`} aria-label={`给${displayName}打分`} className="relative mt-2 flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary-tint text-sm font-semibold text-primary-deep hover:bg-muted"><Star className="size-4" />给公司打分</Link>
    </article>
  )
}
