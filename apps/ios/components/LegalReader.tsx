import { useCallback, useState } from "react"
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { useFocusEffect } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import policies from "../lib/legal.json"
import { themed } from "./Appearance"
import { Glass } from "./Glass"

export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || "support@sinanapp.cn"
type Policy = keyof typeof policies

// Present in place. Changing routes would clear the registration form on blur.
export function useLegalReader() {
  const [policy, setPolicy] = useState<Policy>()
  useFocusEffect(useCallback(() => () => setPolicy(undefined), []))
  function openPolicy(name: Policy) {
    Keyboard.dismiss()
    setPolicy(name)
  }
  return { openPolicy, reader: policy && <LegalReader policy={policy} close={() => setPolicy(undefined)} /> }
}

function LegalReader({ policy, close }: { policy: Policy; close: () => void }) {
  const { title, body } = policies[policy]
  const insets = useSafeAreaInsets()
  const S = useStyles()
  return <Modal animationType="slide" onRequestClose={close}>
    <View style={S.container} accessibilityViewIsModal>
      <View style={[S.header, { paddingTop: insets.top + 6 }]}>
        <Glass kind="board" radius={0} />
        <Text accessibilityRole="header" style={S.title}>{title}</Text>
        <Pressable accessibilityRole="button" onPress={close} style={S.close}>
          <Text style={S.label}>关闭</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={[S.content, { paddingBottom: insets.bottom + 32 }]}>
        {body.map(({ tag, text }, i) => tag === "h2"
          ? <Text key={i} accessibilityRole="header" style={S.heading}>{text}</Text>
          : <Text key={i} selectable style={i === 0 ? S.date : S.body}>{text.replace("{{supportEmail}}", () => SUPPORT_EMAIL)}</Text>)}
      </ScrollView>
    </View>
  </Modal>
}

const useStyles = themed(colors => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.borderSoft },
  title: { flex: 1, color: colors.ink, fontSize: 19, fontWeight: "700" },
  close: { minHeight: 44, minWidth: 48, alignItems: "center", justifyContent: "center" },
  label: { color: colors.primaryDark, fontSize: 16, fontWeight: "600" },
  content: { paddingHorizontal: 20, paddingTop: 18, gap: 10, maxWidth: 700, width: "100%", alignSelf: "center" },
  date: { color: colors.textSecondary, fontSize: 13, lineHeight: 20 },
  heading: { color: colors.ink, marginTop: 12, fontSize: 18, lineHeight: 26, fontWeight: "700" },
  body: { color: colors.textSecondary, fontSize: 15, lineHeight: 25 },
}))
