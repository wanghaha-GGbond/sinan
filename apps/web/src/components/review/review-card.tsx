"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { BadgeCheck, CircleUserRound, Info, MessageCircle, Star, StarHalf, ThumbsUp } from "lucide-react"
import { toast } from "sonner"
import { useQueryClient } from "@tanstack/react-query"

import { ScoreChip } from "@/components/ui/score-chip"
import { WebButton } from "@/components/ui/web-button"
import { WebSurface } from "@/components/ui/web-surface"
import { TagPill } from "@/components/ui/tag-pill"
import { ReportReviewButton } from "@/components/review/report-review-button"
import { useAuth } from "@/lib/auth-context"
import type { Review } from "@/lib/types"
import { toggleReviewUsefulData } from "@/lib/data/reviews"

function tagTone(tag: string): "risk" | "positive" | "neutral" {
  if (/(风险|慎重|压力|加班|不确定|波动|限制|慢)/.test(tag)) {
    return "risk"
  }
  if (/(成熟|稳定|清晰|不错|含金量|透明|成长|高)/.test(tag)) {
    return "positive"
  }
  return "neutral"
}

function ScoreStars({ score }: { score: unknown }) {
  if (typeof score !== "number") return <span className="text-muted-foreground">—</span>
  const value = Math.max(0, Math.min(5, score / 2))
  const fullStars = Math.floor(value)
  const hasHalfStar = value - fullStars >= 0.25 && value - fullStars < 0.75
  return (
    <span className="inline-flex items-center gap-0.5 text-muted-foreground" aria-label={`${value.toFixed(1)} 分（满分 5 分）`}>
      {Array.from({ length: 5 }, (_, index) => {
        if (index < fullStars) return <Star key={index} className="size-3.5" fill="currentColor" aria-hidden="true" />
        if (index === fullStars && hasHalfStar) return <StarHalf key={index} className="size-3.5" fill="currentColor" aria-hidden="true" />
        return <Star key={index} className="size-3.5" aria-hidden="true" />
      })}
    </span>
  )
}

