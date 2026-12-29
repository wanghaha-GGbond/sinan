import { Pressable, StyleSheet, Text, type PressableProps } from "react-native"
import { themed } from "./Appearance"
import { pressStyle } from "../lib/haptics"

type ButtonProps = Omit<PressableProps, "style"> & { label: string; active?: boolean; accent?: boolean; wide?: boolean }

export function Action({ label, active, accent, wide, ...props }: ButtonProps) {
  const S = useDirectoryStyles()
  return <Pressable accessibilityRole="button" aria-pressed={props.accessibilityState?.selected} {...props}
    accessibilityState={{ ...props.accessibilityState, disabled: !!props.disabled }}
    style={({ pressed }) => [S.button, active && S.active, accent && S.accent, wide && { flexGrow: 1 }, pressStyle(pressed, !!props.disabled)]}>
    <Text style={[S.action, active && S.selectedText, accent && S.accentText]}>{label}</Text>
  </Pressable>
}

export const useDirectoryStyles = themed(colors => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { gap: 16, padding: 16, paddingBottom: 36, width: "100%", maxWidth: 760, alignSelf: "center" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  panel: { padding: 14, gap: 12, borderRadius: 18, backgroundColor: colors.surfaceMuted },
  card: { padding: 15, gap: 10, borderRadius: 18, backgroundColor: colors.card, borderColor: colors.borderSoft, borderWidth: 1 },
  input: { paddingHorizontal: 12, paddingVertical: 10, minHeight: 46, fontSize: 16, backgroundColor: colors.surface, borderRadius: 13, color: colors.ink, borderColor: colors.border, borderWidth: 1 },
  title: { color: colors.ink, fontWeight: "700", fontSize: 25, flexShrink: 1 },
  name: { color: colors.ink, fontWeight: "700", fontSize: 17, lineHeight: 24 },
  text: { color: colors.textSecondary, fontSize: 15, lineHeight: 23 },
  meta: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  emphasis: { color: colors.primaryForeground, fontSize: 14, lineHeight: 20, fontWeight: "700" },
  error: { color: colors.danger, fontSize: 14, lineHeight: 21 },
  button: { borderRadius: 24, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, backgroundColor: colors.surfaceHover },
  action: { color: colors.ink, fontSize: 14, fontWeight: "600" },
  active: { backgroundColor: colors.primary },
  selectedText: { color: colors.onPrimary },
  accent: { backgroundColor: "#1465DE" },
  accentText: { color: "#FFFFFF" },
}))
