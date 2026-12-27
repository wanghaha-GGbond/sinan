import { Star } from "lucide-react"

// The stored direction score remains on its original 0-10 scale.
export function companyDisplayScore(score: number | null | undefined, reviewCount: number) {
  return reviewCount > 0 && typeof score === "number" && Number.isFinite(score) && score >= 0 && score <= 10
    ? score / 2
    : null
}

export function CompanyRating({ score }: { score: number | null }) {
  if (score === null) return <span className="shrink-0 text-xs font-normal text-muted-foreground">暂无评分</span>
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold tracking-normal text-foreground tabular-nums"
      aria-label={`公司评分 ${score.toFixed(1)} 分，满分 5 分`}>
      <Star aria-hidden className="size-[13px] fill-current text-[#b97a09] dark:text-[#efbf63]" strokeWidth={1.2} />
      {score.toFixed(1)}
    </span>
  )
}
