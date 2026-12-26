export type MyReview = {
  id: string
  companyId: string
  companyName: string
  title: string
  // Older dashboard responses include neither field. They cannot vouch for a public link.
  status?: string
  canOpenPublicDetail?: boolean
  score: number
  shortComment: string
  helpful: number
  commentCount: number
  createdAt: string
}

export type MyReviewPage = { reviews: MyReview[]; nextCursor: string | null }
