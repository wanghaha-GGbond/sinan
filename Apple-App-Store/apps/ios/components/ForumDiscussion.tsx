import { ForumPhoto } from "./PhotoPicker"
import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, Platform, Pressable, Share, Text, type TextInput, View } from "react-native"
import { Link } from "expo-router"
import { ArrowBigUp, ChevronDown, MessageSquareText, Share2 } from "lucide-react-native"
import { useColors } from "./Appearance"
import { CompanyMark } from "./CompanyMark"
import { Action, useDirectoryStyles } from "./DirectoryUI"
import { ForumSafety, type ForumChange } from "./ForumSafety"
import { ForumComposer, ForumReceipt, type ForumDrafts, type ForumOutcome, type ReplyControls, type RevealForumField } from "./ForumComposer"
import { draftKey, type ForumInterruption } from "../lib/forumRecovery"
import { categories, forumThread, publicPostLink, SessionChangedError, votePost, type ForumPost, type ForumReply } from "../lib/api"

function elapsed(iso: string) {
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60000)
  if (!Number.isFinite(minutes)) return ""
  if (minutes < 1) return "刚刚"
  if (minutes < 60) return minutes + " 分钟前"
  if (minutes < 1440) return Math.floor(minutes / 60) + " 小时前"
  if (minutes < 43200) return Math.floor(minutes / 1440) + " 天前"
  return new Date(iso).toLocaleDateString("zh-CN")
}

