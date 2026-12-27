import { useId } from "react"
import { StyleSheet } from "react-native"
import Svg, { Defs, LinearGradient, Path, Rect, Stop, SvgXml } from "react-native-svg"
import { rankingCup } from "@sinan/shared"
import { useAppearance } from "./Appearance"

const star = "M24 3 Q25 3 26 5 L31 16 L44 18 Q47 18 45 21 L35 30 L37 43 Q37 46 34 44 L24 39 L13 44 Q10 46 11 43 L13 30 L3 21 Q1 18 4 18 L17 16 L22 5 Q23 3 24 3Z"

// SVG paint servers share a namespace in Expo Web, including screens on the back stack.
function usePaintId() {
  return "medal" + useId().replace(/[^a-zA-Z0-9]/g, "")
}

export function RatingStar({ selected }: { selected: boolean }) {
  const id = usePaintId()
  const night = useAppearance().mode === "dark"
  const stops = selected ? ["#FFFAC4", "#FFE474", "#FBB523", "#F5A700"]
    : night ? ["#7C899D", "#606C7C", "#3D485B", "#2E3544"] : ["#EFF2F9", "#DCE1E9", "#B3BBCA", "#A3ADBC"]
  return <Svg accessible={false} width={42} height={42} viewBox="0 0 48 48">
    <Defs><LinearGradient id={id} x1="30%" y1="0%" x2="56%" y2="95%">
      {stops.map((color, i) => <Stop key={i} offset={i / 3} stopColor={color} />)}
    </LinearGradient></Defs>
    <Path d={star} fill={"url(#" + id + ")"} stroke={selected ? "#EFA623" : night ? "#8591A2" : "#939EAF"} />
    <Path d="M24 5L26 25L5 20L18 18Z M26 25L35 42L24 37L13 42Z" fill="#fff" opacity={0.28} />
    <Path d="M24 5L30 17L43 20L26 25Z" fill="#fff" opacity={0.13} />
  </Svg>
}

export function RankingLight() {
  const id = usePaintId()
  const night = useAppearance().mode === "dark"
  return <Svg accessible={false} pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%">
    <Defs>
      <LinearGradient id={id} x1="0%" y1="0%" x2="97%" y2="100%">
        <Stop offset="0%" stopColor={night ? "#141A27" : "#F1F5FF"} />
        <Stop offset="47%" stopColor={night ? "#1C2B47" : "#D8E6FF"} />
        <Stop offset="100%" stopColor={night ? "#101720" : "#E7F6FF"} />
      </LinearGradient>
    </Defs>
    <Rect width="100%" height="100%" rx={18} fill={"url(#" + id + ")"} />
  </Svg>
}

export function CompanyTrophy() {
  const id = usePaintId()
  return <SvgXml xml={rankingCup.replace(/cup-/g, id)} width={84} height={84} accessible={false} />
}
