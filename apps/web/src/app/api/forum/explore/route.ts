import type { NextRequest } from "next/server"
import { z } from "zod"
import { ForumError } from "@/lib/forum"
import { exploreCompanies } from "@/lib/server/forum-service"
import { forumRoute, forumJson } from "@/lib/server/forum-http"

export async function GET(request: NextRequest) {
  return forumRoute(async () => {
    const input = z.object({ after: z.uuid().optional() }).strict().safeParse(Object.fromEntries(request.nextUrl.searchParams))
    if (!input.success) throw new ForumError(400, "话题参数无效")
    return forumJson(await exploreCompanies(input.data.after))
  })
}
