import { useEffect, useRef, useState } from "react"
import { TouchableOpacity, Text, StyleSheet, View } from "react-native"
import { ShieldOff } from "lucide-react-native"
import { ApiError, blockReviewAuthor, type ReviewListItem, SessionChangedError } from "../lib/api"
import { themed, useColors } from "./Appearance"
import { ReviewActionSheet } from "./ReviewActionSheet"
import { SolidButton } from "./SolidButton"

export function MobileBlockAuthorButton({ review, onBlocked, onAuthRequired, onSessionChanged }: {
  review: ReviewListItem
  onBlocked?: () => void
  onAuthRequired: () => void
  onSessionChanged: () => void
}) {
  const S = useStyles()
  const colors = useColors()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const active = useRef<symbol | null>(null)
  useEffect(() => () => { active.current = null }, [review])

  async function handleBlock() {
    if (active.current) return
    const id = Symbol()
    active.current = id
    setBusy(true)
    setError("")
    try {
      await blockReviewAuthor(review)
      if (active.current !== id) return
      setOpen(false)
      onBlocked?.()
    } catch (cause) {
      if (active.current !== id) return
      if (cause instanceof SessionChangedError && cause.reason === "changed") {
        setOpen(false)
        onSessionChanged()
      } else if (cause instanceof ApiError && cause.status === 401) {
        setOpen(false)
        onAuthRequired()
      } else {
        setError(cause instanceof ApiError && cause.status === 409 ? "这条评价没有可屏蔽的作者信息。" : "未能确认屏蔽结果，请稍后重试。")
      }
    } finally {
      if (active.current === id) {
        active.current = null
        setBusy(false)
      }
    }
  }

  return <>
    <TouchableOpacity onPress={() => { setError(""); setOpen(true) }} activeOpacity={0.78} style={S.button}
      accessibilityRole="button" accessibilityLabel="屏蔽评价者" testID={`block-author-${review.id}`}>
      <ShieldOff size={14} color={colors.muted} />
      <Text style={S.text}>屏蔽</Text>
    </TouchableOpacity>
    {open && <ReviewActionSheet title="屏蔽这位评价者？" closeLabel="关闭屏蔽确认" onClose={() => setOpen(false)} busy={busy}>
      <Text style={S.body}>屏蔽后，你将不再看到这位评价者发布的公开评价。对方不会收到通知。</Text>
      {!!error && <Text accessibilityRole="alert" style={S.error}>{error}</Text>}
      <View style={S.actions}>
        <SolidButton title="取消" variant="secondary" disabled={busy} onPress={() => setOpen(false)} />
        <SolidButton title={busy ? "处理中…" : "确认屏蔽"} disabled={busy} onPress={handleBlock} style={{ flex: 1 }} />
      </View>
    </ReviewActionSheet>}
  </>
}

const useStyles = themed(colors => StyleSheet.create({
  button: { minHeight: 44, paddingHorizontal: 10, borderRadius: 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  text: { fontSize: 12, fontWeight: "700", color: colors.muted },
  body: { color: colors.inkSoft, fontSize: 15, lineHeight: 23 },
  error: { color: colors.riskForeground, fontSize: 14, lineHeight: 21 },
  actions: { flexDirection: "row", alignItems: "center", gap: 12 },
}))
