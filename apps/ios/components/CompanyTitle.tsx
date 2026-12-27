import { StyleSheet, Text, View } from "react-native"
import { Star } from "lucide-react-native"
import { themed, useAppearance } from "./Appearance"

type Score = { score?: number | null }

// Published averages also include legacy reviews converted from a 0–10 scale.
export function isCompanyScore(score: Score["score"]): score is number {
  return typeof score === "number" && score >= 0 && score <= 5
}

export function CompanyScore({ score }: Score) {
  const S = useStyles()
  const { mode } = useAppearance()
  if (!isCompanyScore(score)) return null
  const color = mode === "dark" ? "#F1BE63" : "#CB881B"
  return <View accessible accessibilityLabel={score.toFixed(1) + " 分，满分 5 分"} style={S.score}>
    <Star size={13} color={color} fill={color} strokeWidth={1.5} accessible={false} />
    <Text style={S.number}>{score.toFixed(1)}</Text>
  </View>
}

export function CompanyTitle({ name, score, heading }: Score & { name: string; heading?: boolean }) {
  const S = useStyles()
  return <View style={S.row}>
    <Text accessibilityRole={heading ? "header" : undefined} numberOfLines={heading ? undefined : 2}
      style={[S.name, heading && S.heading]}>{name}</Text>
    <CompanyScore score={score} />
  </View>
}

const useStyles = themed(colors => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 7, minWidth: 0 },
  name: { color: colors.ink, fontSize: 16, lineHeight: 22, fontWeight: "600", flexShrink: 1 },
  heading: { fontSize: 18, lineHeight: 25, fontWeight: "700" },
  score: { flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 0 },
  number: { color: colors.inkSoft, fontSize: 14, lineHeight: 20, fontWeight: "600", fontVariant: ["tabular-nums"] },
}))
