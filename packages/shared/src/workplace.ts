export type Employment = "current" | "former"
export type PassState = "pending" | "verified" | "rejected" | "revoked" | "expired"
export type WorkPass = {
  id: string
  companyId: string
  name: string
  relationship: Employment
  status: PassState
  joined: boolean
  submitted: string
}
export const employmentLabel = { current: "在职", former: "曾任职" } as const
export const passLabel = { pending: "审核中", verified: "已认证", rejected: "未通过", revoked: "已撤销", expired: "已过期" } as const
export type ColleagueMessage = {
  id: string
  mine: boolean
  content: string
  quote: string | null
  createdAt: string
}
export type ColleagueRoom = {
  pass: WorkPass | null
  messages: ColleagueMessage[]
  nextCursor: string | null
}
export type WorkplaceAction =
  | { action: "apply"; relationship: Employment; proof: string }
  | { action: "join" | "leave" | "withdraw"; passId: string }
  | { action: "write"; content: string; parentId?: string; requestId: string }
  | { action: "delete" | "report"; id: string }

export const maxPhotoBytes = 4 * 1024 * 1024
export const maxPhotoChars = Math.ceil(maxPhotoBytes / 3) * 4 + 32
