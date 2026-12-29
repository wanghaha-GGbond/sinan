import { isComparisonKey } from "@sinan/shared/company-comparison"
import { conversationTopics } from "@sinan/shared/forum-discovery"
import { useLocalSearchParams } from "expo-router"
import { categories, type ForumPost } from "../lib/api"
import { CommunityDirectory } from "../components/CommunityDirectory"
import { CommunityFeed } from "../components/CommunityFeed"

export default function CompanyCommunityScreen() {
  const { view: directory, category, companyId, name, compose, topic, feed, replyTo, replyId, quote, ask } = useLocalSearchParams<{
    view?: string; category?: string; ask?: string; companyId?: string; name?: string; compose?: string; topic?: string; feed?: string; replyTo?: string; replyId?: string; quote?: string
  }>()
  if (typeof replyTo === "string" && replyTo) {
    const focus = typeof replyId === "string" && replyId ? replyId : undefined
    const fromCompany = typeof companyId === "string" ? companyId : undefined
    const quoting = quote === "1" && !!focus
    return <CommunityFeed key={["reply", replyTo, focus, fromCompany, quoting].join("/")} replyTo={replyTo} quoting={quoting}
      replyId={focus} previewCompanyId={fromCompany} />
  }
  if (!companyId && !feed && !compose) {
    if (directory === "companies") return <CommunityDirectory />
    if (typeof category === "string" && Object.hasOwn(categories, category)) {
      return <CommunityFeed key={category} category={category as ForumPost["category"]} />
    }
  }
  const view = feed === "mine" || feed === "following" ? feed : undefined
  const starter = typeof topic === "string" && /^\d{1,2}$/.test(topic) && Number(topic) < conversationTopics.length &&
    companyId && compose === "1" && !view ? Number(topic) : undefined
  // Only the shared prompt key crosses routes. Never accept a title, body
  // or another company's data from a link.
  const prompt = isComparisonKey(ask) && typeof companyId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(companyId)
    && compose === "1" && topic === undefined && feed === undefined && replyTo === undefined && replyId === undefined
    ? ask : undefined
  return <CommunityFeed topic={starter} ask={prompt} key={[companyId, view, compose, starter, prompt].join("/")} companyId={companyId}
    name={name} initialView={view} compose={compose === "1"} />
}
