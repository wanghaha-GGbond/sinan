import type { Ref } from "react"
import { TextInput, StyleSheet, type TextInputProps, type ViewStyle } from "react-native"
import { RADIUS } from "../theme"
import { themed, useColors } from "./Appearance"

type Props = TextInputProps & {
  ref?: Ref<TextInput>
  containerStyle?: ViewStyle
}

export function SolidInput({ containerStyle, style, ...props }: Props) {
  const S = useStyles()
  const COLORS = useColors()
  return (
    <TextInput
      placeholderTextColor={COLORS.mutedLight}
      style={[S.input, style]}
      {...props}
    />
  )
}

const useStyles = themed(COLORS => StyleSheet.create({
  input: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceMuted,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    color: COLORS.ink,
  },
}))
