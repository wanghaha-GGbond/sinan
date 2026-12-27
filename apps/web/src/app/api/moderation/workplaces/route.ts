import { z } from "zod"
import type { NextRequest } from "next/server"
import { ForumError } from "@/lib/forum"
import { forumJson, forumRoute, forumUser, readForumJson } from "@/lib/server/forum-http"
import { decideWorkplace, decisionInput, readProof, workplaceQueue } from "@/lib/server/workplaces"

export function GET(request: NextRequest) {
  return forumRoute(async () => {
    const moderator = await forumUser(request, true)
    const proof = request.nextUrl.searchParams.get("proof")
    if (proof !== null && !z.uuid().safeParse(proof).success) throw new ForumError(400, "认证编号无效")
    return forumJson(await (proof ? readProof(moderator.userId, proof) : workplaceQueue(moderator.userId)))
  })
}

export function PATCH(request: NextRequest) {
  return forumRoute(async () => {
    const moderator = await forumUser(request, true)
    return forumJson(await decideWorkplace(moderator.userId, await readForumJson(request, decisionInput)))
  })
}
