import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, Keyboard, Platform, Text, type TextInput, View } from "react-native"
import { router, useFocusEffect } from "expo-router"
import { MessageCircle } from "lucide-react-native"
import {
  ApiError, SessionChangedError, onAccountChange, onExternalSessionChange, commentOnReview, getSession, manageComment, readComments,
  type CommentAction, type CommentKind, type ReviewComment,
} from "../lib/api"
import { newRequestId } from "../lib/requestId"
import { feedback } from "../lib/haptics"
import { authReturnParams } from "../lib/navigation"
import { useColors } from "./Appearance"
import { Action, useDirectoryStyles } from "./DirectoryUI"
import { SolidInput } from "./SolidInput"

const reasons = { privacy: "泄露隐私", attack: "攻击或骚扰", spam: "垃圾广告", other: "其他" } as const
const labels = { question: "提问", supplement: "补充经历" } as const
const statuses = { pending_review: "审核中", rejected: "未通过", hidden: "已隐藏", visible: "", limited_visible: "部分公开" }
type Props = { reveal: (target?: View | null) => void; setDetailsHidden: (value: boolean) => void; id: string; companyId: string; open: boolean; onSessionChange: () => void }
type Page = Awaited<ReturnType<typeof readComments>> & { owner?: string }

// Only a verified viewer can reopen this short-lived, in-memory draft. Never
// send the draft text to navigation, analytics or device storage.
type Draft = {
  companyId: string; owner: string; kind: CommentKind; value: string
  attempt?: { requestId: string; sending: boolean }
}
const drafts = new Map<string, { draft: Draft; until: number; timer: ReturnType<typeof setTimeout> }>()
function discard(id: string) {
  clearTimeout(drafts.get(id)?.timer)
  drafts.delete(id)
}
function clearDrafts() {
  for (const id of drafts.keys()) discard(id)
}
onAccountChange(clearDrafts)
onExternalSessionChange(clearDrafts)
function remember(id: string, draft: Draft) {
  discard(id)
  if (!draft.value.trim()) return
  const oldest = drafts.keys().next().value
  if (oldest && drafts.size >= 4) discard(oldest)
  const delay = 15 * 60_000
  drafts.set(id, { draft, until: Date.now() + delay, timer: setTimeout(() => discard(id), delay) })
}

export function ReviewComments(props: Props) {
  const S = useDirectoryStyles()
  const [expanded, setExpanded] = useState(props.open)
  if (expanded) return <Thread {...props} />
  return <View style={S.row}>
    <Action wide label="查看评论" onPress={() => setExpanded(true)} />
  </View>
}

