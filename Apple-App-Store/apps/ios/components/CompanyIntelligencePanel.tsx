import { useCallback, useState } from "react"
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native"
import { Link, router, useFocusEffect } from "expo-router"
import { ArrowLeftRight, ArrowUpRight, ChevronDown, ChevronRight, MessagesSquare, PenLine, UsersRound } from "lucide-react-native"

import { companyRating, type CompanyListItem } from "../lib/api"
import { RADIUS } from "../theme"
import { themed, useColors } from "./Appearance"
import { SolidButton } from "./SolidButton"
import { CompanyScore, isCompanyScore } from "./CompanyTitle"
import { CultureBadge } from "./CompanyCulture"
import { CompanyMark } from "./CompanyMark"
import { ratingMetrics } from "./RatingReceipt"

// Older versions of the API return only the overall score. Never turn an
// absent breakdown into zero stars, and never use a person's own answers.
function publicMetrics(summary: unknown) {
  if (!summary || typeof summary !== "object") return []
  return ratingMetrics.flatMap(([key, label]) => {
    const value: unknown = Reflect.get(summary, key)
    return typeof value === "number" && value >= 0.5 && value <= 5 ? [{ key, label, value }] : []
  })
}

export function RatingBreakdown({ id, summary }: { id: string; summary: CompanyListItem["ratingBreakdown"] }) {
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

export function CompanyProfile({ company }: { company: CompanyListItem }) {
  const S = useStyles()
  const colors = useColors()
  const [expanded, setExpanded] = useState(false)
  const ExpandIcon = expanded ? ChevronDown : ChevronRight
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
  if (!facts.length && !description && !company.riskTags?.length && legalName === name) return null
  return <View style={S.profile}>
    <Pressable accessibilityRole="button" accessibilityLabel="公司简介" accessibilityState={{ expanded }}
      aria-expanded={expanded} onPress={() => setExpanded(!expanded)} style={S.expand}>
      <ExpandIcon accessible={false} color={colors.ink} size={14} />
      <Text style={S.heading}>公司简介</Text>
    </Pressable>
    {expanded && <View style={S.facts}>
      {legalName !== name && <Text selectable style={S.heading}>{legalName}</Text>}
      {!!description && <Text selectable style={S.description}>{description}</Text>}
      {facts.map(([label, info]) => <View key={label} style={[S.row, { alignItems: "flex-start" }]}>
        <Text style={S.fact}>{label}</Text><Text selectable style={[S.description, { flex: 1 }]}>{info}</Text>
      </View>)}
      {!!company.riskTags?.length && <View style={S.tags}>
        {company.riskTags.map(tag => <Text key={tag} style={S.tag}>#{tag}</Text>)}
      </View>}
    </View>}
  </View>
}

function website(value: string | null) {
  if (!value) return
  try {
    const url = new URL(value)
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch { /* Hide invalid or non-web links. */ }
}

type HeaderProps = {
  company: CompanyListItem
  showCulture: () => void
  showReviews: () => void
}

export function CompanyIntelligencePanel({ company, showCulture, showReviews }: HeaderProps) {
  const S = useStyles()
  const colors = useColors()
  const [linkFailed, setLinkFailed] = useState(false)
  const name = company.shortName || company.name
  const url = website(company.website)
  const count = company.ratingCount ?? 0
  const score = count > 0 && isCompanyScore(company.employeeStars) ? company.employeeStars : null
  return <View>
    <View style={S.trail}>
      <Link asChild href="/"><Pressable accessibilityRole="link" style={S.crumb}><Text style={S.meta}>社区</Text></Pressable></Link>
      <ChevronRight size={13} color={colors.muted} accessible={false} />
      <Link asChild href="/search"><Pressable accessibilityRole="link" style={S.crumb}><Text style={S.meta}>找公司</Text></Pressable></Link>
      <ChevronRight size={13} color={colors.muted} accessible={false} />
      <Text numberOfLines={1} style={[S.meta, S.grow]}>{name}</Text>
      {company.reviewStatus === "reviewable" && <Link push asChild href={{ pathname: "/compare", params: { left: company.id } }}>
        <Pressable accessibilityRole="link" style={S.inline}>
          <ArrowLeftRight size={14} color={colors.orbit} accessible={false} />
          <Text style={S.link}>对比公司</Text>
        </Pressable>
      </Link>}
    </View>
    <View style={S.identity}>
      <CompanyMark id={company.id} name={company.name} shortName={name} size={44} />
      <View style={S.grow}>
        <View style={[S.row, { gap: 6 }]}>
          <Text accessibilityRole="header" style={S.name}>{name}</Text>
          {score == null ? <Text style={S.meta}>暂无评分</Text> : <CompanyScore score={score} />}
        </View>
        <View style={S.metadata}>
          <Pressable style={S.inline} accessibilityRole="button" accessibilityLabel="查看公司工作风格" onPress={showCulture}>
            <CultureBadge company={company} />
            <ChevronRight size={12} color={colors.orbit} accessible={false} />
          </Pressable>
          <Text style={S.meta} numberOfLines={1}>{[company.city, company.industry].filter(Boolean).join(" · ")}</Text>
          {!!company.size && <Text style={S.meta}>{company.size}</Text>}
          {company.claimedStatus === "claimed" && <Text style={S.meta}>企业已认证</Text>}
        </View>
      </View>
    </View>
    <View style={S.samples}>
      {score != null && <Text style={S.meta}>{count} 份评分{process.env.EXPO_PUBLIC_DEMO_RATINGS === "true" && "（含示例）"}</Text>}
      {!!company.reviewCount && <Pressable accessibilityRole="button" style={S.crumb} onPress={showReviews}>
        <Text style={S.meta}>{company.reviewCount} 条公开评价</Text>
      </Pressable>}
      {url && <Pressable accessibilityRole="link" style={[S.inline, { marginLeft: "auto" }]}
        onPress={() => { setLinkFailed(false); void Linking.openURL(url).catch(() => setLinkFailed(true)) }}>
        <Text style={S.meta}>官网</Text><ArrowUpRight size={14} color={colors.muted} accessible={false} />
      </Pressable>}
    </View>
    {linkFailed && <Text accessibilityRole="alert" style={S.meta}>暂时无法打开官网</Text>}
    <View style={S.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel="给公司打分" testID="company-rate"
        style={({ pressed }) => [S.action, pressed && S.pressed]} onPress={() => router.push(`/company/${company.id}/ratings`)}>
        <View style={S.rate}><Text style={[S.actionText, { color: colors.bg }]}>打分</Text></View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="写评价"
        style={({ pressed }) => [S.action, { flex: 1.12 }, pressed && S.pressed]}
        onPress={() => router.push({ pathname: "/submit", params: { companyId: company.id } })}>
        <PenLine color={colors.ink} size={14} accessible={false} />
        <Text style={S.actionText}>写评价</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="公司社区" testID="company-community"
        style={({ pressed }) => [S.action, { flex: 1.25 }, pressed && S.pressed]}
        onPress={() => router.push({ pathname: "/company/[id]/community", params: { id: company.id, name } })}>
        <MessagesSquare color={colors.ink} size={14} accessible={false} />
        <Text style={S.actionText}>公司社区</Text>
      </Pressable>
    </View>
    <Link push asChild href={{ pathname: "/company/[id]/colleagues", params: { id: company.id } }}>
      <Pressable accessibilityRole="link" accessibilityLabel={name + "同事圈，认证现任或曾任经历后加入"}>
        {({ pressed }) => <View style={[S.circle, pressed && S.pressed]}>
          <UsersRound color={colors.orbit} size={16} accessible={false} />
          <Text style={S.link}>加入同事圈</Text>
          <Text style={[S.meta, S.grow]}>认证现任或曾任经历后加入</Text>
          <ChevronRight color={colors.orbit} size={16} accessible={false} />
        </View>}
      </Pressable>
    </Link>
  </View>
}

const useStyles = themed(colors => StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  trail: { flexDirection: "row", gap: 6, alignItems: "center", minHeight: 44 },
  crumb: { minHeight: 44, justifyContent: "center" },
  inline: { flexDirection: "row", minHeight: 44, alignItems: "center", gap: 4 },
  identity: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 4 },
  name: { fontSize: 23, color: colors.ink, fontWeight: "700", lineHeight: 30, letterSpacing: -0.5, flexShrink: 1 },
  metadata: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 8, rowGap: 1, paddingTop: 2 },
  samples: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 12, minHeight: 44 },
  meta: { maxWidth: "100%", fontSize: 12, lineHeight: 20, color: colors.muted },
  actions: { flexDirection: "row", gap: 4, marginTop: 4 },
  action: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  rate: { backgroundColor: colors.orbit, width: "100%", minHeight: 32, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  actionText: { flexShrink: 1, color: colors.ink, fontSize: 13, lineHeight: 19, fontWeight: "600" },
  pressed: { opacity: 0.65 },
  circle: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, marginVertical: 4 },
  link: { color: colors.orbit, fontSize: 13, fontWeight: "600", lineHeight: 20 },
  breakdown: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.borderSoft, paddingTop: 12, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  label: { color: colors.ink, fontSize: 15, fontWeight: "600", lineHeight: 21 },
  axis: { minWidth: 68, fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  track: { flex: 1, backgroundColor: colors.surfaceHover, height: 4, borderRadius: RADIUS.sm },
  fill: { height: 4, borderRadius: RADIUS.sm, backgroundColor: colors.orbit },
  value: { textAlign: "right", color: colors.ink, fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  profile: { paddingBottom: 8, borderBottomColor: colors.borderSoft, borderBottomWidth: 1 },
  facts: { gap: 8, paddingVertical: 6 },
  heading: { fontSize: 14, fontWeight: "600", color: colors.ink },
  fact: { color: colors.muted, fontSize: 13, lineHeight: 19, minWidth: 64 },
  expand: { minHeight: 44, gap: 4, flexDirection: "row", alignItems: "center" },
  description: { color: colors.textSecondary, fontSize: 14, lineHeight: 23 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { maxWidth: "100%", color: colors.riskForeground, fontSize: 12, fontWeight: "500" },
}))