function ShareDiscussion({ id }: { id: string }) {
  const S = useDirectoryStyles(), colors = useColors()
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState("")
  const [link, setLink] = useState("")
  const active = useRef(false)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  async function share() {
    if (busy) return
    setBusy(true)
    setLink("")
    setStatus("")
    try {
      const url = await publicPostLink(id)
      if (!active.current) return
      if (Platform.OS !== "web") await Share.share({ message: url })
      else if (navigator.share) await navigator.share({ url })
      else {
        try { await navigator.clipboard.writeText(url); setStatus("链接已复制") }
        catch { setLink(url); setStatus("长按复制讨论链接") }
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return
      setStatus("暂时无法分享，请稍后再试")
    } finally { setBusy(false) }
  }
  return <View style={{ alignItems: "flex-end", flexShrink: 1 }}>
    <Pressable accessibilityRole="button" accessibilityLabel="分享" onPress={share} disabled={busy}
      style={({ pressed }) => [S.row, { minHeight: 44, minWidth: 44, gap: 6, opacity: pressed || busy ? 0.6 : 1 }]}>
      <Share2 size={16} color={colors.muted} /><Text style={S.meta}>{busy ? "确认中" : "分享"}</Text>
    </Pressable>
    {!!status && <Text accessibilityLiveRegion="polite" style={S.meta}>{status}</Text>}
    {!!link && <Text selectable style={S.meta}>{link}</Text>}
  </View>
}

function statusLabel(status: string) {
  if (status === "pending_review") return "审核中"
  if (status === "rejected") return "未通过审核"
  return "已隐藏"
}

export type Discussion = Awaited<ReturnType<typeof forumThread>>

function combineReplies(data: Discussion, previous: ForumReply[] = [], focus?: string) {
  const items = [...previous, ...data.myReplies, ...data.replies]
  if (focus && data.focusedReply?.id === focus) items.unshift(data.focusedReply)
  return Array.from(new Map(items.map(reply => [reply.id, reply])).values())
}

type Safety = {
  postId: string
  owner?: string
  login?: (replyTo?: string, quoteId?: string) => void
  changed: (event: ForumChange) => void
  denied: (cause: unknown) => boolean
}

function ReplyPanel({ reply, focused, quoting, preview, onReply, safety }: {
  reply: ForumReply; focused?: boolean; quoting?: boolean; preview?: boolean; onReply?: (replyId?: string) => void; safety: Safety
}) {
  const S = useDirectoryStyles()
  const colors = useColors()
  const [full, setFull] = useState(false)
  const long = (focused || preview) && (reply.content.length > 95 || reply.content.split("\n").length > 4)
  return <View style={[S.panel, { borderColor: colors.border, borderWidth: 1, backgroundColor: colors.card }, focused && { borderLeftWidth: 3, borderLeftColor: colors.orbit }]}>
    {focused && <View style={[S.row, { flexWrap: "wrap" }]}>
      <Text accessibilityRole="header" style={S.emphasis}>{quoting ? "你选择的回复" : "消息中的回复"}</Text>
      {onReply && <Action label="回复原帖" onPress={() => onReply()} />}
    </View>}
    <View style={[S.row, { gap: 4, marginVertical: -8 }]}>
      <Text numberOfLines={2} style={[S.meta, { flex: 1 }]}>{reply.isMine ? "我" : reply.authorLabel}{reply.isPostAuthor ? " · 楼主" : ""}
        {reply.status !== "visible" ? " · " + statusLabel(reply.status) : ""}</Text>
      {!onReply && safety.login && reply.status === "visible" &&
        <Pressable accessibilityRole="button" accessibilityLabel="登录后引用回复"
          onPress={() => safety.login?.(safety.postId, reply.id)} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={[S.meta, { color: colors.orbit }]}>登录后引用回复</Text>
        </Pressable>}
      {onReply && reply.status === "visible" && <Pressable accessibilityRole="button" accessibilityLabel="引用回复"
        testID={"quote-" + reply.id} onPress={() => onReply(reply.id)}
        style={({ pressed }) => ({ minHeight: 44, minWidth: 44, justifyContent: "center", opacity: pressed ? 0.55 : 1 })}>
        <Text style={[S.meta, { color: colors.orbit }]}>引用回复</Text>
      </Pressable>}
      <ForumSafety {...safety} replyId={reply.id} mine={reply.isMine} />
    </View>
    {reply.parent && <Text style={S.meta} numberOfLines={2}>回复「{reply.parent.excerpt}」</Text>}
    <Text style={S.text} numberOfLines={long && !full ? 4 : undefined}>{reply.content}</Text>
    {long && <Action label={full ? "收起这条回复" : "展开这条回复"} aria-expanded={full}
      accessibilityState={{ expanded: full }} onPress={() => setFull(value => !value)} />}
  </View>
}

export function ForumDiscussion({ owner, item, login, changed, denied, interrupted, recovered, update, inCompany, drafts, initial, replyId, quoting, expanded, onToggle, beforeOpen, measure, reveal, returnEditor }: {
  owner?: string; item: ForumPost; login?: Safety["login"]; quoting?: boolean
  changed: Safety["changed"]; denied: Safety["denied"]
  interrupted: ForumInterruption; recovered: boolean
  update: (result: Pick<ForumPost, "usefulCount" | "isUseful">) => void
  inCompany: boolean; drafts: ForumDrafts; initial?: Discussion; replyId?: string
  expanded?: boolean; onToggle: (open: boolean) => void
  beforeOpen: () => void; measure: (y: number) => void
  reveal: RevealForumField; returnEditor?: string
}) {
  const S = useDirectoryStyles()
  const colors = useColors()
  const [open, setOpen] = useState(() => expanded ?? (!!initial || drafts.has(draftKey({ post: item.id, company: item.companyId }))))
  const request = useRef(0)
  const pending = useRef(false)
  const voteLock = useRef(false)
  const body = useRef<TextInput>(null)
  const controls = useRef<ReplyControls>(null)
  const safety = { owner, postId: item.id, login, changed, denied }
  const target = useRef<View>(null)
  const positioned = useRef(false)
  const [replies, setReplies] = useState<ForumReply[] | undefined>(() => initial && combineReplies(initial, [], replyId))
  const [summary, setSummary] = useState<Pick<ForumPost, "replyCount" | "latestReply">>(item)
  const [fullPost, setFullPost] = useState(false)
  const [cursor, setCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [outcome, setOutcome] = useState<ForumOutcome>()
  const [failed, setFailed] = useState(false)
  const [voting, setVoting] = useState(false)
  const [voteError, setVoteError] = useState("")
  const visible = item.status === "visible"
  const onReply = visible && owner ? (id?: string) => controls.current?.quote(id) : undefined
  const focused = replyId && replies?.find(reply => reply.id === replyId && (reply.status === "visible" || reply.isMine))
  const others = replies?.filter(reply => reply.id !== replyId && (reply.status === "visible" || reply.isMine)) ?? []
  // In the feed, keep the first answer next to the question. A notification
  // already has its own highlighted answer directly above the editor.
  const lead = !replyId && !recovered && others[0]
  const canFold = (!!replyId || recovered) && (item.title.length > 42 || item.content.length > 60 ||
    item.title.split("\n").length > 3 || item.content.split("\n").length > 3)

  useEffect(() => {
    if (!initial) return
    request.current++
    pending.current = false
    setReplies(combineReplies(initial, [], replyId))
    setCursor(initial.nextCursor)
    setSummary(initial.post)
    setFailed(false)
    setLoading(false)
  }, [initial, replyId])

  const load = useCallback(async (after?: string, refresh = false) => {
    if (pending.current && !refresh) return
    const current = ++request.current
    // A failed first-page refresh must not retry the previous page cursor.
    if (refresh) setCursor(null)
    pending.current = true
    setLoading(true)
    setFailed(false)
    try {
      const data = await forumThread(item.id, after, after ? undefined : replyId)
      if (request.current !== current) return
      if (data.post?.id !== item.id || data.post.companyId !== item.companyId || data.post.status !== "visible" ||
          !Array.isArray(data.replies) || !Array.isArray(data.myReplies) || (after && data.nextCursor === after)) {
        throw new Error("回复加载失败")
      }
      setReplies(list => combineReplies(data, after ? list : [], replyId))
      setCursor(data.nextCursor)
      setSummary({ replyCount: data.post.replyCount, latestReply: data.post.latestReply })
    } catch {
      if (request.current === current) setFailed(true)
    } finally {
      if (request.current === current) {
        pending.current = false
        setLoading(false)
      }
    }
  }, [item.id, item.companyId, replyId])

  useEffect(() => {
    if (open && !initial && visible && !replies && !failed) void load()
  }, [open, initial, visible, replies, failed, load])

  async function vote() {
    if (voteLock.current) return
    if (login) return login(item.id)
    if (!owner) return
    voteLock.current = true
    setVoting(true)
    setVoteError("")
    try {
      const { isUseful, usefulCount } = await votePost(item.id, !item.isUseful, owner)
      if (isUseful !== !item.isUseful || !Number.isInteger(usefulCount) || usefulCount < 0) {
        throw new Error("赞同未保存，请重试")
      }
      update({ isUseful, usefulCount })
    } catch (cause) {
      if (cause instanceof SessionChangedError && denied(cause)) return
      setVoteError(cause instanceof Error ? cause.message : "赞同未保存，请重试")
    }
    finally { voteLock.current = false; setVoting(false) }
  }

  function toggle() {
    if (open) {
      body.current?.blur()
      setOutcome(undefined)
    }
    onToggle(!open)
    setOpen(!open)
  }

  const composer = login ? <Action label="登录后回复" onPress={() => login(item.id)} />
    : owner && <ForumComposer owner={owner} interrupted={interrupted} drafts={drafts} post={item.id} company={item.companyId}
      reveal={reveal} input={body} initialQuote={quoting ? replyId : undefined} controls={controls} replies={replies} returnEditor={open ? returnEditor : undefined}
      begin={() => setOutcome(undefined)} published={status => {
        setOutcome(status)
        void load(undefined, true)
      }} />

  return <View onLayout={event => measure(event.nativeEvent.layout.y)}
    style={{ gap: 5, paddingTop: 12, paddingBottom: 5, paddingHorizontal: 16, marginHorizontal: -16,
      backgroundColor: colors.surface, borderBottomColor: colors.borderSoft, borderBottomWidth: 1 }}>
    <View style={S.row}>
      {/* Keep the source thread or personal feed in its own tab for Back. */}
      <Link push asChild href={inCompany ? `/company/${item.companyId}` :
        { pathname: "/company/[id]/community", params: { id: item.companyId, name: item.companyName } }}>
        <Pressable accessibilityRole="link" accessibilityLabel={inCompany ? "公司档案 ›" : item.companyName + " ›"}
          accessibilityHint={inCompany ? "查看公司档案" : "打开公司社区"}
          style={{ flex: 1, minWidth: 44, minHeight: 44, justifyContent: "center" }} onPress={() => beforeOpen()}>
          {({ pressed }) => <View style={[S.row, { justifyContent: "flex-start", opacity: pressed ? 0.65 : 1 }]}>
            <View style={{ overflow: "hidden", borderRadius: 18, borderWidth: 1, borderColor: colors.border }}>
              <CompanyMark id={item.companyId} name={item.companyName} size={34} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={2} style={[S.emphasis, { fontSize: 15, lineHeight: 22, fontWeight: "600" }]}>{inCompany ? "公司档案 ›" : item.companyName}</Text>
              <Text numberOfLines={1} style={S.meta}>{item.isMine ? "我" : item.authorLabel} · {elapsed(item.createdAt)}</Text>
            </View>
          </View>}
        </Pressable>
      </Link>
      <Text style={[S.meta, { maxWidth: "40%", textAlign: "right", color: colors.orbit }]}># {categories[item.category]}</Text>
    </View>
    <Pressable accessibilityRole="button" aria-expanded={canFold ? fullPost : open} accessibilityState={{ expanded: canFold ? fullPost : open }} style={{ gap: 3 }}
      onPress={canFold ? () => setFullPost(full => !full) : toggle}>
      <Text style={[S.name, { fontSize: 17, lineHeight: 25, fontWeight: "600" }]} numberOfLines={canFold && !fullPost ? 3 : undefined}>
        {item.title.startsWith("【示例】") ? <><Text style={S.meta}>【示例】</Text>{item.title.slice(4)}</> : item.title}
      </Text>
      <Text style={S.text} numberOfLines={canFold ? fullPost ? undefined : 3 : open ? undefined : 4}>{item.content}</Text>
      {canFold && <Text style={S.emphasis}>{fullPost ? "收起全文" : "展开全文"}</Text>}
    </Pressable>
    {item.hasPhoto && <ForumPhoto key={item.id} id={item.id} />}
    {visible && !open && !!summary.latestReply && <Pressable accessibilityRole="button" onPress={toggle}
      style={{ minHeight: 44, justifyContent: "center", borderLeftWidth: 2, borderLeftColor: colors.border, paddingLeft: 10, paddingVertical: 4, marginTop: 3 }}>
      <Text style={[S.text, { fontSize: 14, lineHeight: 21, color: colors.muted }]} numberOfLines={2}>
        <Text style={{ color: colors.orbit, fontWeight: "500" }}>最新回复  </Text>{summary.latestReply}
      </Text>
    </Pressable>}
    <View style={[S.row, { flexWrap: "wrap", gap: 4 }]}>
      {visible ? <>
        <Pressable accessibilityRole="button" aria-expanded={open} accessibilityState={{ expanded: open }} onPress={toggle}
          style={({ pressed }) => [S.row, { minHeight: 44, gap: 6, opacity: pressed ? 0.6 : 1 }]}>
          {open ? <ChevronDown size={16} color={colors.orbit} /> : <MessageSquareText size={16} color={colors.muted} />}
          <Text style={S.meta}>{open ? "收起讨论" : owner && drafts.has(draftKey({ company: item.companyId, post: item.id }))
            ? "继续写回复" : summary.replyCount + " 条回复"}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={(item.isUseful ? "取消赞同" : "赞同") + "，" + item.usefulCount + " 人"}
          aria-pressed={item.isUseful} accessibilityState={{ selected: item.isUseful }} disabled={voting} onPress={vote}
          style={({ pressed }) => [S.row, { minHeight: 44, minWidth: 52, gap: 5, opacity: pressed || voting ? 0.6 : 1 }]}>
          <ArrowBigUp size={16} fill={item.isUseful ? colors.orbit : "none"} color={item.isUseful ? colors.orbit : colors.muted} />
          <Text style={item.isUseful ? [S.emphasis, { color: colors.orbit }] : S.meta}>{item.isUseful ? "已赞" : "赞同"} · {item.usefulCount}</Text>
        </Pressable>
        <ShareDiscussion id={item.id} />
      </> : <Text style={S.emphasis}>{statusLabel(item.status)}</Text>}
      {(visible || item.isMine) && <ForumSafety {...safety} mine={item.isMine} />}
    </View>
    {!!voteError && <Text accessibilityRole="alert" style={S.error}>{voteError}</Text>}
    {replyId && open && replies && (focused
      ? <View ref={target} collapsable={false} onLayout={() => {
          if (positioned.current) return
          positioned.current = true
          const key = draftKey({ company: item.companyId, post: item.id })
          if (!recovered && returnEditor !== key && !body.current?.isFocused()) reveal(target.current, undefined, 42)
        }}>
          <ReplyPanel focused quoting={quoting} reply={focused} safety={safety} onReply={onReply} />
        </View>
      : <Text accessibilityLiveRegion="polite" style={S.text}>{quoting ? "选择的回复" : "消息中的回复"}已删除或暂不可见。</Text>)}
    {visible && (open || replies || failed || loading) && <View style={{ display: open ? "flex" : "none", gap: 12, paddingBottom: 15 }}>
      {open && outcome && <ForumReceipt status={outcome} reply reveal={reveal} />}
      {lead && <ReplyPanel key={lead.id} preview reply={lead} safety={safety} onReply={onReply} />}
      {composer}
      {others.slice(lead ? 1 : 0).map(reply => <ReplyPanel key={reply.id} reply={reply} safety={safety} onReply={onReply} />)}
      {loading ? <ActivityIndicator /> : (failed || cursor) && <Action label={failed ? "重新加载回复" : "更多回复"}
        onPress={() => void load(cursor ?? undefined)} />}
    </View>}
  </View>
}
