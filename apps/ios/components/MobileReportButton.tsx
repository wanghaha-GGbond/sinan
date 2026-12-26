import { useEffect, useRef, useState } from "react"
import { View, Text, StyleSheet, TouchableOpacity, TextInput } from "react-native"
import { CheckCircle2, ChevronRight, Flag } from "lucide-react-native"
import { REPORT_REASONS, type ReportReasonId } from "@sinan/shared"
import { ApiError, SessionChangedError, submitReviewReport, type ReviewListItem } from "../lib/api"
import { themed, useColors } from "./Appearance"
import { ReviewActionSheet } from "./ReviewActionSheet"
import { SolidButton } from "./SolidButton"

export function MobileReportButton({ review, onSessionChanged }: {
  review: ReviewListItem
  onSessionChanged: () => void
}) {
  const S = useStyles()
  const colors = useColors()
  const [open, setOpen] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [reason, setReason] = useState<ReportReasonId>()
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const active = useRef<symbol | null>(null)
  const choice = REPORT_REASONS.find(item => item.id === reason)

  useEffect(() => () => { active.current = null }, [review])
  function close() {
    if (active.current) return
    setOpen(false)
    setBusy(false)
    setReason(undefined)
    setNote("")
    setError("")
  }

  async function send() {
    if (!reason || active.current) return
    const id = Symbol()
    active.current = id
    setBusy(true)
    setError("")
    try {
      await submitReviewReport({ review, reason, note })
      if (active.current !== id) return
      active.current = null
      close()
      setSubmitted(true)
    } catch (cause) {
      if (active.current !== id) return
      const status = cause instanceof ApiError ? cause.status : 0
      if (cause instanceof SessionChangedError || status === 409 || status === 401) {
        active.current = null
        close()
        onSessionChanged()
        return
      }
      setError(status === 429 ? "举报过于频繁，请稍后再试。" :
        status === 404 ? "这条评价已不可用。" : "未能确认举报结果，已保留填写内容。请稍后重试。")
    } finally {
      if (active.current === id) {
        active.current = null
        setBusy(false)
      }
    }
  }

  if (submitted) return <View style={S.receipt} testID={`report-submitted-${review.id}`}>
    <CheckCircle2 size={15} color={colors.primaryForeground} />
    <Text style={S.receiptText} accessibilityLiveRegion="polite">已收到举报</Text>
  </View>
  return <>
    <TouchableOpacity onPress={() => setOpen(true)} style={S.trigger} testID={`report-button-${review.id}`}
      accessibilityRole="button" accessibilityLabel="举报">
      <Flag size={14} color={colors.muted} /><Text style={S.triggerText}>举报</Text>
    </TouchableOpacity>
    {open && <ReviewActionSheet title="举报这条评价" closeLabel="关闭举报" onClose={close} busy={busy}>
      <Text style={S.hint}>不会向评价者透露你的身份。请勿填写姓名、联系方式或其他可识别个人的信息。</Text>
      {choice ? <>
        <TouchableOpacity style={S.selected} onPress={() => { setReason(undefined); setError("") }} disabled={busy}
          accessibilityRole="button" accessibilityLabel={`更改举报原因，当前为${choice.label}`}>
          <Text style={S.selectedText}>{choice.label}</Text>
          <Text style={S.change}>更改</Text>
        </TouchableOpacity>
        <View style={S.field}>
          <View style={S.caption}>
            <Text style={S.label}>补充说明（选填）</Text>
            <Text style={S.hint}>{note.length} / 200</Text>
          </View>
          <TextInput value={note} onChangeText={value => { setNote(value); setError("") }} editable={!busy}
            maxLength={200} accessibilityLabel="补充说明" placeholder="哪些内容需要平台核实？" placeholderTextColor={colors.muted}
            multiline textAlignVertical="top" style={S.input} />
        </View>
        {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={S.error}>{error}</Text>}
        <View style={S.actions}>
          <SolidButton title="取消" disabled={busy} variant="secondary" onPress={close} />
          <SolidButton title={busy ? "正在提交…" : "提交举报"} disabled={busy} onPress={send}
            style={{ flex: 1 }} testID={`report-submit-${review.id}`} />
        </View>
      </> : <View testID={`report-form-${review.id}`}>
        {REPORT_REASONS.map(option =>
          <TouchableOpacity key={option.id} onPress={() => setReason(option.id)} style={S.reason}
            accessibilityRole="button" accessibilityLabel={option.label} testID={`report-reason-${review.id}-${option.id}`}>
            <Text style={S.reasonText}>{option.label}</Text>
            <ChevronRight size={16} color={colors.muted} />
          </TouchableOpacity>
        )}
      </View>}
    </ReviewActionSheet>}
  </>
}

const useStyles = themed(colors => StyleSheet.create({
  trigger: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10 },
  triggerText: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  receipt: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
  receiptText: { fontSize: 12, fontWeight: "700", color: colors.primaryForeground },
  hint: { color: colors.muted, lineHeight: 20, fontSize: 13 },
  field: { gap: 8 },
  caption: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" },
  label: { fontSize: 14, fontWeight: "700", color: colors.ink },
  reason: { minHeight: 48, paddingVertical: 10, flexDirection: "row", gap: 10, alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  reasonText: { flex: 1, color: colors.ink, fontSize: 15, lineHeight: 22, fontWeight: "500" },
  selected: { minHeight: 48, flexDirection: "row", padding: 12, gap: 12, alignItems: "center", backgroundColor: colors.surfaceHover, borderRadius: 12 },
  selectedText: { flex: 1, color: colors.ink, fontSize: 14, lineHeight: 21, fontWeight: "700" },
  change: { fontSize: 13, color: colors.muted, fontWeight: "600" },
  input: { minHeight: 94, color: colors.ink, borderWidth: 1, borderColor: colors.border, padding: 12, borderRadius: 12, fontSize: 16, lineHeight: 23 },
  error: { fontSize: 14, lineHeight: 21, color: colors.riskForeground },
  actions: { flexDirection: "row", gap: 12, alignItems: "center" },
}))
