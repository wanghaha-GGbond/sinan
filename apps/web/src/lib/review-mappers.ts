import { reviewRelation } from "@sinan/shared"
import type { Review, ReviewListItem } from "@/lib/types"

export function mapPublicReview(item: ReviewListItem): Review {
  const relation = reviewRelation(item.employmentStatus, item.authorRole)

  return {
    id: item.id,
    companyId: item.companyId,
    role: item.authorLabel || "匿名评价者",
    relation,
    tenure: "",
    score: Number(item.directionScore),
    title: item.title,
    content: item.content ?? item.summary ?? item.title,
    tags: item.tags ?? [],
    helpful: item.usefulCount,
    commentCount: item.discussionCount,
    shortComment: item.title,
    jobCategory: item.jobTitle ?? "",
    employmentStatus: relation,
    trustLevel:
      item.publicAuthor?.verificationLevel === "L2"
        ? 2
        : item.publicAuthor?.verificationLevel === "L1"
          ? 1
          : 0,
    city: item.city ?? "未知",
    comments: [],
    createdAt: item.createdAt,
    verifiedHint: item.publicAuthor?.verifiedForCompany
      ? `${item.publicAuthor.verificationLevel} 公司身份已核验`
      : "身份未核验",
    verified: Boolean(item.publicAuthor?.verifiedForCompany),
    isUsefulByCurrentUser: item.isUsefulByCurrentUser,
    questionnaire: item.dimensionScores,
  }
}
