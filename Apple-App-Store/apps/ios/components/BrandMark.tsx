import { brandMark } from "@sinan/shared"
import Svg, { Path } from "react-native-svg"
import { useColors } from "./Appearance"

export function BrandMark({ size = 31 }: { size?: number }) {
  const colors = useColors()
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessible={false}>
      <Path d={brandMark.buildings} fill={colors.ink} />
      <Path d={brandMark.person} fill={colors.ink} />
    </Svg>
  )
}
