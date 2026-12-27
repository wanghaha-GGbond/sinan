import { Suspense } from "react"
import { connection } from "next/server"
import { ForumHub } from "@/components/forum/forum-hub"
export default async function CommunityPage() {
  // Cloudflare serves a prerendered public shell. ForumHub reads the current
  // board from the URL on hydration; never bake a user's feed into the shell.
  if (process.env.CLOUDFLARE !== "1") await connection()
  return <Suspense fallback={<p role="status" className="p-6 text-sm text-muted-foreground">正在加载社区…</p>}><ForumHub /></Suspense>
}
