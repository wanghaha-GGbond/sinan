import { Pressable, StyleSheet, Text, View } from "react-native"
import { Link } from "expo-router"
import { ArrowUpRight } from "lucide-react-native"
import { comparisonRows, type ComparisonKey } from "@sinan/shared/company-comparison"
import type { CompanyListItem } from "../lib/api"
import { themed, useColors } from "./Appearance"

const demo = process.env.EXPO_PUBLIC_DEMO_RATINGS === "true"
const facts = [["城市", "city"], ["行业", "industry"], ["规模", "size"]] as const
type Row = ReturnType<typeof comparisonRows>[number]
type Side = "left" | "right"

function description(row: Row, side: Side, name: string) {
  const value = row[side]
  const count = side === "left" ? row.leftCount : row.rightCount
  if (value === null) return name + "暂无评分"
  return name + " " + value.toFixed(1) + " 分" + (count === null ? "" : "，" + count + " 份")
}

function Metric({ row, side }: { row: Row; side: Side }) {
  const S = useStyles()
  const value = row[side]
  const count = side === "left" ? row.leftCount : row.rightCount
  const higher = side === row.higher
  return <View style={S.metric}>
    {value === null ? <Text style={S.note}>暂无</Text> : <>
      <View style={S.valueLine}>
        <Text style={[S.value, higher && S.emphasis]}>{value.toFixed(1)}</Text>
        {count !== null && <Text style={S.note}>{count} 份</Text>}
      </View>
      <View style={[S.track, side === "left" && { alignItems: "flex-end" }]}>
        <View style={[S.fill, { width: `${value * 20}%` }, higher && S.highlight]} />
      </View>
    </>}
  </View>
}

function difference(row: Row, names: Record<Side, string>) {
  if (row.gap === null) return "暂无可比评分"
  return row.higher ? names[row.higher] + "高 " + row.gap.toFixed(1) + " 分" : "两家评分相同"
}

export function CompanyComparison({ left, right, names, choice, setChoice }: {
  choice?: ComparisonKey; setChoice: (key: ComparisonKey) => void
  left: CompanyListItem; right: CompanyListItem; names: Record<Side, string>
}) {
  const colors = useColors()
  const S = useStyles()
  const rows = comparisonRows(left, right)
  const current = rows.find(row => row.key === choice) ?? rows.reduce((a, b) => (a.gap ?? -1) >= (b.gap ?? -1) ? a : b)
  return <>
    <View style={S.section}>
      <View style={S.header}>
        <Text accessibilityRole="header" style={S.title}>分项评分</Text>
        <Text style={S.note}>点选你在意的分项</Text>
      </View>
      <View style={S.rows}>
        {rows.map(row => {
          const active = row.key === current.key
          return <Pressable key={row.key} testID={"compare-" + row.key} accessibilityRole="button"
            accessibilityState={{ selected: active }} aria-pressed={active}
            accessibilityLabel={[row.label, row.meaning, description(row, "left", names.left), description(row, "right", names.right), difference(row, names),
              ...(demo && (row.left !== null || row.right !== null) ? ["含示例评分"] : [])].join("，")}
            onPress={() => setChoice(row.key)} style={({ pressed }) => [S.line, active && S.active, pressed && S.pressed]}>
            <Metric side="left" row={row} />
            <Text style={[S.center, active && S.emphasis]}>{row.label}</Text>
            <Metric side="right" row={row} />
          </Pressable>
        })}
      </View>
    </View>
    <View style={S.panel} testID="compare-interview">
      <Text accessibilityRole="header" style={S.title}>面试时可以问</Text>
      <View accessibilityLiveRegion="polite" style={S.summary}>
        <Text style={S.topic}>{current.meaning}</Text>
        <Text style={S.topic}>{difference(current, names)}</Text>
      </View>
      <Text selectable style={S.question}>{current.question}</Text>
      <View style={S.communities}>
        {(["left", "right"] as const).map(side => {
          const company = side === "left" ? left : right
          return <Link key={side} push asChild href={{ pathname: "/community",
            params: { companyId: company.id, name: names[side], compose: "1", ask: current.key } }}>
            <Pressable accessibilityRole="link" style={S.community} accessibilityLabel={"问问" + names[side] + "的同事"}>
              <Text numberOfLines={2} style={S.communityName}>问问 {names[side]}</Text>
              <ArrowUpRight size={14} color={colors.orbit} accessible={false} />
            </Pressable>
          </Link>
        })}
      </View>
    </View>
    <View style={S.section}>
      <Text accessibilityRole="header" style={S.title}>公司档案</Text>
      {facts.map(([label, key]) => <View key={key} style={S.fact} accessible
        accessibilityLabel={`${label}，${names.left} ${left[key] || "暂无"}，${names.right} ${right[key] || "暂无"}`}>
        <Text style={S.detail}>{left[key] || "暂无"}</Text>
        <Text style={S.field}>{label}</Text>
        <Text style={S.detail}>{right[key] || "暂无"}</Text>
      </View>)}
      <View style={S.links}>
        {(["left", "right"] as const).map(side =>
          <Link key={side} push asChild href={{ pathname: "/company/[id]/community",
            params: { id: side === "left" ? left.id : right.id, name: names[side] } }}>
            <Pressable accessibilityRole="link" style={S.community} accessibilityLabel={"去" + names[side] + "公司社区"}>
              <Text numberOfLines={2} style={S.communityName}>{names[side]}社区</Text>
              <ArrowUpRight size={14} color={colors.orbit} accessible={false} />
            </Pressable>
          </Link>)}
      </View>
    </View>
  </>
}

