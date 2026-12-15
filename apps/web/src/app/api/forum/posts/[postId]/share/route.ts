import { z } from "zod"
import { forumRoute, forumJson } from "@/lib/server/forum-http"
import { publicForumCard } from "@/lib/server/forum-service"

export async function GET(_request: Request, { params }: { params: Promise<{ postId: string }> }) {
  return forumRoute(async () => {
    const id = z.uuid().safeParse((await params).postId)
    const card = id.success ? await publicForumCard(id.data) : null
    return card ? forumJson(card) : forumJson({ error: "帖子暂不可分享" }, 404)
  })
}
