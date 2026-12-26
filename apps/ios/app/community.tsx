import { useLocalSearchParams } from "expo-router"
import { CommunityFeed } from "../components/CommunityFeed"

export default function CompanyCommunityScreen() {
  const { companyId, name, compose, feed, replyTo, replyId } = useLocalSearchParams<{
    companyId?: string; name?: string; compose?: string; feed?: string; replyTo?: string; replyId?: string
  }>()
  if (typeof replyTo === "string" && replyTo) {
    const focus = typeof replyId === "string" && replyId ? replyId : undefined
    const fromCompany = typeof companyId === "string" ? companyId : undefined
    return <CommunityFeed key={["reply", replyTo, focus, fromCompany].join("/")} replyTo={replyTo}
      replyId={focus} previewCompanyId={fromCompany} />
  }
  const view = feed === "mine" || feed === "following" ? feed : undefined
  return <CommunityFeed key={[companyId, view, compose].join("/")} companyId={companyId}
    name={name} initialView={view} compose={compose === "1"} />
}
