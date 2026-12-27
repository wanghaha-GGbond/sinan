import type { NextRequest } from "next/server"
import { z } from "zod"
import { ForumError } from "@/lib/forum"
import { forumRoute, forumJson } from "@/lib/server/forum-http"
import { getAuthUserFromRequest, requireModerator } from "@/lib/server/auth"
import { readPostPhoto } from "@/lib/server/forum-service"

export async function GET(request: NextRequest, { params }: { params: Promise<{ postId: string }> }) {
  return forumRoute(async () => {
    const { postId } = await params
    if (!z.uuid().safeParse(postId).success) throw new ForumError(400, "帖子编号无效")
    const moderation = request.nextUrl.searchParams.get("moderation") === "1"
    const user = await (moderation ? requireModerator(request) : getAuthUserFromRequest(request))
    return forumJson(await readPostPhoto(postId, user?.userId, moderation))
  })
}
