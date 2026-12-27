import { isCode, planets } from "@sinan/shared/src/cbti-atlas"
import Link from "next/link"
import { ArrowUpRight, BrainCircuit, ShieldCheck } from "lucide-react"

import type { CompanyListItem } from "@/lib/types"
import { companyRatingSampleCount } from "@/lib/company-rating-samples"
import { companyTypeIsSample, companyTypeLabel } from "./company-type-badge"
import { CompanyCbtiAnchor } from "./company-cbti-anchor"
import { WorkStyleInvite } from "./work-style-invite"
import { CbtiUnlock } from "./cbti-unlock"
import { CompanyIdentityFacts } from "./company-identity-facts"

const axes = [
  ["pace", "节奏", "快 / 稳"],
  ["management", "管理", "流程 / 弹性"],
  ["growth", "成长", "拓展 / 深耕"],
  ["collaboration", "协作", "团队 / 独立"],
] as const

export function CompanyEvidenceRail({ company }: { company: CompanyListItem }) {
  const progress = company.cbtiProgress
  const distribution = company.scoreDistribution ?? []
  const hasSamples = companyRatingSampleCount(company) > 0
  const hasDistribution = hasSamples && distribution.some((item) => item.count > 0)
  const maxCount = Math.max(...distribution.map((item) => item.count), 1)
  const hasRecommendation = hasSamples && typeof company.recommendationRate === "number"
    && Number.isFinite(company.recommendationRate)

  return (
    <aside className="min-w-0 self-start border-t border-border min-[1200px]:border-l min-[1200px]:border-t-0 min-[1200px]:pl-6" aria-label="公司证据摘要">
      <section id="cbti" className="scroll-mt-24 border-b border-border py-5 min-[1200px]:pt-0" data-testid="company-cbti-panel">
        <CompanyCbtiAnchor key={company.id} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-xl font-bold">
            <BrainCircuit className="size-5 text-[var(--orbit)]" aria-hidden="true" />公司 MBTI
          </h2>
          {companyTypeIsSample(company) && <span className="text-xs text-muted-foreground">含示例</span>}
        </div>
        <div className="mt-3 rounded-2xl bg-[var(--orbit-soft)] p-4">
          <p className="flex flex-wrap items-baseline gap-x-2 text-[var(--orbit)]">
            <strong className="text-2xl tracking-wide">{companyTypeLabel(company)}</strong>
            {company.cbti && <span className="text-sm font-semibold">{company.cbti.title}</span>}
          </p>
          <p className="mt-1 text-sm leading-6">{isCode(company.cbti?.code) ? planets[company.cbti.code][2] : company.cbti?.summary ??
            (progress?.tied ? "部分维度票数相同，暂时还不能确定类型。" : "这家公司，做事是什么风格？")}</p>
        </div>
        {company.cbti ? <dl className="mt-3 grid grid-cols-2 gap-2">
          {axes.map(([key, label, options]) => {
            const value = company.cbti?.axes[key]
            return <div key={key} className="rounded-xl border border-border p-3 text-sm">
              <dt className="flex items-center justify-between gap-1 text-[13px] text-muted-foreground">
                {label}{value && <span className="font-bold text-[var(--orbit)]">{value}</span>}
              </dt>
              <dd className="mt-1 font-semibold">{value ? ({
                R: "快节奏", S: "稳节奏", P: "重流程", F: "更灵活",
                G: "新挑战", B: "深耕专长", C: "团队协作", I: "独立推进",
              })[value] : options}</dd>
            </div>
          })}
        </dl> : <CbtiUnlock progress={progress} />}
        {company.cbti && <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{company.cbti.summary}</p>}
        <p className="mt-3 text-[13px] leading-5 text-muted-foreground">
          每人只计一次，优先采用打分中的四题，其次采用最新公开长评。每项至少 {progress?.minimum ?? 5} 人作答，平票暂不定型。
        </p>
        <Link prefetch={false} href={`/company/${encodeURIComponent(company.id)}/ratings`}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--orbit)] px-3 text-sm font-semibold text-background">
          打分并回答 4 题 <ArrowUpRight aria-hidden size={15} />
        </Link>
        <Link prefetch={false} href={`/submit/review?companyId=${encodeURIComponent(company.id)}&questionnaire=1`}
          className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-border px-3 text-sm font-semibold">
          补充工作方式问卷 <ArrowUpRight aria-hidden size={15} />
        </Link>
        <Link prefetch={false} href={`/cbti?company=${encodeURIComponent(company.id)}`}
          className="flex min-h-11 items-center justify-center gap-2 text-sm font-medium hover:underline">
          测测我的工位人设与匹配度 <ArrowUpRight aria-hidden size={15} />
        </Link>
        {!company.cbti && <WorkStyleInvite key={company.id} companyId={company.id} />}
      </section>
      <CompanyIdentityFacts company={company} />
      <section className="border-b border-border py-6 min-[1200px]:pt-0">
        <h2 className="text-lg font-semibold">长评价评分分布</h2>
        {hasDistribution ? (
          <>
            <p className="mt-1 text-sm text-muted-foreground">方向评分 · 满分 10 分</p>
            <div className="mt-5 grid gap-3">
              {[...distribution].reverse().map((item) => (
                <div key={item.score} className="grid grid-cols-[3rem_1fr_3rem] items-center gap-3 text-sm text-muted-foreground">
                  <span>{item.score}</span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <span className="block h-full rounded-full bg-foreground" style={{ width: `${Math.round((item.count / maxCount) * 100)}%` }} />
                  </span>
                  <span className="text-right tabular-nums">{item.count} 条</span>
                </div>
              ))}
            </div>
          </>
        ) : <p className="mt-3 text-sm text-muted-foreground">暂无可用于统计的长评价。</p>}
      </section>

      <section className="border-b border-border py-6" data-testid="company-recommendation-panel">
        <h2 className="text-lg font-semibold">推荐信号</h2>
        {hasRecommendation ? (
          <div className="mt-3 flex items-baseline gap-3">
            <p className="text-2xl font-semibold tabular-nums">{company.recommendationRate}<span className="ml-1 text-sm font-normal text-muted-foreground">%</span></p>
            <p className="text-sm text-muted-foreground">愿意推荐给朋友</p>
          </div>
        ) : <p className="mt-3 text-sm text-muted-foreground">暂无推荐样本</p>}
        <p className="mt-2 text-sm text-muted-foreground">基于已公开的匿名评价，仅反映当前样本。</p>
      </section>

      <section className="py-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><ShieldCheck className="size-4 text-muted-foreground" aria-hidden="true" />匿名评价</h2>
        <p className="mt-3 text-sm text-muted-foreground">审核通过后公开展示。</p>
        <Link prefetch={false} href="/legal/privacy" className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium hover:underline">隐私政策 <ArrowUpRight className="size-4" aria-hidden="true" /></Link>
      </section>
    </aside>
  )
}
