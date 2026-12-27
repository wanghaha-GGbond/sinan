import { useId, useRef } from "react"
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native"
import { Link } from "expo-router"
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Stop } from "react-native-svg"
import { useDirectoryStyles } from "./DirectoryUI"
import type { ForumPost } from "../lib/api"

const tones = [
  ["#D7EEFF", "#6587B7", "#131B30"],
  ["#FFE3BF", "#B88965", "#2A1922"],
  ["#EEE8FF", "#947AC9", "#231B3B"],
  ["#C4FFF0", "#419D9A", "#0F2C3A"],
]

function Planet({ seed, width }: { seed: number; width: number }) {
  const id = "planet" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const [light, mid, dark] = tones[seed % tones.length]
  const rotation = [-19, 12, -12, -25][seed % 4]
  return <Svg width={width} height={62} viewBox="0 0 96 70" accessible={false}>
    <Defs>
      <RadialGradient id={id} cx="57%" cy="55%" r="62%" fx="66%" fy="66%">
        <Stop offset="0%" stopColor="#05080F" />
        <Stop offset="60%" stopColor={dark} />
        <Stop offset="82%" stopColor={mid} />
        <Stop offset="99%" stopColor={light} />
      </RadialGradient>
      <RadialGradient id={id + "glow"} cx="50%" cy="50%" r="50%">
        <Stop offset="0%" stopColor={light} stopOpacity={0.72} />
        <Stop offset="100%" stopColor={mid} stopOpacity={0} />
      </RadialGradient>
    </Defs>
    <Circle cx="40" cy="29" r="36" fill={`url(#${id}glow)`} />
    <G rotation={rotation} origin="48,35">
      <Ellipse cx={48} cy={35} rx={44} ry={8} stroke={mid} strokeWidth={1} fill="none" />
      <Circle cx={48} cy={35} r={25} fill={`url(#${id})`} />
      <Path d="M23 35a25 25 0 0 1 34-23" stroke={light} strokeWidth={1} fill="none" />
      <Path d="M4 35a44 8 0 0 0 88 0M10 35a38 6 0 0 0 76 0" fill="none" stroke={light} strokeWidth={0.9} />
      <Path d="M4 35a44 8 0 0 0 88 0" fill="none" stroke={mid} strokeWidth={4} opacity={0.35} />
    </G>
    <Path d="M30 11l.8 5 5 .8-5 .8-.8 5-.8-5-5-.8 5-.8z" fill="white" />
    <Circle cx="80" cy="15" r="1.5" fill={light} />
    <Circle cx="14" cy="30" r="0.8" fill={mid} />
    <Circle cx="72" cy="59" r="0.9" fill={mid} />
  </Svg>
}

export function CompanyOrbit({ posts, beforeOpen, initialCompany }: {
  posts: ForumPost[]
  beforeOpen: (companyId: string) => void
  initialCompany?: string
}) {
  const strip = useRef<ScrollView>(null)
  const target = useRef<View>(null)
  const viewport = useRef(0)
  const content = useRef(0)
  const restored = useRef(false)
  const S = useDirectoryStyles()
  const { width, fontScale } = useWindowDimensions()
  const companies = new Map(posts.filter(item => item.status === "visible").map(item => [item.companyId, item.companyName]))
  if (!companies.size) return null
  const slots = fontScale > 1.2 ? 3 : 4
  const itemWidth = Math.max(64, Math.min(82, Math.floor((width - 32 - (slots - 1) * 4) / slots)))
  // A refresh may reorder the public feed. Resolve a company, not an old
  // pixel position, and never move the strip again as more posts arrive.
  function restoreSelection() {
    if (!initialCompany || restored.current || !strip.current || !content.current || !viewport.current) return
    restored.current = true
    const index = Array.from(companies.keys()).indexOf(initialCompany)
    if (index < 0) return
    const center = index * (itemWidth + 4) + itemWidth / 2
    const x = Math.max(0, Math.min(center - viewport.current / 2, content.current - viewport.current))
    strip.current.scrollTo({ x, animated: false })
    if (Platform.OS === "web" && target.current instanceof HTMLElement && document.activeElement === document.body) {
      target.current.focus({ preventScroll: true })
    }
  }
  return <View>
    <ScrollView ref={strip} horizontal accessibilityLabel="公司社区" showsHorizontalScrollIndicator={false}
      onLayout={event => { viewport.current = event.nativeEvent.layout.width; restoreSelection() }}
      onContentSizeChange={width => { content.current = width; restoreSelection() }}
      contentContainerStyle={{ gap: 4 }}>
      {Array.from(companies, ([companyId, name]) =>
        <Link key={companyId} push asChild href={{ pathname: "/community", params: { companyId, name } }}>
          <Pressable ref={initialCompany === companyId ? target : undefined}
            accessibilityRole="link" accessibilityLabel={name + "社区"} onPress={() => beforeOpen(companyId)}>
            {({ pressed }) => <View style={{ alignItems: "center", width: itemWidth, opacity: pressed ? 0.65 : 1 }}>
              <Planet width={itemWidth} seed={Array.from(companyId).reduce((sum, c) => sum + c.charCodeAt(0), 0)} />
              <Text numberOfLines={1} style={[S.emphasis, { maxWidth: itemWidth, fontSize: 13 }]}>{name}</Text>
            </View>}
          </Pressable>
        </Link>)}
    </ScrollView>
  </View>
}
