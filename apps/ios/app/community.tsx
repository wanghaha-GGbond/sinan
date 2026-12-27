import { conversationTopics } from "@sinan/shared/forum-discovery"
import { useLocalSearchParams } from "expo-router"
import { CommunityFeed } from "../components/CommunityFeed"

export default function CompanyCommunityScreen() {
  const { companyId, name, compose, topic, feed, replyTo, replyId } = useLocalSearchParams<{
    companyId?: string; name?: string; compose?: string; topic?: string; feed?: string; replyTo?: string; replyId?: string
  }>()
  if (typeof replyTo === "string" && replyTo) {
    const focus = typeof replyId === "string" && replyId ? replyId : undefined
    const fromCompany = typeof companyId === "string" ? companyId : undefined
    return <CommunityFeed key={["reply", replyTo, focus, fromCompany].join("/")} replyTo={replyTo}
      replyId={focus} previewCompanyId={fromCompany} />
  }
  const view = feed === "mine" || feed === "following" ? feed : undefined
  const starter = typeof topic === "string" && /^\d{1,2}$/.test(topic) && Number(topic) < conversationTopics.length &&
    companyId && compose === "1" && !view ? Number(topic) : undefined
  return <CommunityFeed topic={starter} key={[companyId, view, compose, starter].join("/")} companyId={companyId}
    name={name} initialView={view} compose={compose === "1"} />
}
