import { maxPhotoChars } from "@sinan/shared"
import type { NextRequest } from "next/server"
import { z } from "zod"
import { forumFiltersSchema, forumPostInput, ForumError } from "@/lib/forum"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { getAuthUserFromRequest } from "@/lib/server/auth"
import { getForumFeed, latestForumPost, createForumPost, companyDiscussionPreview } from "@/lib/server/forum-service"
import { forumRoute, forumJson, readForumJson, limitForumWrite, forumUser } from "@/lib/server/forum-http"
const companyPreviewParams = z.object({ preview: z.literal("company"), companyId: z.uuid() }).strict()
export async function GET(request: NextRequest) {
  return forumRoute(async () => {
    const params = Object.fromEntries(request.nextUrl.searchParams)
    if (params.preview === "latest") {
      const probe = z.object({ preview: z.literal("latest"), companyId: z.uuid().optional() }).strict().safeParse(params)
      if (!probe.success) throw new ForumError(400, "最新讨论参数无效")
      const viewer = await getAuthUserFromRequest(request)
      return forumJson(await latestForumPost(probe.data.companyId, viewer?.userId))
    }
    if (params.preview !== undefined) {
      const preview = companyPreviewParams.safeParse(params)
      if (!preview.success) throw new ForumError(400, "讨论预览参数无效")
      const viewer = await getAuthUserFromRequest(request)
      return forumJson(await companyDiscussionPreview(preview.data.companyId, viewer?.userId))
    }
    const filters = forumFiltersSchema.safeParse(params)
    if (!filters.success) throw new ForumError(400, "筛选条件无效")
    const viewer = await getAuthUserFromRequest(request)
    if (viewer && filters.data.feed !== "all" && !matchesFormOwner(request, viewer.userId)) {
      throw new ForumError(409, ownerChanged)
    }
    return forumJson(await getForumFeed(filters.data, viewer?.userId))
  })
}
export async function POST(request: NextRequest) {
  return forumRoute(async () => {
    const user = await forumUser(request), data = await readForumJson(request, forumPostInput, request.nextUrl.searchParams.get("photo") === "1" ? maxPhotoChars + 16384 : undefined)
    await limitForumWrite(request, user.userId, "post", 5, 86400)
    return forumJson({ post: await createForumPost(user.userId, data) }, 201)
  })
}
