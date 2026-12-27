import { Star } from "lucide-react"
import styles from "./company-experience.module.css"

// The stored direction score remains on its original 0-10 scale.
export function companyDisplayScore(score: number | null | undefined, reviewCount: number) {
  return reviewCount > 0 && typeof score === "number" && Number.isFinite(score) && score >= 0 && score <= 10
    ? score / 2
    : null
}

export function CompanyRating({ score, prominent = false }: { score: number | null; prominent?: boolean }) {
  if (score === null) return <span className="text-sm text-muted-foreground">暂无评分</span>

  return (
    <span className="inline-flex items-center gap-1 text-foreground" aria-label={`公司评分 ${score.toFixed(1)} 分，满分 5 分`}>
      {prominent ? (
        <span className="mr-1 inline-flex items-center gap-0.5" aria-hidden="true">
          {Array.from({ length: 5 }, (_, index) => (
            <span key={index} className="relative size-4 text-border">
              <Star className="size-4" />
              <span className={`absolute inset-0 overflow-hidden ${styles.filledStar}`} style={{ width: `${Math.max(0, Math.min(1, score - index)) * 100}%` }}>
                <Star className="size-4 max-w-none fill-current" />
              </span>
            </span>
          ))}
        </span>
      ) : <Star className="size-4 fill-current" aria-hidden="true" />}
      <span className={`${prominent ? "text-3xl" : "text-sm"} font-semibold tabular-nums`}>{score.toFixed(1)}</span>
      <span className="text-sm font-normal text-muted-foreground">/ 5</span>
    </span>
  )
}
