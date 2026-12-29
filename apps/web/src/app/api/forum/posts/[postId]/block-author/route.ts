import type { NextRequest } from "next/server"
import { z } from "zod"
import { ForumError } from "@/lib/forum"
import { forumJson, forumRoute, forumUser, limitForumWrite, readForumJson } from "@/lib/server/forum-http"
import { setForumAuthorBlock } from "@/lib/server/forum-service"

type Context = { params: Promise<{ postId: string }> }

function change(request: NextRequest, { params }: Context, blocked: boolean) {
  return forumRoute(async () => {
    const user = await forumUser(request)
    const { postId } = await params
    if (!z.uuid().safeParse(postId).success) throw new ForumError(400, "帖子编号无效")
    const { replyId } = await readForumJson(request, z.object({ replyId: z.uuid().optional() }).strict())
    await limitForumWrite(request, user.userId, "block-author", 60)
    return forumJson(await setForumAuthorBlock(user.userId, postId, blocked, replyId))
  })
}

export function POST(request: NextRequest, context: Context) {
  return change(request, context, true)
}

export function DELETE(request: NextRequest, context: Context) {
  return change(request, context, false)
}
