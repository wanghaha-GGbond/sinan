import type { NextRequest } from "next/server"
import { z } from "zod"
import { ForumError } from "@/lib/forum"
import { forumInbox, readForumNotice } from "@/lib/server/forum-inbox"
import { forumJson, forumRoute, forumUser, limitForumWrite, readForumJson } from "@/lib/server/forum-http"

export async function GET(request: NextRequest) {
  return forumRoute(async () => {
    const user = await forumUser(request)
    const query = z.object({ cursor: z.string().max(1024).optional(), count: z.literal("1").optional() })
      .strict().safeParse(Object.fromEntries(request.nextUrl.searchParams))
    if (!query.success) throw new ForumError(400, "消息参数无效")
    return forumJson(await forumInbox(user.userId, query.data.cursor, !!query.data.count))
  })
}

export async function PATCH(request: NextRequest) {
  return forumRoute(async () => {
    const user = await forumUser(request)
    const input = await readForumJson(request, z.union([z.object({ id: z.uuid() }).strict(), z.object({ all: z.literal(true) }).strict()]))
    await limitForumWrite(request, user.userId, "read", 240)
    return forumJson(await readForumNotice(user.userId, "id" in input ? input.id : undefined))
  })
}