// The parent unmounts this view on blur or account change. Do not persist
// review text, pending rows or the current owner's identity in navigation.
function Thread({ id, companyId, onSessionChange, setDetailsHidden, reveal }: Props) {
  const S = useDirectoryStyles()
  const c = useColors()
  const [page, setPage] = useState<Page>()
  const [draft, setDraft] = useState("")
  const [writing, setWriting] = useState(false)
  const [kind, setKind] = useState<CommentKind>("supplement")
  const [choice, setChoice] = useState<{ id: string; action: "delete" | "report" | "block" }>()
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [undo, setUndo] = useState<{ id: string; owner: string }>()
  const editor = useRef<View>(null)
  const input = useRef<TextInput>(null)
  const current = useRef<Draft | undefined>(undefined)
  const firstRead = useRef(true)
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (!writing || !focused) return
    const viewport = Platform.OS === "web" ? window.visualViewport : null
    const show = () => reveal(editor.current)
    const keyboard = Platform.OS !== "web" ? Keyboard.addListener("keyboardDidShow", show) : null
    const frame = requestAnimationFrame(show)
    viewport?.addEventListener("resize", show)
    return () => {
      cancelAnimationFrame(frame)
      keyboard?.remove()
      viewport?.removeEventListener("resize", show)
    }
  }, [writing, focused, reveal])

  const lock = useRef(false)
  const revision = useRef(0)
  const text = draft.trim()
  const login = () => router.push({ pathname: "/login", params: authReturnParams(
    "/company/" + companyId + "/reviews/" + id + "?focus=discussion",
  ) })

  const run = useCallback(async (work: (live: () => boolean) => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    const rev = ++revision.current
    const live = () => revision.current === rev
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await work(live)
    } catch (reason) {
      if (!live()) return
      if (reason instanceof SessionChangedError || (reason instanceof ApiError && [401, 409].includes(reason.status))) {
        discard(id)
        onSessionChange()
      } else if (reason instanceof ApiError && [403, 404].includes(reason.status)) {
        setPage(undefined)
        setError("这条评价或评论已不可用，请刷新。")
      } else if (reason instanceof ApiError && reason.status === 422) {
        setError("原提交已变化，请刷新评论核对。草稿仍在，修改后可重新提交。")
      } else if (reason instanceof ApiError && reason.status === 429) {
        setError("操作频繁，请稍后重试。")
      } else if (reason instanceof ApiError && reason.status === 400) {
        setError("请检查评论，移除个人信息和攻击性表达。")
      } else setError("无法确认结果，请刷新查看后再试。")
    } finally {
      if (live()) { setBusy(false); lock.current = false }
    }
  }, [id, onSessionChange])

  const confirm = useCallback((saved: Draft, row: ReviewComment) => {
    if (drafts.get(id)?.draft === saved) discard(id)
    current.current = undefined
    setWriting(false)
    setDraft("")
    setNotice(row.status === "pending_review" ? "评论已提交，等待审核" :
      row.status === "visible" ? "评论已公开" : "评论已提交，" + statuses[row.status])
    feedback(row.status === "hidden" || row.status === "rejected" ? "warning" : "success")
  }, [id])

  const load = useCallback((previous?: Page) => run(async live => {
    const owner = (await getSession())?.id
    if (!live()) return
    if ((previous && previous.owner !== owner) || (current.current && current.current.owner !== owner)) throw new SessionChangedError("changed")
    const result = await readComments(id, companyId, owner, previous?.nextCursor ?? undefined)
    if (!live()) return
    const merged = new Map(previous?.publicDiscussions.map(row => [row.id, row]))
    for (const row of result.publicDiscussions) merged.set(row.id, row)
    setDetailsHidden(false)
    const next = { ...result, owner, publicDiscussions: [...merged.values()] }
    setPage(next)
    setChoice(undefined)
    if (firstRead.current) {
      firstRead.current = false
      const saved = drafts.get(id)
      if (saved && saved.draft.owner === owner && saved.draft.companyId === companyId && saved.until > Date.now()) {
        current.current = saved.draft
        setKind(saved.draft.kind)
        setDraft(saved.draft.value)
      } else if (saved) discard(id)
      requestAnimationFrame(() => { if (live()) reveal() })
    }
  }), [id, companyId, run, setDetailsHidden, reveal])
  useFocusEffect(useCallback(() => {
    void load()
    return () => { revision.current++; lock.current = false }
  }, [load]))

  function edit(value: string, type = kind) {
    if (!page?.owner || lock.current) return
    const prior = current.current
    const saved: Draft = { value, kind: type, owner: page.owner, companyId,
      attempt: prior && prior.kind === type && prior.value.trim() === value.trim() ? prior.attempt : undefined }
    current.current = saved
    remember(id, saved)
    setKind(type)
    setDraft(value)
    setError("")
    setNotice("")
  }

  function submit() {
    const owner = page?.owner
    const saved = current.current
    if (!owner || !page || !saved || saved.owner !== owner || text.length < 5 || text.length > 300 || lock.current) return
    Keyboard.dismiss()
    void run(async live => {
      if (saved.attempt?.sending) {
        setNotice("正在提交，请稍后刷新评论")
        return
      }
      // Reuse the exact operation across timeouts, account verification
      // failures and navigation. Equal text in a different draft is not a receipt.
      const attempt = saved.attempt ?? { requestId: newRequestId(), sending: false }
      attempt.sending = true
      saved.attempt = attempt
      remember(id, saved)
      try {
        const { discussion } = await commentOnReview(id, owner, {
          companyId, content: saved.value.trim(), type: saved.kind,
        }, attempt.requestId)
        if (drafts.get(id)?.draft === saved) discard(id)
        if (!live()) return
        const other = (row: ReviewComment) => row.id !== discussion.id
        const mine = page.myDiscussions.filter(other)
        const visible = page.publicDiscussions.filter(other)
        if (discussion.status === "visible" || discussion.status === "limited_visible") visible.unshift(discussion)
        else mine.unshift(discussion)
        setPage({ ...page, myDiscussions: mine, publicDiscussions: visible })
        confirm(saved, discussion)
      } catch (cause) {
        if (live()) feedback("error")
        throw cause
      } finally {
        attempt.sending = false
      }
    })
  }

  function act(rowId: string, action: CommentAction) {
    const owner = page?.owner ?? undo?.owner
    if (!owner || (!page && action.action !== "block")) return
    void run(async live => {
      await manageComment(rowId, owner, action)
      if (!live()) return
      setChoice(undefined)
      if (action.action === "delete") {
        if (!page) return
        const keep = (row: ReviewComment) => row.id !== rowId
        setPage({ ...page, myDiscussions: page.myDiscussions.filter(keep), publicDiscussions: page.publicDiscussions.filter(keep) })
        setNotice("评论已删除")
      } else if (action.action === "report") {
        setNotice("举报已提交，等待审核")
      } else {
        // A block can hide more than this single comment. Never try to match
        // anonymous labels or carry the old rows across a change of visibility.
        setUndo(action.blocked ? { id: rowId, owner } : undefined)
        setDetailsHidden(action.blocked)
        setPage(undefined)
        setNotice(action.blocked ? "已屏蔽这位作者" : "已取消屏蔽")
        const updated = await readComments(id, companyId, owner)
        if (live()) { setPage({ ...updated, owner }); setDetailsHidden(false) }
      }
    })
  }

  function comment(row: ReviewComment) {
    const open = choice?.id === row.id ? choice.action : undefined
    const choose = (action: NonNullable<typeof choice>["action"]) => setChoice({ id: row.id, action })
    return <View key={row.id} style={[S.panel, { padding: 12, gap: 7 }]}>
      <Text style={S.meta}>{[row.isMine ? "我" : "匿名用户", row.type === "question" ? "提问" : "补充经历",
        statuses[row.status], new Date(row.createdAt).toLocaleDateString("zh-CN")].filter(Boolean).join(" · ")}</Text>
      <Text style={S.text}>{row.content ?? "正文已隐藏"}</Text>
      {open && <Text style={S.action}>{open === "delete" ? "删除后无法恢复，确认删除？" :
        open === "block" ? "屏蔽后将隐藏这位作者的内容。" : "选择举报原因，提交给审核员"}</Text>}
      <View style={[S.row, { flexWrap: "wrap", justifyContent: "flex-start" }]}>
        {!page?.owner ? <Action disabled={busy} label="登录后举报或屏蔽" onPress={login} /> : open ? <>
          {open === "report" ? (Object.keys(reasons) as Array<keyof typeof reasons>).map(reason =>
            <Action disabled={busy} key={reason} label={reasons[reason]} onPress={() => act(row.id, { action: "report", reason })} />)
            : open === "delete" ? <Action disabled={busy} label="确认删除" onPress={() => act(row.id, { action: "delete" })} />
            : <Action disabled={busy} label="确认屏蔽" onPress={() => act(row.id, { action: "block", blocked: true })} />}
          <Action label="取消" disabled={busy} onPress={() => setChoice(undefined)} />
        </> : row.isMine ? <Action disabled={busy} label="删除评论" onPress={() => choose("delete")} />
        : <>
          <Action disabled={busy} label="举报评论" onPress={() => choose("report")} />
          {row.blockable && <Action disabled={busy} label="屏蔽作者" onPress={() => choose("block")} />}
        </>}
      </View>
    </View>
  }
  return <View style={S.card}>
    <View style={S.row}>
      <MessageCircle size={18} color={c.orbit} />
      <Text accessibilityRole="header" style={[S.name, { flex: 1 }]}>评价评论</Text>
      <Action label="刷新评论" disabled={busy} onPress={() => void load()} />
    </View>
    {!!error && <Text role="alert" style={S.error}>{error}</Text>}
    {!!notice && <Text accessibilityLiveRegion="polite" role="status" style={S.emphasis}>{notice}</Text>}
    {!!undo && <Action label="撤销屏蔽" disabled={busy} onPress={() => act(undo.id, { action: "block", blocked: false })} />}
    {busy && <ActivityIndicator accessibilityLabel="正在处理评论" />}
    {page && <>
      {writing && page.owner ? <>
        <View ref={editor} collapsable={false} style={S.row}>
          {(Object.keys(labels) as CommentKind[]).map(key => <Action key={key} wide label={labels[key]} active={kind === key}
            accessibilityState={{ selected: kind === key }} disabled={busy} onPress={() => edit(draft, key)} />)}
        </View>
        <SolidInput ref={input} multiline autoFocus onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} editable={!busy} maxLength={300} accessibilityLabel="评论内容" autoCorrect={false}
          value={draft} onChangeText={value => edit(value)} style={{ height: 100, fontSize: 16, textAlignVertical: "top" }}
          placeholder={kind === "question" ? "有什么想进一步了解？" : "补充你亲身经历的情况"} />
        <Text style={S.meta}>匿名展示，审核后公开。请隐去姓名和联系方式。</Text>
        <View style={S.row}>
          <Action label="收起" disabled={busy} onPress={() => {
            input.current?.blur()
            Keyboard.dismiss()
            setWriting(false)
          }} />
          <Action wide active label="提交评论" disabled={busy || text.length < 5} onPress={submit} />
        </View>
        <Text style={S.meta}>至少 5 字 · {text.length}/300</Text>
      </> : <Action label={!page.owner ? "登录后写评论" : draft ? "继续写评论" : "写评论"} active disabled={busy}
        onPress={() => page.owner ? setWriting(true) : login()} />}
      {!!text && <Text style={S.meta}>草稿仅在本次打开的应用中暂存 15 分钟，退出账号后清除。</Text>}
      {!!page.myDiscussions.length && <Text style={S.meta}>我的提交 · 仅自己可见</Text>}
      {page.myDiscussions.map(comment)}
      <Text style={S.meta}>{page.publicDiscussions.length ? "公开评论 · 最新" : "还没有公开评论"}</Text>
      {page.publicDiscussions.map(comment)}
      {!!page.nextCursor && <Action label="加载更多评论" disabled={busy} onPress={() => void load(page)} />}
    </>}
  </View>
}
