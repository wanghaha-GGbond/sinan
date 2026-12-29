import { useCallback, useState } from "react"
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { router, useFocusEffect } from "expo-router"
import { X } from "lucide-react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { getCompanyPromises } from "../lib/api"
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
  const [promises, setPromises] = useState(false)
  function select(section: Section) {
    if (section === "承诺") return setPromises(true)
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
    {promises && <Promises key={id} id={id} name={name} close={() => setPromises(false)} />}
  </View>
}

const outcomes = { kept: "已兑现", partial: "部分兑现", broken: "未兑现" }
type Records = Awaited<ReturnType<typeof getCompanyPromises>>

// Opening the sheet doesn't navigate away from a partly-completed rating.
function Promises({ id, name, close }: { id: string; name: string; close: () => void }) {
  const S = useStyles()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const [records, setRecords] = useState<Records | "error" | "loading">("loading")
  const [retry, setRetry] = useState(0)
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
  return <Modal transparent animationType="fade" onRequestClose={close}>
    <View style={[S.overlay, { paddingTop: insets.top + 24 }]}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
      <View style={[S.sheet, { paddingBottom: insets.bottom + 20 }]} accessibilityViewIsModal onAccessibilityEscape={close}>
        <Glass kind="card" radius={20} />
        <View style={S.row}>
          <Text accessibilityRole="header" style={S.title} numberOfLines={2}>{name} · 承诺记录</Text>
          <Pressable onPress={close} accessibilityLabel="关闭承诺记录" accessibilityRole="button" style={S.close}>
            <X size={20} color={colors.ink} accessible={false} />
          </Pressable>
        </View>
        <ScrollView style={S.list}>
          {records === "loading" ? <ActivityIndicator accessibilityLabel="正在加载承诺记录" color={colors.orbit} />
            : records === "error" ? <View style={S.record}>
              <Text accessibilityRole="alert" style={S.text}>承诺记录暂时无法加载</Text>
              <SolidButton title="重试承诺记录" variant="secondary" onPress={() => setRetry(n => n + 1)} />
            </View> : <>
              {!records.length && <Text style={S.text}>暂无公开承诺记录</Text>}
              <Text style={S.note}>仅展示审核通过的记录，不公开证据原件。</Text>
              {records.map(item => <View key={item.id} style={S.record}>
                <Text style={S.note}>{item.promiseCategory} · {item.promiseDate}</Text>
                <Text style={S.text}>{item.promiseText}</Text>
                <Text style={[S.result, { color: item.outcomeStatus === "broken" ? colors.danger : item.outcomeStatus === "partial" ? colors.risk : colors.orbit }]}>
                  {outcomes[item.outcomeStatus]}
                </Text>
                <Text style={S.text}>{item.outcomeText}</Text>
              </View>)}
            </>}
        </ScrollView>
      </View>
    </View>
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
