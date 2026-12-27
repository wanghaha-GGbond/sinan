import type { MyReview } from "./api-contracts"

/** A moderation decision alone cannot guarantee access to the public version. */
export function myReviewPresentation(review: MyReview) {
  const approved = review.status === "visible" || review.status === "limited_visible"
  const canOpen = approved && review.canOpenPublicDetail === true
  const comment = review.shortComment.trim()
  const title = review.title.trim() || comment || "匿名评价"
  const summary = title === comment ? "" : comment
  const label = statusLabel(review.status, canOpen)
  return { title, summary, label, approved, canOpen }
}

function statusLabel(status: MyReview["status"], canOpen: boolean) {
  switch (status) {
    case "draft": return "草稿"
    case "pending_review": return "待审核"
    case "visible": return canOpen ? "已公开" : "审核通过"
    case "limited_visible": return "部分公开"
    case "hidden": return "已隐藏"
    case "rejected": return "审核未通过"
    case "deleted_by_author": return "已删除"
    default: return "状态未知"
  }
}
