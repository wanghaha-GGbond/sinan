import { useCallback, useEffect, useState, type ComponentProps } from "react"
import { AppState, Pressable, StyleSheet, View } from "react-native"
import { Eye, EyeOff } from "lucide-react-native"
import { feedback, pressStyle } from "../lib/haptics"
import { useColors } from "./Appearance"
import { SolidInput } from "./SolidInput"

type PasswordField = "密码" | "确认密码"

// Keep at most one field visible, and never restore visibility after an
// interruption (including a trip to Mail to retrieve the verification code).
export function usePasswordVisibility() {
  const [visible, setVisible] = useState<PasswordField>()
  const conceal = useCallback(() => setVisible(undefined), [])
  useEffect(() => {
    if (!visible) return
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") conceal()
    })
    return () => subscription?.remove()
  }, [visible, conceal])
  return { visible, setVisible, conceal }
}

type Props = ComponentProps<typeof SolidInput> & {
  accessibilityLabel: PasswordField
  visibility: ReturnType<typeof usePasswordVisibility>
}

export function PasswordInput({ visibility, accessibilityLabel, style, onChangeText, ...props }: Props) {
  const colors = useColors()
  const disabled = !props.value || props.editable === false
  const revealed = !disabled && visibility.visible === accessibilityLabel
  const Icon = revealed ? EyeOff : Eye
  return <View style={styles.container}>
    <SolidInput {...props} accessibilityLabel={accessibilityLabel} style={[style, styles.input]}
      secureTextEntry={!revealed} autoCapitalize="none" autoCorrect={false} spellCheck={false}
      blurOnSubmit={false}
      onFocus={() => { if (!revealed) visibility.conceal() }}
      onChangeText={value => {
        if (!value) visibility.conceal()
        onChangeText?.(value)
      }} />
    <Pressable accessibilityRole="button" accessibilityLabel={(revealed ? "隐藏" : "显示") + accessibilityLabel}
      accessibilityState={{ disabled }} disabled={disabled}
      onPress={() => {
        visibility.setVisible(revealed ? undefined : accessibilityLabel)
        feedback("selection")
      }}
      style={({ pressed }) => [styles.toggle, pressStyle(pressed, disabled)]}>
      <Icon size={20} color={revealed ? colors.primary : colors.muted} />
    </Pressable>
  </View>
}

const styles = StyleSheet.create({
  container: { justifyContent: "center" },
  input: { paddingRight: 50 },
  toggle: { position: "absolute", right: 3, height: 44, width: 44, justifyContent: "center", alignItems: "center" },
})
