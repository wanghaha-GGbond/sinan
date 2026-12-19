import { Pressable, StyleSheet, Text, type PressableProps } from "react-native"
import { COLORS } from "../theme"

type ButtonProps = Omit<PressableProps, "style"> & { label: string; active?: boolean; wide?: boolean }
export function Action({ label, active, wide, ...props }: ButtonProps) {
  return <Pressable accessibilityRole="button" {...props}
    style={({ pressed }) => [S.button, active && S.active, wide && { flexGrow: 1 }, (pressed || props.disabled) && { opacity: 0.55 }]}>
    <Text style={[S.action, active && { color: "white" }]}>{label}</Text>
  </Pressable>
}
export const S = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.surface },
  body: { gap: 16, padding: 16, paddingBottom: 32, width: "100%", maxWidth: 760, alignSelf: "center" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  panel: { padding: 14, gap: 12, borderRadius: 18, backgroundColor: "#edf6f0" },
  card: { padding: 15, gap: 10, borderRadius: 16, backgroundColor: "white", borderColor: "#e2e7e5", borderWidth: 1 },
  input: { paddingHorizontal: 12, paddingVertical: 10, minHeight: 46, fontSize: 16, backgroundColor: "white", borderRadius: 11, color: COLORS.ink, borderColor: "#d7dfdb", borderWidth: 1 },
  title: { color: COLORS.ink, fontWeight: "700", fontSize: 25 },
  name: { color: COLORS.ink, fontWeight: "700", fontSize: 17, lineHeight: 24 },
  text: { color: COLORS.textSecondary, fontSize: 15, lineHeight: 23 },
  meta: { color: "#596765", fontSize: 13, lineHeight: 19 },
  green: { color: "#096447", fontSize: 14, lineHeight: 20, fontWeight: "700" },
  error: { color: COLORS.danger, fontSize: 14 },
  button: { borderRadius: 12, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, backgroundColor: "#e9f5ee" },
  action: { color: "#106548", fontSize: 14, fontWeight: "600" },
  active: { backgroundColor: "#096447" },
})
