import { isCode, planets } from "@/lib/cbti-atlas"
import Link from "next/link"
import { ArrowUpRight, BrainCircuit, ShieldCheck } from "lucide-react"

import type { CompanyListItem } from "@/lib/types"
import { companyRatingSampleCount } from "@/lib/company-rating-samples"
import { WorkStyleInvite } from "./work-style-invite"
import { CompanyCbtiAnchor } from "./company-cbti-anchor"
import { CompanyIdentityFacts } from "./company-identity-facts"

const axes = [
  ["pace", "节奏", "快 / 稳"],
  ["management", "管理", "流程 / 弹性"],
  ["growth", "成长", "成长 / 稳定"],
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
      <section id="cbti" className="scroll-mt-24 border-b border-border py-6 min-[1200px]:pt-0" data-testid="company-cbti-panel">
        <CompanyCbtiAnchor key={company.id} />
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <BrainCircuit className="size-5" aria-hidden="true" />公司 MBTI
          </h2>
          <span className="rounded-full bg-foreground px-3 py-1 font-mono text-xs font-semibold tracking-widest text-background">{company.cbti?.code ?? "CBTI"}</span>
        </div>
        <p className="mt-3 font-medium">{isCode(company.cbti?.code) ? planets[company.cbti.code][2] : company.cbti?.title ?? (progress?.tied ? "意见相持，暂不定型" : "这家公司，做事是什么风格？")}</p>
        <dl className="mt-3 grid grid-cols-2 gap-2">
          {axes.map(([key, label, options]) => {
            const value = company.cbti?.axes[key]
            return <div key={key} className="rounded-xl bg-card p-3 text-sm">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-medium">{value ? ({
                R: "快节奏", S: "稳节奏", P: "重流程", F: "更灵活",
                G: "重成长", B: "求稳定", C: "团队协作", I: "独立推进",
              })[value] : options}</dd>
              {!value && <dd className="mt-1 text-xs text-muted-foreground">{progress?.ready[key] ? "样本已足" : "征集中"}</dd>}
            </div>
          })}
        </dl>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{company.cbti?.summary ??
          `每项至少 ${progress?.minimum ?? 5} 人回答，平票暂不定型。只统计已公开的工作方式问卷。`}</p>
        <Link prefetch={false} href={`/submit/review?companyId=${encodeURIComponent(company.id)}&questionnaire=1`}
          className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-foreground px-3 text-sm font-semibold text-background">
          补充工作方式问卷 <ArrowUpRight aria-hidden size={15} />
        </Link>
        <a href={`/cbti?company=${encodeURIComponent(company.id)}`}
          className="flex min-h-11 items-center justify-center gap-2 text-sm font-medium hover:underline">
          测我的工作人格与匹配度 <ArrowUpRight aria-hidden size={15} />
        </a>
        {!company.cbti && <WorkStyleInvite key={company.id} companyId={company.id} />}
      </section>
      <CompanyIdentityFacts company={company} />
      <section className="border-b border-border py-6 min-[1200px]:pt-0">
        <h2 className="text-lg font-semibold">评分分布</h2>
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
        ) : <p className="mt-3 text-sm text-muted-foreground">评分样本积累中，暂不展示分布。</p>}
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
