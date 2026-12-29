import { useState } from "react"
import { Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native"
import { X } from "lucide-react-native"
import { axes, planets, trait, type Code } from "@sinan/shared/cbti-atlas"
import { themed, useColors } from "./Appearance"
import { PersonaPlanet } from "./PersonaPlanet"

// Build the exact preview and outbound content from a public atlas entry only.
export function PersonaShare({ code, close }: { code: Code; close: () => void }) {
  const S = useStyles()
  const colors = useColors()
  const [status, setStatus] = useState("")
  const [name, lines] = planets[code]
  const message = ["在场 · 工位人设", name + " / " + code, lines.join(""), axes.map((_, i) => trait(code, i)).join(" · ")].join("\n")
  const copy = Platform.OS === "web" && (typeof navigator === "undefined" || !navigator.share)

  async function send() {
    setStatus("")
    try {
      if (copy) {
        await navigator.clipboard.writeText(message)
        setStatus("已复制人设文字")
      } else if (Platform.OS === "web") {
        await navigator.share({ text: message })
        close()
      } else {
        const result = await Share.share({ message })
        if (result.action === Share.sharedAction) close()
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return
      setStatus("可以直接选取上方文字，手动复制分享。")
    }
  }

  return <Modal transparent visible animationType="fade" onRequestClose={close}>
    <View style={S.dimmer}>
      <View style={S.dialog} accessibilityViewIsModal>
        <View style={S.row}>
          <Text accessibilityRole="header" style={S.title}>分享人设</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="关闭" onPress={close} style={S.close}>
            <X size={19} color={colors.muted} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={S.body}>
          <PersonaPlanet code={code} size={144} />
          <Text selectable style={S.message}>{message}</Text>
          <Text style={S.note}>只分享上方文字，不含答题记录、账号或公司信息。</Text>
        </ScrollView>
        {!!status && <Text accessibilityLiveRegion="polite" style={S.note}>{status}</Text>}
        <Pressable accessibilityRole="button" style={({ pressed }) => [S.send, pressed && S.pressed]} onPress={send}>
          <Text style={S.sendText}>{copy ? "复制人设文字" : "分享文字"}</Text>
        </Pressable>
      </View>
    </View>
  </Modal>
}

const useStyles = themed(c => StyleSheet.create({
  dimmer: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(5,7,10,.74)", padding: 18 },
  dialog: { backgroundColor: c.surface, width: "100%", maxWidth: 400, maxHeight: "90%", borderColor: c.border, padding: 18, paddingTop: 10, borderRadius: 24, borderWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 17, fontWeight: "600", color: c.ink },
  close: { alignItems: "center", justifyContent: "center", height: 44, width: 44, marginRight: -8 },
  body: { alignItems: "center", paddingBottom: 10 },
  message: { color: c.ink, fontSize: 15, lineHeight: 26, textAlign: "center" },
  note: { color: c.muted, fontSize: 12, lineHeight: 19, textAlign: "center", marginTop: 10 },
  send: { marginTop: 12, borderRadius: 24, alignItems: "center", justifyContent: "center", minHeight: 48, backgroundColor: c.primary },
  pressed: { opacity: 0.65 },
  sendText: { fontSize: 15, fontWeight: "600", color: c.onPrimary },
}))
