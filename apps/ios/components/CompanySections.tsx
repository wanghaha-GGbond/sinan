import { useCallback, useRef, useState } from "react"
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { router, useFocusEffect, useLocalSearchParams } from "expo-router"
import { ArrowLeft, X } from "lucide-react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { Action } from "./DirectoryUI"
import { getCompanyPromises, moderatePromise, onAccountChange, onExternalSessionChange, type CommentAction } from "../lib/api"
import { authReturnParams } from "../lib/navigation"
import { PromiseEditor, type PromiseEditorHandle } from "./PromiseEditor"
import { themed, useColors } from "./Appearance"
import { Glass } from "./Glass"
import { SolidButton } from "./SolidButton"

const sections = ["概览", "评分", "评价", "社区", "同事圈", "承诺"] as const
type Section = typeof sections[number]

type Props = {
  id: string
  name: string
  active: "概览" | "评分" | "评价"
  disabled?: boolean
  overview?: () => void
  reviews?: () => void
  ratings?: () => void
  beforeLeave?: () => void
}

export function CompanySections({ id, name, active, disabled, overview, reviews, ratings, beforeLeave }: Props) {
  const S = useStyles()
  const { section } = useLocalSearchParams<{ section?: string }>()
  const [promises, setPromises] = useState<"list" | "edit" | null>(section === "promise" ? "edit" : null)
  function select(section: Section) {
    if (section === "承诺") return setPromises("list")
    if (section === "概览" && overview) return overview()
    if (section === "评价" && reviews) return reviews()
    if (section === "评分" && ratings) return ratings()
    beforeLeave?.()
    switch (section) {
      case "评分": return router.push({ pathname: "/company/[id]/ratings", params: { id } })
      case "社区": return router.push({ pathname: "/company/[id]/community", params: { id, name } })
      case "同事圈": return router.push({ pathname: "/company/[id]/colleagues", params: { id } })
      default: return router.push({ pathname: "/company/[id]", params: { id, section: section === "评价" ? "reviews" : "overview" } })
    }
  }
  return <View style={S.tabs} accessibilityLabel="公司信息导航">
    {sections.map(label => {
      const selected = label === active
      return <Pressable key={label} accessibilityRole="button" disabled={disabled} onPress={() => select(label)}
        accessibilityState={{ selected, disabled }} style={({ pressed }) => [S.tab, pressed && S.pressed]}>
        <Text style={[S.tabLabel, selected && S.active]}>{label}</Text>
        {selected && <View style={S.underline} />}
      </Pressable>
    })}
    {promises && <Promises key={id} id={id} name={name} startWriting={promises === "edit"}
      close={() => setPromises(null)} login={() => {
        setPromises(null)
        beforeLeave?.()
        router.push({ pathname: "/login", params: authReturnParams("/company/" + encodeURIComponent(id) + "?section=promise") })
      }} />}
  </View>
}

const reportReasons = { privacy: "泄露隐私", attack: "攻击或骚扰", spam: "垃圾广告", other: "其他" }
const outcomes = { kept: "已兑现", partial: "部分兑现", broken: "未兑现" }
type Records = Awaited<ReturnType<typeof getCompanyPromises>>

