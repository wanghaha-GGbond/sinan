import { View, StyleSheet, type ViewStyle } from "react-native"
import { themed } from "./Appearance"

type CardVariant = "default" | "subtle" | "elevated" | "emerald" | "hero" | "risk"

type Props = {
  children: React.ReactNode
  variant?: CardVariant
  style?: ViewStyle | ViewStyle[]
  testID?: string
}

export function SolidCard({ children, variant = "default", style, testID }: Props) {
  const S = useStyles()
  return (
    <View testID={testID} style={[S.base, S[variant], style]}>
      {children}
    </View>
  )
}

const useStyles = themed(colors => StyleSheet.create({
  base: {
    backgroundColor: colors.surface, borderRadius: 20,
    borderWidth: 1, borderColor: colors.borderSoft,
  },
  default: {},
  subtle: { backgroundColor: colors.surfaceMuted, borderWidth: 0 },
  elevated: { backgroundColor: colors.card, borderColor: colors.border },
  emerald: { backgroundColor: colors.primarySoft },
  hero: { backgroundColor: colors.surfaceHover },
  risk: { backgroundColor: colors.riskSoft },
}))
