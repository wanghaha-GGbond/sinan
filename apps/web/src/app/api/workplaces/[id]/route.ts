import type { NextRequest } from "next/server"
import { z } from "zod"
import { maxPhotoChars } from "@sinan/shared"
import { ForumError } from "@/lib/forum"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { forumRoute, forumJson, forumUser, readForumJson, limitForumWrite } from "@/lib/server/forum-http"
import { readRoom, actInRoom, workplaceInput } from "@/lib/server/workplaces"

type Context = { params: Promise<{ id: string }> }
function uuid(input: string) {
  if (!z.uuid().safeParse(input).success) throw new ForumError(400, "请重新选择公司或刷新列表")
  return input
}

export function GET(request: NextRequest, context: Context) {
  return forumRoute(async () => {
    const user = await forumUser(request)
    const before = request.nextUrl.searchParams.get("before")
    return forumJson(await readRoom(uuid((await context.params).id), user.userId, before ? uuid(before) : undefined))
  })
}

export function POST(request: NextRequest, context: Context) {
  return forumRoute(async () => {
    const user = await forumUser(request)
    const companyId = uuid((await context.params).id)
    const data = await readForumJson(request, workplaceInput, maxPhotoChars + 2048)
    if (data.action === "block" && !matchesFormOwner(request, user.userId, true)) throw new ForumError(409, ownerChanged)
    await limitForumWrite(request, user.userId, "room:" + data.action, data.action === "apply" ? 5 : 60)
    return forumJson(await actInRoom(companyId, user.userId, data))
  })
}