const useStyles = themed(colors => StyleSheet.create({
  section: { gap: 6 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 4 },
  title: { fontSize: 16, lineHeight: 23, color: colors.ink, fontWeight: "700" },
  note: { fontSize: 12, lineHeight: 18, color: colors.muted, textAlign: "center", maxWidth: "100%" },
  rows: { gap: 2 },
  line: { minHeight: 46, flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12 },
  active: { backgroundColor: colors.orbitSoft },
  pressed: { opacity: 0.68 },
  metric: { flex: 1, minWidth: 0, alignItems: "center", gap: 4 },
  valueLine: { flexDirection: "row", alignItems: "baseline", justifyContent: "center", columnGap: 5, flexWrap: "wrap" },
  value: { fontSize: 15, lineHeight: 21, fontWeight: "600", color: colors.ink, fontVariant: ["tabular-nums"] },
  emphasis: { color: colors.orbit, fontWeight: "700" },
  track: { width: "100%", height: 4, borderRadius: 4, backgroundColor: colors.borderSoft },
  fill: { height: 4, borderRadius: 4, backgroundColor: colors.mutedLight },
  highlight: { backgroundColor: colors.orbit },
  center: { width: "36%", textAlign: "center", color: colors.textSecondary, fontSize: 14, lineHeight: 20, fontWeight: "500" },
  panel: { borderRadius: 16, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 4, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderSoft, gap: 6 },
  summary: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 2 },
  topic: { maxWidth: "100%", color: colors.orbit, fontSize: 13, lineHeight: 19, fontWeight: "600" },
  question: { color: colors.inkSoft, fontSize: 15, lineHeight: 23 },
  links: { flexDirection: "row", gap: 12 },
  communities: { flexDirection: "row", gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.borderSoft, marginTop: 5 },
  community: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 3 },
  communityName: { color: colors.orbit, fontSize: 13, lineHeight: 19, fontWeight: "600", flexShrink: 1 },
  fact: { flexDirection: "row", minHeight: 38, paddingVertical: 7, alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.borderSoft },
  field: { width: "21%", textAlign: "center", color: colors.muted, fontSize: 13, lineHeight: 19 },
  detail: { flex: 1, minWidth: 0, color: colors.inkSoft, textAlign: "center", fontSize: 14, lineHeight: 21 },
}))
