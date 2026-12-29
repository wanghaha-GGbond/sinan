import { redirect } from "next/navigation"

import { getAuthUser } from "@/lib/server/auth"
import { DiscussionQueue } from "./discussion-queue"

export default async function DiscussionModerationPage() {
  const user = await getAuthUser()
  if (!user) redirect("/login")
  if (user.role !== "moderator" && user.role !== "admin") redirect("/")
  return <DiscussionQueue key={user.userId} owner={user.userId} />
}
