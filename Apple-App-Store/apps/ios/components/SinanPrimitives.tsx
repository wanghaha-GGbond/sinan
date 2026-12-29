import { BrandMark } from "./BrandMark"
import { ReactNode } from "react"
import { View, Text, StyleSheet, TouchableOpacity, type ViewStyle } from "react-native"
import { router } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { RADIUS } from "../theme"
import { themed } from "./Appearance"

export function ScoreChip({ score, compact }: { score: number | string; compact?: boolean }) {
  const S = useStyles()
  return (
    <View style={[S.scoreChip, compact && S.scoreChipCompact]}>
      <Text style={[S.scoreText, compact && S.scoreTextCompact]}>{score}</Text>
    </View>
  )
}

export function MetricPill({ label, value, style }: { label: string; value: string | number; style?: ViewStyle }) {
  const S = useStyles()
  return (
    <View style={[S.metricPill, style]}>
      <Text style={S.metricLabel}>{label}</Text>
      <Text style={S.metricValue}>{value}</Text>
    </View>
  )
}

export function TagPill({ children, tone = "neutral" }: { children: ReactNode; tone?: "match" | "neutral" | "risk" | "positive" }) {
  const tagStyles = useTagStyles()
  const tagTextStyles = useTagTextStyles()
  const S = useStyles()
  return (
    <View style={[S.tag, tagStyles[tone]]}>
      <Text style={[S.tagText, tagTextStyles[tone]]}>{children}</Text>
    </View>
  )
}

export function SolidTopbar({
  title,
  subtitle,
  right,
  back,
  onBack,
}: {
  title: string
  subtitle?: string
  right?: ReactNode
  back?: boolean
  onBack?: () => void
}) {
  const S = useStyles()
  const insets = useSafeAreaInsets()

  return (
    <View style={S.topbar}>
      <View style={[S.topbarInner, { paddingTop: Math.max(8, insets.top + 4) }]}>
        {back ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="返回"
            onPress={onBack ?? (() => router.canGoBack() ? router.back() : router.replace("/"))}
            style={S.backButton}
          >
            <Text style={S.backText}>‹</Text>
          </TouchableOpacity>
        ) : (
          <BrandMark />
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={S.topbarTitle} numberOfLines={1}>{title}</Text>
          {subtitle ? <Text style={S.topbarSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        {right ? <View style={S.rightSlot}>{right}</View> : null}
      </View>
    </View>
  )
}

const useTagStyles = themed(COLORS => StyleSheet.create({
  match: { backgroundColor: COLORS.primarySoft },
  neutral: { backgroundColor: COLORS.surfaceHover },
  risk: { backgroundColor: COLORS.riskSoft },
  positive: { backgroundColor: COLORS.primarySoft },
}))

const useTagTextStyles = themed(COLORS => StyleSheet.create({
  match: { color: COLORS.primaryForeground },
  neutral: { color: COLORS.inkSoft },
  risk: { color: COLORS.riskForeground },
  positive: { color: COLORS.primaryForeground },
}))

const useStyles = themed(COLORS => StyleSheet.create({
  scoreChip: {
    minWidth: 54, height: 42, borderRadius: RADIUS.lg,
    backgroundColor: COLORS.primarySoft, alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: COLORS.border,
  },
  scoreChipCompact: { minWidth: 46, height: 34, borderRadius: RADIUS.md },
  scoreText: { fontSize: 18, fontWeight: "900", color: COLORS.primary },
  scoreTextCompact: { fontSize: 15 },
  metricPill: {
    flex: 1, minHeight: 62, borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surfaceHover, paddingHorizontal: 12, paddingVertical: 10,
    justifyContent: "center",
  },
  metricLabel: { fontSize: 11, color: COLORS.muted, marginBottom: 4 },
  metricValue: { fontSize: 14, fontWeight: "800", color: COLORS.inkSoft },
  tag: {
    borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5,
    alignSelf: "flex-start",
  },
  tagText: { fontSize: 11, fontWeight: "700" },
  topbar: {
    backgroundColor: COLORS.bg,
    borderBottomWidth: 1,
    borderColor: COLORS.borderSoft,

  },
  topbarInner: {
    minHeight: 58, paddingTop: 8, paddingHorizontal: 16, paddingBottom: 8,
    flexDirection: "row", alignItems: "center", gap: 10,
  },
  backButton: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.surfaceHover,
    alignItems: "center", justifyContent: "center",
  },
  backText: { color: COLORS.ink, fontSize: 28, fontWeight: "500", marginTop: -2 },
  topbarTitle: { fontSize: 18, fontWeight: "800", color: COLORS.ink },
  topbarSubtitle: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  rightSlot: { flexShrink: 0 },
}))
