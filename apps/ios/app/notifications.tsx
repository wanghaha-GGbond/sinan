import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, AppState, Pressable, RefreshControl, ScrollView, Text, View } from "react-native"
import { Link, router, useFocusEffect } from "expo-router"
import { Bell, MailOpen, MessageCircle, ShieldCheck } from "lucide-react-native"
import { useColors } from "../components/Appearance"
import { createHistoryReturn } from "../lib/historyReturn"
import { Action, useDirectoryStyles } from "../components/DirectoryUI"
import { SolidTopbar } from "../components/SinanPrimitives"
import { ApiError, feedbackLabels, forumInbox, getSession, markForumRead, onAccountChange, onExternalSessionChange, type ForumInbox, type ForumNotice } from "../lib/api"

function summary(item: ForumNotice) {
  if (item.kind === "reply") return "有人回复了你"
  const subject = item.replyId ? "你的回复" : "你的帖子"
  if (item.status === "visible") return subject + "已公开"
  if (item.status === "rejected") return subject + "未通过审核"
  return subject + (item.status === "pending_review" ? "正在审核" : "暂不公开")
}

function timeLabel(value: string) {
  const date = new Date(value)
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000)
  if (!Number.isFinite(minutes)) return ""
  if (minutes < 1) return "刚刚"
  if (minutes < 60) return minutes + " 分钟前"
  if (minutes < 1440) return Math.floor(minutes / 60) + " 小时前"
  return date.toLocaleDateString("zh-CN", { year: date.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined, month: "short", day: "numeric" })
}

function NoticeRow({ item, disabled, pending, onOpen, onRead }: {
  item: ForumNotice; disabled: boolean; pending: boolean; onOpen: () => boolean; onRead: () => void
}) {
  const colors = useColors()
  const S = useDirectoryStyles()
  const Icon = item.kind === "reply" ? MessageCircle : ShieldCheck
  const feedback = item.kind === "moderation" && item.status !== "visible" && item.feedback ? feedbackLabels[item.feedback] : ""
  const time = timeLabel(item.createdAt)
  const title = summary(item)
  const row = <Pressable accessibilityRole="link" disabled={disabled} style={{ flex: 1 }}
    accessibilityLabel={[item.readAt ? "已读" : "未读", title, item.title, feedback, time].filter(Boolean).join("，")}
    accessibilityHint={item.replyId ? "查看这条回复" : "查看原帖"}
    onPress={event => {
      // Leave modified clicks to the browser without locking the inbox or marking this row read.
      const click = event as typeof event & Partial<Pick<React.MouseEvent, "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "button">>
      if (click.defaultPrevented || click.altKey || click.ctrlKey || click.metaKey || click.shiftKey ||
          (click.button != null && click.button !== 0)) return
      if (!onOpen()) event.preventDefault()
    }}>
    {({ pressed }) => <View style={{ flexDirection: "row", gap: 12, paddingVertical: 16, opacity: pressed ? 0.6 : 1 }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHover, alignItems: "center", justifyContent: "center" }}>
        <Icon size={18} color={item.readAt ? colors.muted : colors.ink} />
        {!item.readAt && <View style={{ position: "absolute", right: -1, top: -1, width: 12, height: 12,
          borderRadius: 6, borderWidth: 2, borderColor: colors.bg, backgroundColor: colors.primary }} />}
      </View>
      <View style={{ flex: 1, gap: 5 }}>
        <Text style={[S.name, { fontSize: 16, fontWeight: item.readAt ? "500" : "700" }]}>{title}</Text>
        <Text style={S.text} numberOfLines={2}>{item.title}</Text>
        {!!feedback && <Text style={[S.text, { color: colors.riskForeground, fontSize: 14, lineHeight: 21 }]}>{feedback}</Text>}
        <Text style={S.meta}>{time}</Text>
      </View>
    </View>}
  </Pressable>
  return <View style={{ flexDirection: "row", borderBottomColor: colors.borderSoft, borderBottomWidth: 1 }}>
    {disabled ? row : <Link push asChild href={{ pathname: "/community", params: {
      replyTo: item.postId, ...(item.replyId ? { replyId: item.replyId } : {}),
    } }}>{row}</Link>}
    {!item.readAt && <Pressable accessibilityRole="button" accessibilityLabel={"标为已读，" + item.title} disabled={disabled || pending} onPress={onRead}
      style={({ pressed }) => ({ width: 44, height: 44, marginTop: 6, alignItems: "center", justifyContent: "center", borderRadius: 22,
        backgroundColor: pressed ? colors.surfaceHover : "transparent" })}>
      {pending ? <ActivityIndicator accessibilityLabel="正在标为已读" color={colors.muted} /> : <MailOpen size={18} color={colors.muted} />}
    </Pressable>}
  </View>
}

