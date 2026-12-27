import { useCallback, useState } from "react"
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native"
import { Link, router, useFocusEffect } from "expo-router"
import { ChevronRight, ShieldCheck, Star } from "lucide-react-native"

import { companyRating, type CompanyListItem } from "../lib/api"
import { RADIUS } from "../theme"
import { themed, useColors } from "./Appearance"
import { SolidButton } from "./SolidButton"
import { SolidCard } from "./SolidCard"
import { CompanyMark } from "./CompanyMark"
import { ratingMetrics } from "./RatingReceipt"

// Older versions of the API return only the overall score. Never turn an
// absent breakdown into zero stars, and never use a person's own answers.
function publicMetrics(summary: unknown) {
  if (!summary || typeof summary !== "object") return []
  return ratingMetrics.flatMap(([key, label]) => {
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
  return <>
    <SolidCard variant="elevated" style={S.panel}>
      <View style={S.identity}>
        <CompanyMark id={company.id} name={name} size={48} />
        <View style={S.company}>
          <Text accessibilityRole="header" style={S.title}>{name}</Text>
          <Text style={S.meta}>{[company.industry, company.city, company.size].filter(Boolean).join(" · ")}</Text>
        </View>
      </View>
      {score === null ? <Text style={S.label}>暂无员工评分</Text> :
        <View style={S.rating}>
          <View style={S.score}>
            <Text style={S.number}>{score.toFixed(1)}</Text>
            <Text style={S.meta}>/ 5</Text>
          </View>
          <View style={S.scoreMeta}>
            <View style={S.stars} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {[0, 1, 2, 3, 4].map(i => <View key={i}>
                <Star size={17} color={colors.border} fill={colors.border} />
                <View style={[S.clip, { width: Math.max(0, Math.min(1, score - i)) * 17 }]}>
                  <Star size={17} color={colors.gold} fill={colors.gold} />
                </View>
              </View>)}
            </View>
            <Text style={S.meta}>{count} 份评分{process.env.EXPO_PUBLIC_DEMO_RATINGS === "true" && "（含示例）"}</Text>
          </View>
        </View>}
      <View style={S.actions}>
        <SolidButton title="给公司打分" testID="company-rate" style={S.action}
          onPress={() => router.push(`/company/${company.id}/ratings`)} />
        <SolidButton title="公司社区" testID="company-community" variant="secondary" style={S.action}
          onPress={() => router.push({ pathname: "/company/[id]/community", params: { id: company.id, name } })} />
      </View>
      {score !== null && <RatingBreakdown key={company.id} id={company.id} summary={company.ratingBreakdown} />}
    </SolidCard>
    <Link push asChild href={{ pathname: "/company/[id]/colleagues", params: { id: company.id } }}>
      <Pressable accessibilityRole="link" accessibilityLabel={name + "同事圈，认证现任或曾任经历后加入"}>
        {({ pressed }) => <View style={[S.circle, pressed && { opacity: 0.7 }]}>
          <ShieldCheck color={colors.orbit} size={24} accessible={false} />
          <View style={S.company}>
            <Text style={S.circleLabel}>同事圈</Text>
            <Text style={S.caption}>认证现任或曾任经历后加入</Text>
          </View>
          <ChevronRight color={colors.orbit} size={17} accessible={false} />
        </View>}
      </Pressable>
    </Link>
    {(profile || company.description || !!company.riskTags?.length) && <View style={S.profile}>
      {profile && <Text style={S.label}>{profile}</Text>}
      {company.description && company.description !== profile && <Text style={S.description}>{company.description}</Text>}
      {!!company.riskTags?.length && <View style={S.tags}>
        {company.riskTags.slice(0, 4).map(tag => <Text key={tag} style={S.tag}>#{tag}</Text>)}
      </View>}
    </View>}
  </>
}

const useStyles = themed(colors => StyleSheet.create({
  panel: { padding: 16, gap: 14, borderRadius: RADIUS.xl },
  identity: { flexDirection: "row", alignItems: "center", gap: 12 },
  company: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 24, lineHeight: 32, fontWeight: "800", color: colors.ink },
  meta: { maxWidth: "100%", fontSize: 13, lineHeight: 20, color: colors.muted },
  rating: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 14, rowGap: 4 },
  score: { flexDirection: "row", alignItems: "baseline", gap: 5 },
  scoreMeta: { gap: 2 },
  stars: { flexDirection: "row", gap: 3 },
  clip: { position: "absolute", left: 0, top: 0, overflow: "hidden" },
  number: { fontSize: 38, lineHeight: 45, fontWeight: "800", color: colors.ink, fontVariant: ["tabular-nums"] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  action: { flexGrow: 1, flexBasis: 112, paddingHorizontal: 10 },
  breakdown: { borderTopWidth: 1, borderColor: colors.borderSoft, paddingTop: 14, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  label: { color: colors.ink, fontSize: 14, fontWeight: "700", lineHeight: 21 },
  axis: { minWidth: 68, fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  track: { flex: 1, backgroundColor: colors.surfaceHover, height: 5, borderRadius: RADIUS.sm },
  fill: { height: 5, borderRadius: RADIUS.sm, backgroundColor: colors.orbit },
  circle: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 16, backgroundColor: colors.orbitSoft },
  circleLabel: { fontSize: 16, lineHeight: 22, fontWeight: "700", color: colors.orbit },
  caption: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  value: { textAlign: "right", color: colors.ink, fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  profile: { paddingHorizontal: 2, gap: 6 },
  description: { color: colors.textSecondary, fontSize: 13, lineHeight: 21 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { maxWidth: "100%", color: colors.riskForeground, backgroundColor: colors.riskSoft, borderRadius: RADIUS.md, paddingHorizontal: 10, paddingVertical: 6, fontSize: 12, fontWeight: "600" },
}))
