import { redirect } from "next/navigation"
import { getAuthUser } from "@/lib/server/auth"
import { WorkplaceModeration } from "./workplace-moderation"

export default async function WorkplaceModerationPage() {
  const user = await getAuthUser()
  if (!user) redirect("/login?next=%2Fmoderation%2Fworkplaces")
  if (!["admin", "moderator"].includes(user.role)) redirect("/")
  return <WorkplaceModeration moderatorId={user.userId} />
}
