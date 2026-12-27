import { useCallback, useState } from "react"
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native"
import { Link, router, useFocusEffect } from "expo-router"
import { ChevronDown, ChevronRight, MessageCircle, PenLine, ShieldCheck } from "lucide-react-native"

import { companyRating, type CompanyListItem } from "../lib/api"
import { RADIUS } from "../theme"
import { themed, useColors } from "./Appearance"
import { SolidButton } from "./SolidButton"
import { CompanyTitle, isCompanyScore } from "./CompanyTitle"
import { CompanyCulture, CultureBadge } from "./CompanyCulture"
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

function CompanyProfile({ company }: { company: CompanyListItem }) {
  const S = useStyles()
  const colors = useColors()
  const [expanded, setExpanded] = useState(false)
  const name = company.shortName || company.name
  const legalName = company.registeredName || company.name
  const facts = [
    ["英文名", company.englishName],
    ["成立时间", company.foundedDate?.slice(0, 10)],
    ["融资阶段", company.financingStage],
    ["经营状态", company.businessStatus],
    ["注册地址", company.registeredAddress],
    ["其他名称", company.aliases?.filter(alias => alias !== name && alias !== legalName).join("、")],
  ].filter(([, info]) => !!info?.trim())
  const description = company.description && company.description !== legalName && company.description !== name ? company.description : null
  const more = !!facts.length || !!description || !!company.riskTags?.length
  if (!more && legalName === name) return null
  return <View style={S.profile}>
    <View style={S.row}>
      <View style={S.company}>
        <Text accessibilityRole="header" style={S.heading}>公司档案</Text>
        {legalName !== name && <Text style={S.description}>{legalName}</Text>}
      </View>
      {more && <Pressable accessibilityRole="button" accessibilityLabel="公司档案详情" accessibilityState={{ expanded }}
        aria-expanded={expanded} onPress={() => setExpanded(!expanded)} style={S.expand}>
        <Text style={S.link}>{expanded ? "收起" : "展开"}</Text>
        <ChevronDown color={colors.orbit} size={16} style={{ transform: [{ rotate: expanded ? "180deg" : "0deg" }] }} />
      </Pressable>}
    </View>
    {!!description && <Text style={S.description} numberOfLines={expanded ? undefined : 2}>{description}</Text>}
    {expanded && facts.map(([label, info]) => <View key={label} style={[S.row, { alignItems: "flex-start" }]}>
      <Text style={S.fact}>{label}</Text><Text selectable style={[S.description, { flex: 1 }]}>{info}</Text>
    </View>)}
    {!!company.riskTags?.length && <View style={S.tags}>
      {company.riskTags.slice(0, expanded ? undefined : 4).map(tag => <Text key={tag} style={S.tag}>#{tag}</Text>)}
    </View>}
  </View>
}

export function CompanyIntelligencePanel({ company }: { company: CompanyListItem }) {
  const S = useStyles()
  const colors = useColors()
  const name = company.shortName || company.name
  const count = company.ratingCount ?? 0
  const score = count > 0 && isCompanyScore(company.employeeStars)
    ? company.employeeStars : null
  return <>
    <View style={S.panel}>
      <View style={S.identity}>
        <CompanyMark id={company.id} name={name} size={42} />
        <View style={S.company}>
          <CompanyTitle name={name} score={score} heading />
          <View style={S.metadata}>
            <CultureBadge company={company} />
            <Text style={S.meta}>{score === null ? "暂无员工评分" : count + " 份评分"}
              {process.env.EXPO_PUBLIC_DEMO_RATINGS === "true" && (score !== null || !!company.cbti) && "（含示例）"}</Text>
          </View>
          <Text style={S.meta}>{[company.city, company.industry, company.size].filter(Boolean).join(" · ")}</Text>
        </View>
      </View>
      <View style={S.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel="给公司打分" testID="company-rate"
          style={({ pressed }) => [S.action, S.rate, pressed && { opacity: 0.7 }]}
          onPress={() => router.push(`/company/${company.id}/ratings`)}>
          <PenLine color={colors.orbit} size={15} accessible={false} />
          <Text style={[S.actionText, { color: colors.orbit }]}>给公司打分</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="公司社区" testID="company-community"
          style={({ pressed }) => [S.action, pressed && { opacity: 0.7 }]}
          onPress={() => router.push({ pathname: "/company/[id]/community", params: { id: company.id, name } })}>
          <MessageCircle color={colors.textSecondary} size={15} accessible={false} />
          <Text style={S.actionText}>公司社区</Text>
        </Pressable>
      </View>
      <CompanyCulture company={company} />
      {score !== null && <RatingBreakdown key={company.id} id={company.id} summary={company.ratingBreakdown} />}
    </View>
    <Link push asChild href={{ pathname: "/company/[id]/colleagues", params: { id: company.id } }}>
      <Pressable accessibilityRole="link" accessibilityLabel={name + "同事圈，认证现任或曾任经历后加入"}>
        {({ pressed }) => <View style={[S.circle, pressed && { opacity: 0.7 }]}>
          <ShieldCheck color={colors.orbit} size={20} accessible={false} />
          <View style={S.company}>
            <Text style={S.circleLabel}>同事圈</Text>
            <Text style={S.caption}>认证现任或曾任经历后加入</Text>
          </View>
          <ChevronRight color={colors.orbit} size={17} accessible={false} />
        </View>}
      </Pressable>
    </Link>
    <CompanyProfile company={company} />
  </>
}

const useStyles = themed(colors => StyleSheet.create({
  panel: { gap: 8 },
  identity: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 4 },
  company: { flex: 1, minWidth: 0, gap: 2 },
  metadata: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 10, rowGap: 1 },
  meta: { maxWidth: "100%", fontSize: 12, lineHeight: 18, color: colors.muted },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  action: { flexGrow: 1, flexBasis: 112, paddingHorizontal: 10, minHeight: 44, flexDirection: "row",
    alignItems: "center", justifyContent: "center", gap: 6 },
  rate: { backgroundColor: colors.orbitSoft, borderRadius: RADIUS.md },
  actionText: { flexShrink: 1, color: colors.textSecondary, fontSize: 13, lineHeight: 19, fontWeight: "600" },
  breakdown: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.borderSoft, paddingTop: 12, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  label: { color: colors.ink, fontSize: 15, fontWeight: "600", lineHeight: 21 },
  axis: { minWidth: 68, fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  track: { flex: 1, backgroundColor: colors.surfaceHover, height: 4, borderRadius: RADIUS.sm },
  fill: { height: 4, borderRadius: RADIUS.sm, backgroundColor: colors.orbit },
  circle: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 54, paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.borderSoft },
  circleLabel: { fontSize: 15, lineHeight: 21, fontWeight: "600", color: colors.ink },
  caption: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  value: { textAlign: "right", color: colors.ink, fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  profile: { gap: 8 },
  heading: { fontSize: 15, fontWeight: "600", color: colors.ink },
  fact: { color: colors.muted, fontSize: 13, lineHeight: 19, minWidth: 64 },
  link: { color: colors.orbit, fontSize: 13, fontWeight: "500" },
  expand: { minHeight: 44, minWidth: 48, gap: 4, flexDirection: "row", alignItems: "center" },
  description: { color: colors.textSecondary, fontSize: 13, lineHeight: 20 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { maxWidth: "100%", color: colors.riskForeground, fontSize: 12, fontWeight: "500" },
}))
