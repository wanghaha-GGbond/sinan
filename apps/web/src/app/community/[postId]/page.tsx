import { ForumThread } from "@/components/forum/forum-thread"
import type { Metadata } from "next"
import { z } from "zod"
import { publicForumCard } from "@/lib/server/forum-service"

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: { params: Promise<{ postId: string }> }): Promise<Metadata> {
  const { postId } = await params
  const card = z.uuid().safeParse(postId).success && process.env.DATABASE_URL
    ? await publicForumCard(postId).catch(() => null) : null
  if (!card) return { title: "在场", description: "", robots: { index: false, follow: false } }
  const title = card.title + " · " + card.company + " · 在场"
  const description = card.company + "的工作讨论，来在场聊聊你的经历。"
  const url = new URL("/community/" + postId, process.env.NEXT_PUBLIC_APP_URL || "https://zaichang.space").href
  return { title, description, alternates: { canonical: url },
    openGraph: { type: "article", title, description, siteName: "在场", url },
    twitter: { card: "summary", title, description } }
}

export default async function ThreadPage({ params }: { params: Promise<{ postId: string }> }) {
  const { postId } = await params
  return <ForumThread key={postId} postId={postId} />
}