// Opening the sheet doesn't navigate away from a partly-completed rating.
function Promises({ id, name, close, login, startWriting }: {
  id: string; name: string; close: () => void; login: () => void; startWriting: boolean
}) {
  const S = useStyles()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const editor = useRef<PromiseEditorHandle>(null)
  const [writing, setWriting] = useState(startWriting)
  const Icon = writing ? ArrowLeft : X
  function dismiss() {
    if (writing) editor.current?.back()
    else close()
  }
  const [records, setRecords] = useState<Records | "error" | "loading">("loading")
  const [retry, setRetry] = useState(0)
  const [choice, setChoice] = useState<{ id: string; action: "block" | "report" }>()
  const [undo, setUndo] = useState<{ id: string; owner: string }>()
  const [feedback, setFeedback] = useState("")
  const [busy, setBusy] = useState(false)
  const actionId = useRef(0)
  const lock = useRef(false)
  useFocusEffect(useCallback(() => {
    const reset = () => {
      actionId.current++
      lock.current = false
      setBusy(false)
      setRecords("loading")
      setFeedback("")
      setChoice(undefined)
      setUndo(undefined)
      setRetry(n => n + 1)
    }
    const stop = onAccountChange(reset)
    const external = onExternalSessionChange(reset)
    return () => { actionId.current++; stop(); external() }
  }, []))
  async function manage(record: string, owner: string, action: Exclude<CommentAction, { action: "delete" }>) {
    if (lock.current) return
    const seq = ++actionId.current
    lock.current = true
    setBusy(true)
    setFeedback("")
    try {
      await moderatePromise(record, owner, action)
      if (seq !== actionId.current) return
      setChoice(undefined)
      if (action.action === "report") setFeedback("举报已提交，等待审核")
      else {
        setUndo(action.blocked ? { id: record, owner } : undefined)
        setFeedback(action.blocked ? "已屏蔽这位作者" : "已取消屏蔽")
        setRecords("loading")
        setRetry(n => n + 1)
      }
    } catch {
      if (seq === actionId.current) setFeedback("未能确认操作结果，请重新打开承诺记录核实。")
    } finally {
      if (seq === actionId.current) { lock.current = false; setBusy(false) }
    }
  }
  useFocusEffect(useCallback(() => {
    let active = true
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12000)
    setRecords("loading")
    getCompanyPromises(id, controller.signal)
      .then(items => { if (active) setRecords(items) })
      .catch(() => { if (active) setRecords("error") })
      .finally(() => clearTimeout(timer))
    return () => { active = false; clearTimeout(timer); controller.abort() }
  }, [id, retry]))
  return <Modal transparent animationType="fade" onRequestClose={dismiss}>
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[S.overlay, { paddingTop: insets.top + 24 }]}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={dismiss} />
      <View style={[S.sheet, { paddingBottom: insets.bottom + 20 }]} accessibilityViewIsModal onAccessibilityEscape={dismiss}>
        <Glass kind="card" radius={20} />
        <View style={S.row}>
          <Text accessibilityRole="header" style={S.title} numberOfLines={2}>{name} · 承诺记录</Text>
          <Pressable onPress={dismiss} accessibilityLabel={writing ? "返回承诺记录" : "关闭承诺记录"} accessibilityRole="button" style={S.close}>
            <Icon size={20} color={colors.ink} accessible={false} />
          </Pressable>
        </View>
        {writing ? <PromiseEditor ref={editor} id={id} login={login} done={() => setWriting(false)} /> : <ScrollView style={S.list}>
          <SolidButton title="记录承诺" style={{ marginBottom: 12 }} onPress={() => setWriting(true)} />
          {!!feedback && <Text accessibilityLiveRegion="polite" style={S.text}>{feedback}</Text>}
          {!!undo && <Action label="撤销屏蔽" disabled={busy}
            onPress={() => manage(undo.id, undo.owner, { action: "block", blocked: false })} />}
          {records === "loading" ? <ActivityIndicator accessibilityLabel="正在加载承诺记录" color={colors.orbit} />
            : records === "error" ? <View style={S.record}>
              <Text accessibilityRole="alert" style={S.text}>承诺记录暂时无法加载</Text>
              <SolidButton title="重试承诺记录" variant="secondary" onPress={() => setRetry(n => n + 1)} />
            </View> : <>
              {!records.rows.length && <Text style={S.text}>暂无公开承诺记录</Text>}
              <Text style={S.note}>仅展示审核通过的记录，不公开证据原件。</Text>
              {records.rows.map(item => <View key={item.id} style={S.record}>
                <Text style={S.note}>{item.promiseCategory} · {item.promiseDate}</Text>
                <Text style={S.text}>{item.promiseText}</Text>
                <Text style={[S.result, { color: item.outcomeStatus === "broken" ? colors.danger : item.outcomeStatus === "partial" ? colors.risk : colors.orbit }]}>
                  {outcomes[item.outcomeStatus]}
                </Text>
                <Text style={S.text}>{item.outcomeText}</Text>
                {!records.owner ? <Action label="登录后举报或屏蔽" onPress={login} /> : item.mine ?
                  <Text style={S.note}>我的记录</Text> : <View style={{ gap: 8 }}>
                    {choice?.id === item.id && <Text style={S.text}>{choice.action === "report"
                      ? "选择举报原因，提交给审核员" : "屏蔽后将隐藏这位作者的内容。"}</Text>}
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      {choice?.id === item.id ? <>
                        {choice.action === "report" ? (Object.keys(reportReasons) as Array<keyof typeof reportReasons>).map(reason =>
                          <Action key={reason} label={reportReasons[reason]} disabled={busy}
                            onPress={() => manage(item.id, records.owner!, { action: "report", reason })} />)
                          : <Action label="确认屏蔽" disabled={busy} onPress={() => manage(item.id, records.owner!, { action: "block", blocked: true })} />}
                        <Action label="取消" disabled={busy} onPress={() => setChoice(undefined)} />
                      </> : <>
                        <Action label="举报记录" disabled={busy} onPress={() => setChoice({ id: item.id, action: "report" })} />
                        <Action label="屏蔽作者" disabled={busy} onPress={() => setChoice({ id: item.id, action: "block" })} />
                      </>}
                    </View>
                  </View>}
              </View>)}
            </>}
        </ScrollView>}
      </View>
    </KeyboardAvoidingView>
  </Modal>
}

const useStyles = themed(colors => StyleSheet.create({
  tabs: { flexDirection: "row", borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.borderSoft, backgroundColor: colors.bg },
  tab: { flex: 1, minHeight: 48, justifyContent: "center", alignItems: "center", paddingVertical: 6 },
  tabLabel: { fontSize: 13, lineHeight: 20, fontWeight: "600", color: colors.muted, textAlign: "center" },
  active: { color: colors.ink },
  pressed: { opacity: 0.6 },
  underline: { position: "absolute", bottom: 0, height: 2, width: 36, borderRadius: 1, backgroundColor: colors.orbit },
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { maxHeight: "96%", width: "100%", maxWidth: 760, alignSelf: "center", borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingTop: 8, paddingHorizontal: 20, overflow: "hidden", backgroundColor: colors.surface },
  row: { flexDirection: "row", gap: 12, alignItems: "center" },
  close: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
  title: { fontSize: 17, lineHeight: 24, fontWeight: "700", color: colors.ink, flex: 1 },
  list: { flexGrow: 0, marginTop: 12 },
  record: { borderTopWidth: 1, borderColor: colors.borderSoft, paddingVertical: 14, gap: 6 },
  note: { color: colors.muted, fontSize: 13, lineHeight: 20, paddingVertical: 4 },
  text: { color: colors.ink, fontSize: 15, lineHeight: 22 },
  result: { fontSize: 13, fontWeight: "600", paddingTop: 4 },
}))
