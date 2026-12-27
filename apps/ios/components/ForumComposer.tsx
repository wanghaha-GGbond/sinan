import { comparisonStarter, type ComparisonKey } from "@sinan/shared/company-comparison"
import { conversationTopic } from "@sinan/shared/forum-discovery"
import { PhotoPicker } from "./PhotoPicker"
import { useEffect, useRef, useState, type RefObject } from "react"
import { AccessibilityInfo, Keyboard, Platform, Pressable, Text, TextInput, useWindowDimensions, View } from "react-native"
import { uuid } from "expo-modules-core"
import { Action, useDirectoryStyles } from "./DirectoryUI"
import { useColors } from "./Appearance"
import { categories, forumWrite, SessionChangedError, SessionVerificationError } from "../lib/api"
import { draftKey, type ForumDraft, type ForumDrafts, type ForumInterruption } from "../lib/forumRecovery"

export type { ForumDrafts } from "../lib/forumRecovery"
export type RevealForumField = (node: View | null, editor?: string, margin?: number) => void
const empty: ForumDraft = { title: "", category: "experience", content: "" }

// A retry with the same request id returns the current moderation outcome.
const outcomes = {
  pending_review: "已提交，审核通过后公开。",
  visible: "已公开。",
  rejected: "未通过审核，未公开。",
  hidden: "已隐藏，当前不公开。",
}
export type ForumOutcome = keyof typeof outcomes
function isOutcome(value: unknown): value is ForumOutcome {
  return typeof value === "string" && Object.hasOwn(outcomes, value)
}

export function ForumReceipt({ status, reply, reveal }: {
  status: ForumOutcome; reply?: boolean; reveal: RevealForumField
}) {
  const S = useDirectoryStyles()
  const receipt = useRef<View>(null)
  const shown = useRef(false)
  const message = (reply ? "回复" : "讨论") + outcomes[status] + (reply ? "" : "可在「我的帖子」中查看。")
  return <View ref={receipt} collapsable={false} onLayout={() => {
    if (shown.current) return
    shown.current = true
    reveal(receipt.current, undefined, reply ? 28 : 72)
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(message)
  }}>
    <Text role="status" accessibilityLiveRegion="polite" style={S.emphasis}>{message}</Text>
  </View>
}