export function ReviewCard({
  review,
  companyId,
  expanded = false,
  showDetailLink = true,
  detailQuery,
  showDiscussionLink = false,
  onRead,
  compact = false,
  preview = false,
  className,
}: {
  review: Review
  companyId?: string
  expanded?: boolean
  showDetailLink?: boolean
  detailQuery?: string
  showDiscussionLink?: boolean
  onRead?: () => void
  compact?: boolean
  preview?: boolean
  className?: string
}) {
  const { user, loading, sessionUnavailable, refresh } = useAuth()
  const client = useQueryClient()
  const vote = useRef<symbol | null>(null)
  useEffect(() => {
    return () => { vote.current = null }
  }, [user?.id])
  const [liked, setLiked] = useState(Boolean(review.isUsefulByCurrentUser))
  const [likeCount, setLikeCount] = useState(review.helpful)
  const [isVoting, setIsVoting] = useState(false)
  const [isExpanded, setIsExpanded] = useState(expanded)
  const isLong = useMemo(() => review.content.replace(/\s/g, "").length > 180, [review.content])
  const detailHref = companyId && showDetailLink ? `/company/${companyId}/reviews/${review.id}${detailQuery ? "?" + detailQuery : ""}` : undefined
  const discussionHref = companyId ? `/company/${encodeURIComponent(companyId)}/community?compose=1#forum-composer` : undefined
  const date = review.createdAt.includes("T") && Number.isFinite(Date.parse(review.createdAt))
    ? new Date(review.createdAt).toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" }) : review.createdAt
  const metadata = Array.from(new Set([
    review.employmentStatus === "未披露" ? "" : review.employmentStatus, compact ? review.jobCategory : review.role, review.tenure, date,
  ].filter(Boolean))).join(" · ")
  const dimensions = [
    ["稳定性", review.questionnaire?.stabilityScore],
    ["成长机会", review.questionnaire?.growthScore],
    ["管理", review.questionnaire?.managementClarityScore],
    ["薪酬福利", review.questionnaire?.salaryScore],
    ["工作与生活平衡", review.questionnaire?.workLifeBalanceScore],
  ].filter((entry): entry is [string, number] => typeof entry[1] === "number")
  const trustLabel = review.trustLevel >= 3 ? "高级身份" : review.trustLevel === 2 ? "中等身份" : review.trustLevel === 1 ? "基础身份" : "身份未核验"

  return (
    <WebSurface tone="base" className={`p-4 sm:p-5 ${className ?? ""}`}>
      <div className={compact ? "space-y-3 [overflow-wrap:anywhere]" : "space-y-4 [overflow-wrap:anywhere]"}>
        <div className={`grid gap-4 lg:items-start ${compact ? "" : "lg:grid-cols-[15rem_minmax(0,1fr)_auto]"}`}>
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground" aria-hidden="true">
              <CircleUserRound className="size-6" strokeWidth={1.6} />
            </div>
            <div className="min-w-0">
              <span className="sr-only">匿名评价者 · L{review.trustLevel} · {review.employmentStatus}</span>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium text-foreground">匿名评价者</p>
                {review.verified ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-secondary px-1.5 py-0.5 text-[11px] font-semibold text-primary-deep">
                    <BadgeCheck className="size-3.5" aria-hidden="true" />已验证
                  </span>
                ) : null}
              </div>
              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">{trustLabel}<Info className="size-3" aria-hidden="true" /></p>
            </div>
            {compact && Number.isFinite(review.score) && (
              <span className="ml-auto shrink-0 tabular-nums" aria-label={`方向分 ${review.score} 分，满分 10 分`}>
                <strong className="text-lg text-foreground">{review.score.toFixed(1)}</strong>
                <span className="ml-1 text-xs text-muted-foreground">/ 10</span>
              </span>
            )}
          </div>
          <div className="min-w-0">
            {detailHref ? (
              <Link href={detailHref} id={`review-title-${review.id}`} onNavigate={onRead}
                className="-my-2 block py-2 text-lg font-semibold leading-7 text-foreground hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-ring">
                {review.shortComment}
              </Link>
            ) : (
              <h3 className="text-lg font-semibold leading-7 text-foreground">{review.shortComment}</h3>
            )}
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">{metadata}</p>
          </div>
          {!compact ? <ScoreChip score={review.score} compact className="shrink-0 lg:mt-0.5" /> : null}
        </div>

        {!preview && dimensions.length > 0 && (
          <div className="grid gap-x-3 gap-y-2 border-y border-border py-3 [grid-template-columns:repeat(auto-fit,minmax(7.5rem,1fr))]">
            {dimensions.map(([label, score]) => (
              <div key={label}>
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold tabular-nums text-foreground">
                  <ScoreStars score={score} />
                  <span>{(score / 2).toFixed(1)}</span>
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Preserve the author's meaning. A sentence alone is not a pro or a risk. */}
        {compact ? (
          <div>
            <p className={`whitespace-pre-line text-[15px] leading-7 text-foreground ${isExpanded ? "" : preview ? "line-clamp-3" : "line-clamp-5"}`}>
              {review.content}
            </p>
            {!isExpanded && detailHref && review.content !== review.shortComment &&
              (review.content.length > (preview ? 38 : 70) || review.content.includes("\n")) && (
              <Link href={detailHref} onNavigate={onRead} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">阅读全文</Link>
            )}
          </div>
        ) : <div className="space-y-2">
          {detailHref && showDiscussionLink ? (
            <Link href={detailHref} onNavigate={onRead} className="block">
              <p
                className={`max-w-prose whitespace-pre-line text-sm leading-7 text-[var(--tw-slate)] ${
                  isLong && !isExpanded ? "line-clamp-5" : ""
                }`}
              >
                {review.content}
              </p>
            </Link>
          ) : (
            <p
              className={`whitespace-pre-line text-sm leading-7 text-[var(--tw-slate)] ${
                isLong && !isExpanded ? "line-clamp-5" : ""
              }`}
            >
              {review.content}
            </p>
          )}
          {isLong ? (
            <button
              type="button"
              data-testid={`toggle-expand-${review.id}`}
              className="min-h-11 text-sm font-medium text-primary-hover hover:text-secondary-foreground"
              onClick={() => setIsExpanded((prev) => !prev)}
            >
              {isExpanded ? "收起" : "展开全文"}
            </button>
          ) : null}
          {detailHref ? (
            <Link href={detailHref} onNavigate={onRead} className="inline-flex min-h-11 items-center text-sm font-medium text-primary-hover hover:text-secondary-foreground">
              阅读全文
            </Link>
          ) : null}
        </div>}

        {!compact ? (
          <div className="flex flex-wrap gap-2">
            {review.tags.map((tag) => (
              <TagPill key={tag} tone={tagTone(tag)}>
                #{tag}
              </TagPill>
            ))}
          </div>
        ) : null}

        {!compact ? (
          <p className="flex flex-wrap gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            <span>{review.jobCategory}</span>
            <span>{review.city}</span>

          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground sm:gap-2.5 max-sm:[&>a]:gap-1 max-sm:[&>a]:px-1 max-sm:[&>button]:gap-1 max-sm:[&>button]:px-1">
          <WebButton
            type="button"
            variant={compact ? "quiet" : "secondary"}
            size="sm"
            aria-label={`有用 ${likeCount}`}
            aria-pressed={liked}
            disabled={isVoting || loading || sessionUnavailable}
            data-testid={`like-review-${review.id}`}
            className="rounded-[9px] aria-pressed:border-primary-surface-border aria-pressed:bg-primary-tint aria-pressed:text-primary-deep"
            onClick={async () => {
              if (vote.current) return
              setIsVoting(true)
              const revision = Symbol()
              vote.current = revision
              const result = await toggleReviewUsefulData(review.id, !liked, user?.id ?? "guest")
              if (revision !== vote.current) return
              vote.current = null
              setIsVoting(false)
              if (!result.ok) {
                if (result.accountChanged) {
                  client.clear()
                  void refresh()
                }
                toast.error(
                  result.authenticationRequired
                    ? "登录后可标记有用"
                    : result.error
                )
                return
              }
              setLiked(result.isUsefulByCurrentUser)
              setLikeCount(result.usefulCount)
              toast.success(
                result.isUsefulByCurrentUser
                  ? "已记录，你帮后来者筛出了一条有用评价"
                  : "已取消有用标记"
              )
            }}
          >
            <ThumbsUp className={likeCount >= 10000 ? "size-4 max-[359px]:hidden" : "size-4"} aria-hidden />
            有用 {likeCount >= 10000
              ? likeCount.toLocaleString("zh-CN", { notation: "compact", maximumFractionDigits: 1 })
              : likeCount}
          </WebButton>
          {discussionHref && (
            <WebButton asChild variant={compact ? "quiet" : "secondary"} size="sm">
              <Link href={discussionHref} prefetch={false} aria-label="在本公司论坛发起讨论">
                <MessageCircle className="size-4" aria-hidden />
                发起讨论
              </Link>
            </WebButton>
          )}
          <div className="ml-auto max-w-full has-[div]:w-full max-sm:[&>button]:gap-1 max-sm:[&>button]:px-1">
            <ReportReviewButton reviewId={review.id} compact={compact} />
          </div>
        </div>
      </div>
    </WebSurface>
  )
}
