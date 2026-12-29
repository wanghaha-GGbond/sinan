import { memo, useId } from "react"
import { StyleSheet } from "react-native"
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg"
import { useAppearance } from "./Appearance"

// Mirror the V1.6 company-experience palette on native and web. Only the
// board draws the two pools of light. Rows let those colours show through.
const surfaces = {
  dark: {
    board: ["#111620", "#181E30", "#10151E"],
    gold: ["#24222A", "#30291D", "#40321C"],
    row: ["#171D29", "#131925"], card: ["#1A202C", "#11151E"],
  },
  light: {
    board: ["#F7FBFF", "#E0EBFF", "#EFF5FF"],
    gold: ["#FFFFFF", "#FFF7E6", "#FFEBBD"],
    row: ["#FFFFFF", "#FBFDFF"], card: ["#FFFFFF", "#F5F8FE"],
  },
} as const

type Props = { kind?: keyof typeof surfaces.dark; radius?: number }

export const Glass = memo(function Glass({ kind = "card", radius = 18 }: Props) {
  const { mode } = useAppearance()
  const id = "glass" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const dark = mode === "dark"
  const board = kind === "board"
  const tones = surfaces[mode][kind]
  const top = dark ? "#243A68" : "#E4E6FF"
  const bottom = dark ? "#132A50" : "#AFDFEF"
  const inset = Math.max(0, radius - 1)
  const bounds = { width: "100%", height: "100%", rx: inset, ry: inset }
  return <Svg accessible={false} aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%">
    <Defs>
      <LinearGradient id={id} x1="0%" y1={board ? "0%" : "34%"} x2="100%" y2={board ? "100%" : "66%"}>
        {tones.map((tone, index) => <Stop key={index} stopColor={tone}
          offset={index === 0 ? "0%" : index === tones.length - 1 ? "100%" : board ? "70%" : "65%"}
          stopOpacity={kind === "row" ? (index ? 0.86 : 0.95) : kind === "card" && !index ? 0.96 : 1} />)}
      </LinearGradient>
      {board && <RadialGradient id={id+"A"} cx="90%" cy="0%" rx="68%" ry="52%">
        <Stop offset="0%" stopColor={top} /><Stop offset="100%" stopColor={top} stopOpacity={0} />
      </RadialGradient>}
      {board && <RadialGradient id={id+"B"} cx="80%" cy="96%" rx="72%" ry="94%">
        <Stop offset="0%" stopColor={bottom} stopOpacity={dark ? 1 : 0.58} />
        <Stop offset="100%" stopColor={bottom} stopOpacity={0} />
      </RadialGradient>}
    </Defs>
    <Rect {...bounds} fill={"url(#" + id + ")"} />
    {board && <Rect {...bounds} fill={"url(#" + id + "B)"} />}
    {board && <Rect {...bounds} fill={"url(#" + id + "A)"} />}
    {!board && <Rect {...bounds} fill="none" stroke="#FFFFFF" strokeOpacity={dark ? 0.035 : 0.65} strokeWidth={1.5} />}
  </Svg>
})
