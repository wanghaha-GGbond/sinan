import { useEffect, useRef, useState } from "react"
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Ban, Check, Ellipsis, Flag, Trash2, X } from "lucide-react-native"
import { blockForumAuthor, deleteForumContent, reportForum, SessionChangedError } from "../lib/api"
import { useColors } from "./Appearance"
import { Action, useDirectoryStyles } from "./DirectoryUI"

const reasons = { privacy: "泄露隐私", attack: "人身攻击", spam: "广告或垃圾内容", other: "其他问题" }
type Reason = keyof typeof reasons
type Step = "choose" | "report" | "received" | "block" | "delete"
export type ForumChange = { postId: string; replyId?: string; owner: string; kind: "blocked" | "deleted" | "unblocked" }
type Props = {
  postId: string
  replyId?: string
  mine: boolean
  owner?: string
  login?: (postId: string) => void
  changed: (event: ForumChange) => void
  denied: (cause: unknown) => boolean
}

export function ForumSafety(props: Props) {
  const colors = useColors()
  const [open, setOpen] = useState(false)
  const label = props.replyId ? "回复操作" : "帖子操作"
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
      testID={(props.replyId ? "reply-menu-" : "post-menu-") + (props.replyId || props.postId)}
      onPress={() => setOpen(true)} style={({ pressed }) => [styles.icon, pressed && styles.pressed]}>
      <Ellipsis size={19} color={colors.muted} accessible={false} />
    </Pressable>
    {open && <Sheet {...props} close={() => setOpen(false)} />}
  </>
}

function Sheet({ postId, replyId, mine, owner, login, changed, denied, close }: Props & { close: () => void }) {
  const colors = useColors()
  const S = useDirectoryStyles()
  const { top, bottom } = useSafeAreaInsets()
  const [step, setStep] = useState<Step>("choose")
  const [reason, setReason] = useState<Reason>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const lock = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const target = replyId ? "回复" : "帖子"
  const dismiss = () => { if (!lock.current) close() }
  const heading = step === "received" ? "已收到举报" : step === "report" ? "举报" + target :
    step === "block" ? "屏蔽这位作者？" : step === "delete" ? "删除这条" + target + "？" : target + "操作"

  async function submit() {
    if (lock.current || !owner) return
    lock.current = true
    setBusy(true)
    setError("")
    try {
      if (step === "report" && reason && !mine) {
        await reportForum(postId, reason, owner, replyId)
        if (mounted.current) setStep("received")
      } else if ((step === "block" && !mine) || (step === "delete" && mine)) {
        const block = step === "block"
        if (block) await blockForumAuthor(postId, owner, replyId)
        else await deleteForumContent(postId, owner, replyId)
        if (mounted.current) {
          close()
          changed({ kind: block ? "blocked" : "deleted", owner, postId, replyId })
        }
      }
    } catch (cause) {
      if (!mounted.current || (cause instanceof SessionChangedError && denied(cause))) return
      setError(cause instanceof Error ? cause.message : "操作暂未完成，请重试")
    } finally {
      lock.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return <Modal visible transparent animationType="fade" onRequestClose={dismiss}>
    <View style={[styles.veil, { paddingTop: top + 12 }]}>
      <Pressable accessible={false} onPress={dismiss} style={StyleSheet.absoluteFill} />
      <View accessibilityViewIsModal onAccessibilityEscape={dismiss}
        style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: bottom + 14 }]}>
        <View style={S.row}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[S.name, styles.grow]}>{heading}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="关闭操作" disabled={busy} onPress={dismiss} style={styles.icon}>
            <X color={colors.muted} size={20} accessible={false} />
          </Pressable>
        </View>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }}>
          {!owner ? <Action active label="登录后举报或屏蔽" onPress={() => { close(); login?.(postId) }} />
            : step === "choose" || step === "received" ? <>
              {step === "received" && <Text style={S.text}>我们会审核这条{target}。举报不会向作者公开你的身份。</Text>}
              {mine ? <Pressable style={styles.row} accessibilityRole="button" onPress={() => setStep("delete")}>
                <Trash2 color={colors.danger} size={18} accessible={false} />
                <Text style={[S.text, { color: colors.danger }]}>删除{target}</Text>
              </Pressable> : <>
                {step === "choose" && <Pressable style={styles.row} accessibilityRole="button" onPress={() => setStep("report")}>
                  <Flag color={colors.ink} size={18} accessible={false} />
                  <Text style={S.text}>举报{target}</Text>
                </Pressable>}
                <Pressable style={styles.row} accessibilityRole="button" onPress={() => setStep("block")}>
                  <Ban color={colors.danger} size={18} accessible={false} />
                  <Text style={[S.text, { color: colors.danger }]}>屏蔽作者</Text>
                </Pressable>
              </>}
            </> : <>
              {step === "report" ? <View accessibilityRole="radiogroup" accessibilityLabel="举报原因">
                {(Object.keys(reasons) as Reason[]).map(key => <Pressable key={key} accessibilityRole="radio"
                  accessibilityState={{ checked: key === reason }} aria-checked={key === reason} disabled={busy}
                  style={styles.row} onPress={() => { setReason(key); setError("") }}>
                  <Text style={[S.text, styles.grow, key === reason && { color: colors.orbit }]}>{reasons[key]}</Text>
                  {key === reason && <Check accessible={false} color={colors.orbit} size={18} />}
                </Pressable>)}
              </View> : <Text style={S.text}>{step === "block"
                ? "此账号将不再看到这位作者的帖子、回复和评价。"
                : "删除后无法恢复，请确认这条" + target + "不再需要。"}</Text>}
              {!!error && <Text accessibilityRole="alert" style={S.error}>{error}</Text>}
              <View style={S.row}>
                <Action label="取消" disabled={busy} onPress={dismiss} />
                <Action wide active label={busy ? "处理中…" : step === "report" ? "提交举报" : step === "block" ? "确认屏蔽" : "确认删除"}
                  disabled={busy || (step === "report" && !reason)} onPress={submit} />
              </View>
            </>}
        </ScrollView>
      </View>
    </View>
  </Modal>
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.55 },
  veil: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.58)" },
  sheet: { alignSelf: "center", maxWidth: 680, width: "100%", maxHeight: "100%", paddingHorizontal: 18,
    paddingTop: 8, borderTopLeftRadius: 22, borderTopRightRadius: 22, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
})