function appendPage(previous: ForumInbox, page: ForumInbox) {
  if (page.nextCursor && page.nextCursor === previous.nextCursor) throw new Error("分页未更新")
  return { ...page, items: Array.from(new Map([...previous.items, ...page.items].map(item => [item.id, item])).values()) }
}

type Status = "loading" | "failed" | "guest" | "ready"
type Confirmation = "failed" | { readAt: string }
type Receipt = Confirmation | Promise<Confirmation>
type Position = { owner: string; depth: number; offset: number; receipts: Map<string, Receipt> }

const inboxReturn = createHistoryReturn<Position>()

function confirmed(data: ForumInbox, receipts: Map<string, Receipt>) {
  let unreadCount = data.unreadCount
  const items = data.items.map(item => {
    const receipt = receipts.get(item.id)
    if (item.readAt || typeof receipt !== "object" || !("readAt" in receipt)) return item
    unreadCount = Math.max(0, unreadCount - 1)
    return { ...item, readAt: receipt.readAt }
  })
  return { ...data, unreadCount, items }
}

export default function NotificationsScreen() {
  const S = useDirectoryStyles()
  const colors = useColors()
  const scroll = useRef<ScrollView>(null)
  const restore = useRef(0)
  const position = useRef<Position | null>(null)
  const generation = useRef(0)
  const locked = useRef(false)
  const [status, setStatus] = useState<Status>("loading")
  const [source, setInbox] = useState<ForumInbox>()
  const [receipts, setReceipts] = useState(new Map<string, Receipt>())
  const inbox = source && confirmed(source, receipts)
  const [busy, setBusy] = useState<"more" | "read" | "refresh">()
  const [moreFailed, setMoreFailed] = useState(false)
  const [readFailed, setReadFailed] = useState<string>()

  // Browser Back can remount this screen before an in-flight PATCH settles.
  // Subscribe to the existing promise, never issue a second write on return.
  useEffect(() => {
    let active = true
    for (const [id, result] of receipts) {
      if (!(result instanceof Promise)) continue
      void result.then(confirmation => {
        const current = position.current?.receipts
        if (!active || current?.get(id) !== result) return
        current.set(id, confirmation)
        setReceipts(new Map(current))
      })
    }
    return () => { active = false }
  }, [receipts])

  const signOut = useCallback(() => {
    inboxReturn.clear()
    position.current = null
    setReceipts(new Map())
    setInbox(undefined)
    setReadFailed(undefined)
    setStatus("guest")
  }, [])

  // Invalidate outstanding receipts even if sign-out happens in another tab.
  useEffect(() => {
    const unsubscribe = onAccountChange(() => { position.current = null })
    return () => { unsubscribe(); position.current = null }
  }, [])

  // Restore the position and receipt status, never message contents.
  // Recheck ownership and visibility on every return from a thread.
  const load = useCallback(async (refresh = false) => {
    const current = ++generation.current
    if (refresh) {
      position.current = null
      inboxReturn.clear()
    }
    locked.current = true
    setBusy(refresh ? "refresh" : undefined)
    setMoreFailed(false)
    setReadFailed(undefined)
    if (!refresh) setStatus("loading")
    try {
      const viewer = await getSession()
      if (current !== generation.current) return
      if (!viewer) return signOut()
      const candidate = position.current ?? inboxReturn.read()
      const saved = !refresh && candidate?.owner === viewer.id ? candidate : null
      if (!saved) {
        position.current = null
        inboxReturn.clear()
      }
      let data = await forumInbox(viewer.id)
      if (current !== generation.current) return
      let depth = 1
      while (data.nextCursor && saved && depth < saved.depth) {
        try {
          const next = await forumInbox(viewer.id, data.nextCursor)
          if (current !== generation.current) return
          data = appendPage(data, next)
          depth++
        } catch (cause) {
          if (current !== generation.current) return
          if (cause instanceof ApiError && (cause.status === 401 || cause.status === 409)) throw cause
          setMoreFailed(true)
          break
        }
      }
      const reads = saved?.receipts ?? new Map<string, Receipt>()
      for (const item of data.items) if (item.readAt) reads.delete(item.id)
      restore.current = saved?.offset ?? 0
      position.current = { owner: viewer.id, depth, offset: restore.current, receipts: reads }
      inboxReturn.clear()
      setReceipts(new Map(reads))
      setInbox(data)
      setStatus("ready")
    } catch (cause) {
      if (current !== generation.current) return
      if (cause instanceof ApiError && cause.status === 401) return signOut()
      setInbox(undefined)
      setStatus("failed")
    } finally {
      if (current === generation.current) { locked.current = false; setBusy(undefined) }
    }
  }, [signOut])

  useFocusEffect(useCallback(() => {
    // iOS keeps this route focused in the app switcher. Discard private
    // text and invalidate late responses before checking ownership on resume.
    let suspended = AppState.currentState !== "active"
    function hide() {
      generation.current++
      locked.current = true
      setBusy(undefined)
      setStatus("loading")
      setInbox(undefined)
      setReceipts(new Map())
    }
    const app = AppState.addEventListener("change", state => {
      const next = state !== "active"
      if (suspended === next) return
      suspended = next
      if (suspended) hide()
      else void load()
    })
    const unsubscribe = onExternalSessionChange(() => {
      position.current = null
      hide()
      if (!suspended) void load()
    })
    if (!suspended) void load()
    return () => {
      app.remove()
      unsubscribe()
      hide()
    }
  }, [load]))

  async function more() {
    if (!inbox?.nextCursor || locked.current || !position.current) return
    const current = generation.current
    locked.current = true
    setBusy("more")
    setMoreFailed(false)
    try {
      const data = await forumInbox(position.current.owner, inbox.nextCursor)
      if (current !== generation.current) return
      setInbox(appendPage(inbox, data))
      if (position.current) position.current.depth++
    } catch (cause) {
      if (current !== generation.current) return
      if (cause instanceof ApiError && cause.status === 401) return signOut()
      if (cause instanceof ApiError && cause.status === 409) {
        position.current = null
        setInbox(undefined)
        return load()
      }
      setMoreFailed(true)
    } finally {
      if (current === generation.current) { locked.current = false; setBusy(undefined) }
    }
  }

  function open(item: ForumNotice) {
    const saved = position.current
    if (!saved || locked.current) return false
    // Lock until the next focus. The receipt belongs to this account's
    // reading position, not to the lifetime of the currently focused screen.
    locked.current = true
    const reads = saved.receipts
    if (!item.readAt && !reads.has(item.id)) {
      reads.set(item.id, markForumRead(saved.owner, item.id).then(
        () => ({ readAt: new Date().toISOString() }),
        () => "failed" as const,
      ))
      setReceipts(new Map(reads))
    }
    inboxReturn.save({ ...saved, depth: Math.min(5, saved.depth) })
    return true
  }

  async function read(id?: string) {
    if (locked.current || !inbox || !position.current) return
    const current = generation.current
    locked.current = true
    setBusy("read")
    setReadFailed(undefined)
    try {
      await markForumRead(position.current.owner, id)
      if (current !== generation.current) return
      const now = new Date().toISOString()
      if (id) position.current?.receipts.delete(id)
      else position.current?.receipts.clear()
      setReceipts(new Map(position.current?.receipts))
      setInbox({ ...inbox, unreadCount: id ? Math.max(0, inbox.unreadCount - 1) : 0,
        items: inbox.items.map(item => item.readAt || (id && id !== item.id) ? item : { ...item, readAt: now }) })
    } catch (cause) {
      if (current !== generation.current) return
      if (cause instanceof ApiError && cause.status === 401) return signOut()
      if (cause instanceof ApiError && cause.status === 409) {
        position.current = null
        setInbox(undefined)
        return load()
      }
      setReadFailed(id ?? "all")
      if (id) position.current?.receipts.set(id, "failed")
    } finally {
      if (current === generation.current) { locked.current = false; setBusy(undefined) }
    }
  }

  const unread = inbox?.unreadCount ?? 0
  const disabled = !!busy
  const subtitle = busy === "read" ? "正在更新…" : unread ? unread + " 条未读" : inbox?.items.length ? "全部已读" : undefined
  return <View style={S.screen}>
    <SolidTopbar back title="消息" subtitle={subtitle}
      right={unread ? <Action label="全部标为已读" disabled={disabled || Array.from(receipts.values()).some(result => result instanceof Promise)} onPress={() => void read()} /> : undefined} />
    {status === "loading" ? <ActivityIndicator accessibilityLabel="正在加载消息" color={colors.muted} style={{ marginTop: 48 }} /> :
      <ScrollView ref={scroll} scrollEventThrottle={32} contentContainerStyle={[S.body, { paddingTop: 0, gap: 0 }]}
        onScroll={event => { if (position.current) position.current.offset = Math.max(0, event.nativeEvent.contentOffset.y) }}
        onContentSizeChange={() => {
          if (!restore.current) return
          scroll.current?.scrollTo({ y: restore.current, animated: false })
          restore.current = 0
        }}
        refreshControl={<RefreshControl refreshing={busy === "refresh"} tintColor={colors.muted}
          onRefresh={() => { if (!locked.current) void load(true) }} />}>
        {status !== "ready" || !inbox?.items.length ? <View style={{ alignItems: "center", marginTop: 68, gap: 14 }}>
          <Bell size={30} color={colors.muted} />
          <Text style={S.name}>{status === "guest" ? "登录后查看消息" : status === "failed" ? "消息加载失败" : "还没有消息"}</Text>
          {status !== "failed" && <Text style={S.text}>新的回复和审核结果会显示在这里。</Text>}
          {status === "guest" ? <Action active label="登录" onPress={() => router.push({ pathname: "/login", params: { next: "/notifications" } })} />
            : status === "failed" ? <Action label="重新加载消息" onPress={() => void load()} />
            : <Action active label="去社区看看" onPress={() => router.navigate("/")} />}
        </View> : <>
          {readFailed === "all" && <Text accessibilityRole="alert" style={[S.error, { marginTop: 12 }]}>未能全部标为已读，请重试。</Text>}
          {inbox.items.map(item => <View key={item.id}>
            <NoticeRow item={item} disabled={disabled} pending={receipts.get(item.id) instanceof Promise} onOpen={() => open(item)} onRead={() => void read(item.id)} />
            {!item.readAt && (readFailed === item.id || receipts.get(item.id) === "failed") && <View style={S.row}>
              <Text accessibilityRole="alert" style={[S.error, { flex: 1 }]}>未能标为已读</Text>
              <Action label="重试标为已读" disabled={disabled} onPress={() => void read(item.id)} />
            </View>}
          </View>)}
          {!!inbox.nextCursor && <View style={{ marginTop: 16 }}>
            <Action label={busy === "more" ? "正在加载…" : moreFailed ? "重试加载更多消息" : "更早的消息"} disabled={disabled} onPress={more} />
          </View>}
        </>}
      </ScrollView>}
  </View>
}
