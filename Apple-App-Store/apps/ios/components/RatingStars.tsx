import { Pressable, StyleSheet, View } from "react-native"
import { Star, StarHalf } from "lucide-react-native"
import { starValues } from "@sinan/shared"
import { feedback } from "../lib/haptics"
import { useColors } from "./Appearance"

export const halfStarHint = "点左半颗选半星，点右半颗选整星"
const wholeStars = starValues.filter(Number.isInteger)

export function RatingStarIcon({ fill, size }: { fill: 0 | 0.5 | 1; size: number }) {
  const colors = useColors()
  return <View pointerEvents="none" style={{ width: size, height: size }}>
    <Star accessible={false} size={size} strokeWidth={1.6} color={fill ? colors.gold : colors.muted}
      fill={fill === 1 ? colors.gold : "none"} />
    {fill === 0.5 && <StarHalf accessible={false} style={StyleSheet.absoluteFill} size={size}
      strokeWidth={1.6} color={colors.gold} fill={colors.gold} />}
  </View>
}

type Props = {
  label: string
  value: number
  onChange: (value: number) => void
  disabled?: boolean
  overall?: boolean
}

export function RatingStars({ label, value, onChange, disabled = false, overall }: Props) {
  const colors = useColors()
  function choose(score: number) {
    if (disabled || value === score) return
    onChange(score)
    feedback("selection")
  }
  // Separate native buttons make both halves available to keyboard and VoiceOver
  // without inferring touch coordinates from synthesized accessibility presses.
  return <View style={[styles.row, disabled && { opacity: 0.52 }]}>
    {wholeStars.map(n => <View key={n} style={styles.star}>
      {[n - 0.5, n].map(score => <Pressable key={score}
        accessibilityRole="button" accessibilityLabel={label + " " + score + " 星"}
        aria-pressed={value === score} accessibilityState={{ selected: value === score, disabled }}
        disabled={disabled} onPress={() => choose(score)}
        style={({ pressed }) => [styles.half, pressed && { backgroundColor: colors.orbitSoft }]} />)}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.icon]}>
        <RatingStarIcon fill={value >= n ? 1 : value === n - 0.5 ? 0.5 : 0} size={overall ? 30 : 23} />
      </View>
    </View>)}
  </View>
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", width: 240, maxWidth: "100%" },
  star: { flexDirection: "row", flex: 1, height: 44 },
  half: { flex: 1, borderRadius: 8 },
  icon: { justifyContent: "center", alignItems: "center" },
})
