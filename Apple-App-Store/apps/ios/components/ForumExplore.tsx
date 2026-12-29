import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react"
import { ActivityIndicator, AppState, Pressable, Text, View } from "react-native"
import { router, useFocusEffect } from "expo-router"
import { ArrowUp, ChevronRight } from "lucide-react-native"
import { conversationTopic, conversationTopics, type DiscoveryCompany } from "@sinan/shared/forum-discovery"
import { forumExplore, forumHead } from "../lib/api"
import { Action, useDirectoryStyles } from "./DirectoryUI"
import { useColors } from "./Appearance"
import { CompanyMark } from "./CompanyMark"

export function NewDiscussions({ first, companyId, refresh }: { first?: string; companyId?: string; refresh: () => void }) {
  const [arrival, setArrival] = useState<string>()
  useFocusEffect(useCallback(() => {
    const controller = new AbortController()
    let pending = false
    async function check() {
      if (AppState.currentState !== "active" || pending) return
      pending = true
      try {
        const data = await forumHead(companyId, controller.signal)
        if (!controller.signal.aborted) setArrival(typeof data.id === "string" ? data.id : undefined)
      } catch { /* Keep browsing during network interruptions. */ }
      finally { pending = false }
    }
    const interval = setInterval(check, 45000)
    return () => { clearInterval(interval); controller.abort() }
  }, [companyId, first]))
  if (!arrival || first === arrival) return null
  return <Pressable accessibilityRole="button" onPress={refresh}
    style={{ position: "absolute", top: 72, alignSelf: "center", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6,
      borderRadius: 24, paddingHorizontal: 16, backgroundColor: "#1465de", zIndex: 4 }}>
    <ArrowUp size={16} color="#fff" /><Text style={{ color: "#fff", fontWeight: "700" }}>有新讨论</Text>
  </Pressable>
}

type OpenLink = () => void
const Topic = memo(function Topic({ company, index, beforeOpen }: { company: DiscoveryCompany; index: number; beforeOpen: OpenLink }) {
  const S = useDirectoryStyles(), colors = useColors()
  const { title, cue } = conversationTopic(index)
  const { id, name } = company
  return <View style={[S.card, { backgroundColor: colors.surface }]} testID="discovery-topic">
    <Pressable accessibilityRole="link" style={[S.row, { minHeight: 44 }]}
      onPress={() => { beforeOpen(); router.push({ pathname: "/company/[id]/community", params: { id, name } }) }}>
      <CompanyMark id={id} name={name} size={34} />
      <View style={{ flex: 1 }}><Text style={S.emphasis} numberOfLines={2}>{name}</Text>
        <Text style={S.meta} numberOfLines={1}>{[company.industry, company.city].filter(Boolean).join(" · ")}</Text></View>
      <ChevronRight aria-hidden color={colors.muted} size={16} />
    </Pressable>
    <Text style={[S.name, { fontSize: 18, lineHeight: 26 }]}>{title}</Text>
    <Text style={S.text}>{cue}</Text>
    <View style={[S.row, { justifyContent: "flex-start", flexWrap: "wrap" }]}>
      <Action accent label="聊这个话题" onPress={() => { beforeOpen(); router.push({ pathname: "/community",
        params: { companyId: id, name, compose: "1", topic: String(index % conversationTopics.length) } }) }} />
      <Action label="给公司打分" onPress={() => { beforeOpen(); router.push(`/company/${id}/ratings`) }} />
    </View>
  </View>
})

export type ExploreHandle = { more: () => void }

export const ForumExplore = forwardRef<ExploreHandle, { beforeOpen: OpenLink; refresh: () => void }>(
  function ForumExplore({ beforeOpen, refresh }, ref) {
    const S = useDirectoryStyles()
    const [items, setItems] = useState<DiscoveryCompany[]>([])
    const [failed, setFailed] = useState(false)
    const [busy, setBusy] = useState(true)
    const cursor = useRef<string | null>("")
    const flight = useRef<AbortController | null>(null)
    const load = useCallback(async () => {
      if (flight.current || cursor.current === null) return
      const controller = new AbortController()
      flight.current = controller
      setBusy(true)
      setFailed(false)
      try {
        const page = await forumExplore(cursor.current, controller.signal)
        if (controller.signal.aborted) return
        if (page.nextCursor && page.nextCursor <= cursor.current) throw new Error("无效的分页")
        cursor.current = page.nextCursor
        setItems(old => [...new Map([...old, ...page.companies].map(company => [company.id, company])).values()])
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally {
        if (flight.current === controller) {
          flight.current = null
          setBusy(false)
        }
      }
    }, [])
    useEffect(() => {
      void load()
      return () => { flight.current?.abort(); flight.current = null }
    }, [load])
    useImperativeHandle(ref, () => ({ more() { if (!failed) void load() } }), [load, failed])
    return <View style={{ gap: 12, paddingTop: 12 }}>
      <View style={[S.row, { flexWrap: "wrap" }]}><Text accessibilityRole="header" style={S.name}>接着逛 · 公司话题</Text>
        <Action label="刷新动态 ↑" onPress={refresh} /></View>
      <Text style={S.meta}>{items.length ? "公开帖子已读完。挑个话题，邀请同行聊聊。" : "已读完当前讨论，刷新可查看新帖子。"}</Text>
      {items.map((company, index) => <Topic key={company.id} company={company} index={index} beforeOpen={beforeOpen} />)}
      {busy ? <ActivityIndicator accessibilityLabel="加载公司话题" /> : cursor.current === null
        ? !!items.length && <Action label="回到顶部，看看新讨论 ↑" onPress={refresh} />
        : <Action label={failed ? "话题加载失败，重试" : "更多话题"} onPress={load} />}
    </View>
  })
