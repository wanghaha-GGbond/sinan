import { useState } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import { Link, router } from "expo-router"
import { ArrowUpRight, ChevronDown, ChevronUp } from "lucide-react-native"
import { describeWorkStyle, isCBTIProfile, isCBTIProgress, workStyleQuestions, type CBTIProfile, type CBTIProgress, type WorkStyle } from "@sinan/shared"
import { themed, useColors } from "./Appearance"

type Culture = { cbti?: CBTIProfile; cbtiProgress?: CBTIProgress }

function published(value?: CBTIProfile) {
  return isCBTIProfile(value) ? value : undefined
}

export function cultureLabel({ cbti, cbtiProgress }: Culture) {
  const profile = published(cbti)
  if (!profile) return isCBTIProgress(cbtiProgress) && cbtiProgress.tied ? "MBTI · 持平" : "MBTI · 征集中"
  return "MBTI " + profile.code + (profile.generatedBy === "mock" ? " 示例" : profile.generatedBy === "ai" ? " · AI 生成" : "")
}

export function CultureBadge({ company }: { company: Culture }) {
  const S = useStyles()
  return <Text style={S.badge}>{cultureLabel(company)}</Text>
}

export function CompanyCulture({ company }: { company: Culture & { id: string } }) {
  const S = useStyles()
  const colors = useColors()
  const profile = published(company.cbti)
  const progress = isCBTIProgress(company.cbtiProgress) ? company.cbtiProgress : undefined
  const [open, setOpen] = useState(false)
  const ExpandIcon = open ? ChevronUp : ChevronDown
  const minimum = progress?.minimum
  const count = workStyleQuestions.filter(q => progress?.ready?.[q.key] === true).length
  const note = profile?.summary || (progress?.tied
    ? "部分维度的两种选择票数相同，暂不确定类型。"
    : minimum ? `每项至少需要 ${minimum} 人回答，目前有 ${count} 项达到门槛。` : "工作节奏、管理、成长和协作，哪种更像你所在的团队？")
  return <View style={S.companyPanel}>
    <Pressable accessibilityRole="button" accessibilityLabel="公司 MBTI 详情" accessibilityState={{ expanded: open }}
      aria-expanded={open} onPress={() => setOpen(!open)} style={S.toggle}>
      <Text style={[S.companyTitle, S.grow]}>{profile?.title || (progress?.tied ? "工作风格 · 意见相持" : "工作风格征集中")}</Text>
      <ExpandIcon size={16} color={colors.muted} accessible={false} />
    </Pressable>
    <Text style={S.summary}>{note}</Text>
    {open && <View style={S.grid}>
      {workStyleQuestions.map(q => {
        const choice = q.choices.find(option => option.value === profile?.axes[q.key])
        return <View key={q.key} style={S.fact}>
          <Text style={S.meta}>{q.axis}</Text>
          <Text style={S.value}>{choice?.label || (progress?.ready?.[q.key] ? "样本已足" : "征集中")}</Text>
          {!!choice && <Text style={S.meta}>{choice.description}</Text>}
        </View>
      })}
    </View>}
    <View style={S.links}>
      <Link push asChild href={{ pathname: "/cbti", params: { company: company.id } }}>
        <Pressable accessibilityRole="link" testID="cbti-company-link" style={S.link}>
          <Text style={S.companyAction}>测我的工位人设</Text>
          <ArrowUpRight size={14} color={colors.orbit} accessible={false} />
        </Pressable>
      </Link>
      <Pressable accessibilityRole="button" style={S.link}
        onPress={() => router.push({ pathname: "/company/[id]/ratings", params: { id: company.id, section: "culture" } })}>
        <Text style={[S.companyAction, { color: colors.textSecondary }]}>回答 4 题，分享工作感受</Text>
      </Pressable>
    </View>
  </View>
}

export function MyWorkStyle({ value }: { value: WorkStyle }) {
  const S = useStyles()
  const result = describeWorkStyle(value)
  return <View style={[S.panel, { paddingBottom: 16 }]} accessibilityLiveRegion="polite">
    <Text style={S.caption}>你眼中的团队 · 个人感受</Text>
    <View style={S.toggle}>
      <Text style={[S.title, S.grow]}>{result.title}</Text>
      <Text style={S.code}>{result.code}</Text>
    </View>
    <Text style={S.text}>{result.summary}</Text>
  </View>
}

const useStyles = themed(colors => StyleSheet.create({
  panel: { backgroundColor: colors.orbitSoft, borderRadius: 18, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4, gap: 6 },
  badge: { fontSize: 12, lineHeight: 18, fontWeight: "600", color: colors.orbit },
  companyPanel: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSoft },
  companyTitle: { fontSize: 15, lineHeight: 21, fontWeight: "600", color: colors.ink },
  companyAction: { fontSize: 13, lineHeight: 19, fontWeight: "500", color: colors.orbit },
  summary: { color: colors.textSecondary, fontSize: 13, lineHeight: 20 },
  title: { fontSize: 19, lineHeight: 26, color: colors.ink, fontWeight: "800" },
  code: { fontSize: 23, fontWeight: "800", color: colors.orbit, letterSpacing: 1 },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  toggle: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: 8 },
  caption: { fontSize: 14, lineHeight: 21, fontWeight: "700", color: colors.orbit, flexShrink: 1 },
  text: { fontSize: 15, lineHeight: 23, color: colors.inkSoft },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  fact: { minWidth: 100, flexBasis: "46%", flexGrow: 1, borderRadius: 12, backgroundColor: colors.card, padding: 10, gap: 3 },
  value: { color: colors.ink, fontSize: 14, lineHeight: 20, fontWeight: "600" },
  meta: { fontSize: 12, lineHeight: 18, color: colors.muted },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, alignItems: "center" },
  link: { flexDirection: "row", minHeight: 44, alignItems: "center", gap: 5 },
}))
