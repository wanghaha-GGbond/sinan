import { useState } from "react"
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native"
import { ChevronRight, LocateFixed, MapPin } from "lucide-react-native"
import { suggestCity, type Suggestion } from "../lib/citySuggestion"
import { themed, useColors } from "./Appearance"

export function CitySuggestion({ choices, select }: { choices: string[]; select: (city: string) => void }) {
  const [selection, setSelection] = useState<Suggestion | "loading">()
  const colors = useColors()
  const styles = useStyles()
  const loading = selection === "loading"
  const city = selection && !loading && "city" in selection ? selection.city : undefined
  const error = selection && !loading && "message" in selection ? selection.message : undefined
  const label = city ? "查看" + city + "的公司" : loading ? "正在定位…" : "定位当前城市"

  // Only this button can apply a result. A late position after closing this
  // sheet or manually choosing another city cannot replace the user's choice.
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={loading || !choices.length}
    accessibilityState={{ busy: loading, disabled: loading || !choices.length }}
    style={({ pressed }) => [styles.box, pressed && { opacity: 0.65 }]}
    onPress={async () => {
      if (city) return select(city)
      setSelection("loading")
      setSelection(await suggestCity(choices))
    }}>
    {loading ? <ActivityIndicator color={colors.orbit} /> : city ?
      <MapPin size={20} color={colors.orbit} /> : <LocateFixed size={20} color={colors.orbit} />}
    <View style={styles.copy} accessibilityLiveRegion="polite">
      <Text style={styles.title}>{label}</Text>
      <Text style={styles.hint}>{error || (city ? "根据大致位置推荐，也可以在下方改选。" : "仅在本机估算，确认后按城市推荐公司。")}</Text>
    </View>
    <ChevronRight color={colors.muted} size={16} />
  </Pressable>
}

const useStyles = themed(colors => StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", padding: 14, gap: 10, marginBottom: 10, borderRadius: 16, backgroundColor: colors.surfaceMuted },
  copy: { flex: 1, gap: 3 },
  title: { fontSize: 15, lineHeight: 22, fontWeight: "600", color: colors.orbit },
  hint: { fontSize: 12, lineHeight: 18, color: colors.muted },
}))
