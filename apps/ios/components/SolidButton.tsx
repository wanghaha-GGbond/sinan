import { TouchableOpacity, Text, StyleSheet, type ViewStyle, type TextStyle } from "react-native"
import { useColors } from "./Appearance"

type ButtonVariant = "primary" | "secondary" | "dark" | "ghost" | "risk"
type ButtonSize = "sm" | "md" | "lg"

type Props = {
  title: string
  onPress?: () => void
  variant?: ButtonVariant
  size?: ButtonSize
  disabled?: boolean
  selected?: boolean
  style?: ViewStyle | ViewStyle[]
  textStyle?: TextStyle
  /** RN testID — useful for E2E tests and Detox. Forwarded to TouchableOpacity. */
  testID?: string
}

export function SolidButton({
  title,
  onPress,
  variant = "primary",
  size = "md",
  disabled,
  selected,
  style,
  textStyle,
  testID,
}: Props) {
  const colors = useColors()
  const variantStyles: Record<ButtonVariant, ViewStyle> = {
    primary: { backgroundColor: colors.primary },
    secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    dark: { backgroundColor: colors.dark },
    ghost: { backgroundColor: "transparent" },
    risk: { backgroundColor: colors.riskSoft },
  }
  const textColors = {
    primary: colors.onPrimary,
    secondary: colors.ink,
    dark: "#FFFFFF",
    ghost: colors.muted,
    risk: colors.riskForeground,
  }

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      aria-pressed={selected}
      accessibilityState={{ disabled: Boolean(disabled), selected }}
      activeOpacity={0.7}
      testID={testID}
      style={[
        S.base,
        S[size],
        variantStyles[variant],
        disabled && S.disabled,
        style,
      ]}
    >
      <Text
        style={[
          S.text,
          S[`text_${size}` as keyof typeof S] as TextStyle,
          { color: textColors[variant] },
          textStyle,
        ]}
      >
        {title}
      </Text>
    </TouchableOpacity>
  )
}

const S = StyleSheet.create({
  base: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 24,
    flexDirection: "row",
    gap: 4,
  },
  // Keep every native-web-facing action at Apple's 44pt minimum hit target.
  sm: { minHeight: 44, paddingHorizontal: 12 },
  md: { minHeight: 44, paddingHorizontal: 16 },
  lg: { minHeight: 48, paddingHorizontal: 20 },
  text: {
    fontWeight: "700",
  },
  text_sm: { fontSize: 13 },
  text_md: { fontSize: 14 },
  text_lg: { fontSize: 16 },
  disabled: {
    opacity: 0.5,
  },
})
