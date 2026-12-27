import type { NextRequest } from "next/server"
import { forumRoute, forumJson, forumUser } from "@/lib/server/forum-http"
import { workHistory } from "@/lib/server/workplaces"

export function GET(request: NextRequest) {
  return forumRoute(async () => {
    const user = await forumUser(request)
    return forumJson({ workplaces: await workHistory(user.userId) })
  })
}
