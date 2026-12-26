import { useCallback, useState } from "react"
import { ActivityIndicator, StyleSheet, Text, View } from "react-native"
import { router, useFocusEffect } from "expo-router"
import { Star } from "lucide-react-native"

import { companyRating, type CompanyListItem, type EmployeeRating } from "../lib/api"
import { RADIUS } from "../theme"
import { themed, useColors } from "./Appearance"
import { SolidButton } from "./SolidButton"
import { SolidCard } from "./SolidCard"

const metrics: [keyof EmployeeRating["dimensions"], string][] = [
  ["pay_worth", "薪酬值得"], ["growth", "成长空间"], ["leader", "直属领导"],
  ["overtime_truth", "加班真实度"], ["promise_delivery", "承诺兑现"],
]

// Older versions of the API return only the overall score. Never turn an
// absent breakdown into zero stars, and never use a person's own answers.
function publicMetrics(summary: unknown) {
  if (!summary || typeof summary !== "object") return []
  return metrics.flatMap(([key, label]) => {
    const value: unknown = Reflect.get(summary, key)
    return typeof value === "number" && value >= 1 && value <= 5 ? [{ key, label, value }] : []
  })
}

function RatingBreakdown({ id, summary }: { id: string; summary: CompanyListItem["ratingBreakdown"] }) {
  const S = useStyles()
  const colors = useColors()
  const [rows, setRows] = useState<ReturnType<typeof publicMetrics>>()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  useFocusEffect(useCallback(() => {
    if (summary) return
    let live = true
    setFailed(false)
    companyRating(id)
      .then(result => { if (live) setRows(publicMetrics(result.summary)) })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [id, retry, summary]))

  const metrics = summary ? publicMetrics(summary) : rows
  if (!summary && failed) return <SolidButton title="分项评分加载失败，点击重试" size="sm" variant="ghost" onPress={() => setRetry(n => n + 1)} />
  if (!metrics) return <ActivityIndicator accessibilityLabel="正在加载分项评分" color={colors.muted} />
  if (!metrics.length) return null
  return <View style={S.breakdown}>
    <Text style={S.label}>分项评分 · 满分 5 分</Text>
    {metrics.map(({ key, label, value }) => (
      <View key={key} accessible accessibilityLabel={`${label} ${value.toFixed(1)} 分，满分 5 分`} style={S.row}>
        <Text style={S.axis}>{label}</Text>
        <View style={S.track}><View style={[S.fill, { width: `${value * 20}%` }]} /></View>
        <Text style={S.value}>{value.toFixed(1)}</Text>
      </View>
    ))}
  </View>
}

export function CompanyIntelligencePanel({ company }: { company: CompanyListItem }) {
  const S = useStyles()
  const colors = useColors()
  const name = company.shortName || company.name
  const count = company.ratingCount ?? 0
  const score = count > 0 && typeof company.employeeStars === "number" && company.employeeStars >= 0 && company.employeeStars <= 5
    ? company.employeeStars : null
  const profile = company.registeredName && company.registeredName !== name ? company.registeredName : null
  return <SolidCard variant="elevated" style={S.panel}>
    <View style={S.identity}>
      <Text accessibilityRole="header" style={S.title}>{name}</Text>
      <View style={S.metadata}>
        <Text style={S.meta}>{company.industry}</Text>
        <Text style={S.meta}>{company.city}</Text>
        {company.size && <Text style={S.meta}>{company.size}</Text>}
      </View>
    </View>
    {score === null ? <Text style={S.label}>暂无员工评分</Text> :
      <View style={S.rating}>
        <View style={S.score}>
          <Star size={21} color={colors.gold} fill={colors.gold} />
          <Text style={S.number}>{score.toFixed(1)}</Text>
          <Text style={S.meta}>/ 5</Text>
        </View>
        <Text style={S.meta}>{count} 份评分{process.env.EXPO_PUBLIC_DEMO_RATINGS === "true" && "（含示例）"}</Text>
      </View>}
    <View style={S.actions}>
      <SolidButton title="给公司打分" testID="company-rate" style={S.action}
        onPress={() => router.push(`/company/${company.id}/ratings`)} />
      <SolidButton title="公司社区" testID="company-community" variant="secondary" style={S.action}
        onPress={() => router.push({ pathname: "/community", params: { companyId: company.id, name } })} />
    </View>
    {score !== null && <RatingBreakdown key={company.id} id={company.id} summary={company.ratingBreakdown} />}
    {(profile || company.description) && <View style={S.profile}>
      {profile && <Text style={S.label}>{profile}</Text>}
      {company.description && company.description !== profile && <Text style={S.description}>{company.description}</Text>}
    </View>}
    {!!company.riskTags?.length && <View style={S.tags}>
      {company.riskTags.slice(0, 4).map(tag => <Text key={tag} style={S.tag}>#{tag}</Text>)}
    </View>}
  </SolidCard>
}

const useStyles = themed(colors => StyleSheet.create({
  panel: { padding: 16, gap: 14, borderRadius: RADIUS.xl },
  identity: { minWidth: 0, gap: 5 },
  title: { fontSize: 24, lineHeight: 32, fontWeight: "800", color: colors.ink },
  metadata: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 2 },
  meta: { maxWidth: "100%", fontSize: 13, lineHeight: 20, color: colors.muted },
  rating: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 14, rowGap: 4 },
  score: { flexDirection: "row", alignItems: "center", gap: 5 },
  number: { fontSize: 30, lineHeight: 36, fontWeight: "800", color: colors.ink, fontVariant: ["tabular-nums"] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  action: { flexGrow: 1, flexBasis: 112, paddingHorizontal: 10 },
  breakdown: { borderTopWidth: 1, borderColor: colors.borderSoft, paddingTop: 14, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  label: { color: colors.ink, fontSize: 14, fontWeight: "700", lineHeight: 21 },
  axis: { minWidth: 68, fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  track: { flex: 1, backgroundColor: colors.surfaceHover, height: 5, borderRadius: RADIUS.sm },
  fill: { height: 5, borderRadius: RADIUS.sm, backgroundColor: colors.primary },
  value: { textAlign: "right", color: colors.ink, fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  profile: { borderTopWidth: 1, borderColor: colors.borderSoft, paddingTop: 14, gap: 5 },
  description: { color: colors.textSecondary, fontSize: 13, lineHeight: 21 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { maxWidth: "100%", color: colors.riskForeground, backgroundColor: colors.riskSoft, borderRadius: RADIUS.md, paddingHorizontal: 10, paddingVertical: 6, fontSize: 12, fontWeight: "600" },
}))
