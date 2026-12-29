import type { ReactNode } from "react"
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { X } from "lucide-react-native"
import { themed, useColors } from "./Appearance"

export function ReviewActionSheet({ title, closeLabel, onClose, children, busy }: {
  title: string
  closeLabel: string
  onClose: () => void
  children: ReactNode
  busy: boolean
}) {
  const S = useStyles()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  return <Modal visible transparent animationType="none" onRequestClose={() => { if (!busy) onClose() }}>
    <KeyboardAvoidingView style={[S.overlay, { paddingTop: insets.top + 12 }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Pressable accessible={false} disabled={busy} onPress={onClose} style={StyleSheet.absoluteFill} />
      <View style={[S.panel, { paddingBottom: Math.max(insets.bottom, 12) }]} accessibilityViewIsModal>
        <View style={S.heading}>
          <Text accessibilityRole="header" style={S.title}>{title}</Text>
          <TouchableOpacity disabled={busy} accessibilityLabel={closeLabel} accessibilityRole="button" onPress={onClose} style={S.close}>
            <X color={colors.muted} size={20} />
          </TouchableOpacity>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={S.content}>
          {children}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>
}

const useStyles = themed(colors => StyleSheet.create({
  overlay: { flex: 1, alignItems: "center", justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.60)" },
  panel: { maxWidth: 560, width: "100%", maxHeight: "100%", flexShrink: 1, backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: colors.border },
  heading: { flexDirection: "row", alignItems: "center", paddingLeft: 18, paddingRight: 6, paddingTop: 6, paddingBottom: 4 },
  title: { flex: 1, fontSize: 18, fontWeight: "800", color: colors.ink },
  close: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  content: { paddingHorizontal: 18, paddingBottom: 6, gap: 14 },
}))