export function ForumComposer({ owner, post, company, topic, ask, drafts, interrupted, published, begin, reveal, returnEditor, input }: {
  owner: string; interrupted: ForumInterruption
  post?: string; topic?: number; ask?: ComparisonKey; company: string; drafts: ForumDrafts; published: (status: ForumOutcome) => void; begin?: () => void
  reveal: RevealForumField; returnEditor?: string; input?: RefObject<TextInput | null>
}) {
  const S = useDirectoryStyles()
  const colors = useColors()
  const key = draftKey({ company, post })
  const heading = useRef<View>(null)
  const editor = useRef<View>(null)
  const ownInput = useRef<TextInput>(null)
  const body = input ?? ownInput
  const [field, setField] = useState<"title" | "body">()
  const { height } = useWindowDimensions()
  const [available, setAvailable] = useState(height)
  const short = Math.min(field ? available : height, height) < 420
  const restored = useRef(false)
  const [draft, setDraft] = useState<ForumDraft>(() => {
    const saved = drafts.get(key)
    if (saved) return saved
    if (topic === undefined) return post ? empty : comparisonStarter(ask) ?? empty
    const { title, category } = conversationTopic(topic)
    return { ...empty, title, category }
  })
  const { title, category, content } = draft
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const lock = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const limit = post ? 1000 : 3000
  const hint = !post && title.trim().length < 4 ? "标题至少 4 个字"
    : content.trim().length < (post ? 2 : 10) ? post ? "回复至少 2 个字" : "正文至少 10 个字" : ""

  useEffect(() => {
    if (field || restored.current || returnEditor !== key || !drafts.has(key)) return
    restored.current = true
    // Reveal the verified draft without opening the keyboard on Back.
    const frame = requestAnimationFrame(() => reveal(editor.current, key, 36))
    return () => cancelAnimationFrame(frame)
  }, [field, returnEditor, key, drafts, reveal])

  useEffect(() => {
    if (!field) return
    const show = () => reveal(field === "title" ? heading.current : editor.current, key)
    const viewport = Platform.OS === "web" ? window.visualViewport : null
    const resize = () => {
      const keyboard = Platform.OS === "web" ? undefined : Keyboard.metrics()
      setAvailable(viewport?.height ?? (keyboard ? keyboard.screenY : height))
      show()
    }
    const frame = requestAnimationFrame(resize)
    viewport?.addEventListener("resize", resize)
    const keyboard = Platform.OS !== "web" ? Keyboard.addListener("keyboardDidShow", resize) : null
    return () => {
      cancelAnimationFrame(frame)
      keyboard?.remove()
      viewport?.removeEventListener("resize", resize)
    }
  }, [field, height, key, reveal])

  function edit(patch: Partial<ForumDraft>) {
    if (!title && !content) begin?.()
    const next = { ...draft, ...patch, requestId: undefined }
    if (next.photo || next.title || next.content || (!post && next.category !== empty.category)) drafts.set(key, next)
    else drafts.delete(key)
    setDraft(next)
    setError("")
  }

  async function submit() {
    if (lock.current || hint) return
    lock.current = true
    setBusy(true)
    setError("")
    let requestId = draft.requestId
    try {
      requestId ||= uuid.v4()
      const sending = { ...draft, requestId }
      drafts.set(key, sending)
      setDraft(sending)
      const response = post
        ? await forumWrite(`posts/${post}/replies`, { content, requestId }, owner)
        : await forumWrite("posts", { companyId: company, category, title, content, requestId, ...(draft.photo ? { photo: draft.photo } : {}) }, owner)
      const result = (response as Record<string, { id?: string; status?: string }> | null)?.[post ? "reply" : "post"]
      if (typeof result?.id !== "string" || !result.id.trim() || !isOutcome(result.status)) {
        throw new Error("未能确认提交结果，请重试")
      }
      // A different tab can have reopened this editor and changed its draft.
      if (drafts.get(key)?.requestId !== requestId) return
      drafts.delete(key)
      if (!mounted.current) return
      setDraft(empty)
      published(result.status)
    } catch (cause) {
      if (!mounted.current) return
      if (cause instanceof SessionChangedError || cause instanceof SessionVerificationError) {
        if (requestId && drafts.get(key)?.requestId === requestId) {
          interrupted(cause instanceof SessionChangedError ? cause.reason : "verify", { company, post })
        }
        return
      }
      setError(cause instanceof Error ? cause.message : "未提交，请重试")
    }
    finally { lock.current = false; setBusy(false) }
  }
  return <View style={{ gap: 10 }}>
    {!post && <>
      <View style={[S.row, { flexWrap: "wrap", justifyContent: "flex-start" }]}>
        {(Object.keys(categories) as (keyof typeof categories)[]).map(key => <Action key={key}
          active={category === key} accessibilityState={{ selected: category === key }} disabled={busy}
          label={categories[key]} onPress={() => { if (key !== category) edit({ category: key }) }} />)}
      </View>
      <View ref={heading} collapsable={false}>
        <TextInput style={S.input} editable={!busy} accessibilityLabel="帖子标题" placeholder="标题" maxLength={100}
          placeholderTextColor={colors.muted} onFocus={() => setField("title")}
          onBlur={() => setField(value => value === "title" ? undefined : value)}
          returnKeyType="next" onSubmitEditing={() => body.current?.focus()}
          value={title} onChangeText={title => edit({ title })} />
      </View>
    </>}
    <View ref={editor} collapsable={false} style={{ gap: 6 }}>
      <View style={[S.row, { flexWrap: "wrap" }]}>
        <Text style={S.meta}>{post ? "匿名回复原帖" : "匿名发帖"} · 审核后公开</Text>
        <Text style={S.meta}>{content.length} / {limit}</Text>
      </View>
      <TextInput ref={body} multiline editable={!busy} maxLength={limit}
        style={[S.input, { height: short ? 78 : post ? 112 : 146, lineHeight: 22, textAlignVertical: "top" }]}
        accessibilityLabel={post ? "回复内容" : "帖子正文"} placeholder={post ? "写下对原帖的回复…" : "聊聊你的经历或想问的事…"}
        placeholderTextColor={colors.muted} onFocus={() => setField("body")} onBlur={() => setField(undefined)}
        value={content} onChangeText={content => edit({ content })} />
      {!post && <PhotoPicker value={draft.photo} change={photo => edit({ photo })} disabled={busy} />}
      {!!error && <Text accessibilityRole="alert" style={S.error}>{error}</Text>}
      <View style={S.row}>
        <View style={{ flex: 1 }}>
          {field ? <Pressable accessibilityRole="button" onPress={Keyboard.dismiss}
            style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={S.emphasis}>收起键盘</Text>
          </Pressable> : !busy && !error && <Text style={S.meta}>{hint || "尚未提交"}</Text>}
        </View>
        <View style={{ flex: 1 }}>
          <Action active label={busy ? "提交中…" : post ? "提交回复" : "发布讨论"} disabled={busy || !!hint} onPress={submit} />
        </View>
      </View>
      <Text style={S.meta}>{field && hint ? hint + "。" : ""}请隐去姓名和联系方式。</Text>
    </View>
  </View>
}
