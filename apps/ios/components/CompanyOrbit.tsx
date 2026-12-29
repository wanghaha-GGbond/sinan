import { useId, useMemo, useRef, useState, type ReactNode } from "react"
import { Image, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native"
import { Link, type Href } from "expo-router"
import { ArrowUpRight, ChevronLeft, ChevronRight, MessageCircle } from "lucide-react-native"
import Svg, { Defs, Ellipse, Path, RadialGradient, Rect, Stop } from "react-native-svg"
import { categories, type ForumPost } from "../lib/api"
import { themed, useColors } from "./Appearance"
import { CompanyMark } from "./CompanyMark"

// Rendered from the V1.6 planet-canvas.tsx generator, surfaces 0–3.
// Bundling the textures keeps the artwork offline and off the JS render path.
const surfaces = [
  require("../assets/orbit-0.png"), require("../assets/orbit-1.png"),
  require("../assets/orbit-2.png"), require("../assets/orbit-3.png"),
]
type Planet = { name: string; companyId?: string; category?: ForumPost["category"] }
const topics: Planet[] = (Object.keys(categories) as ForumPost["category"][]).map(category => ({ name: categories[category], category }))
type ShortcutProps = { posts: ForumPost[]; beforeOpen: (companyId?: string) => void; initialCompany?: string }

function companiesOf(posts: ForumPost[]) {
  return Array.from(new Map(posts.filter(p => p.status === "visible").map(p => [p.companyId, p.companyName])),
    ([companyId, name]) => ({ companyId, name }))
}

function OrbitTrace() {
  const light = "halo" + useId().replace(/[^a-zA-Z0-9]/g, "")
  return <Svg width="100%" height="100%" viewBox="0 0 512 440" style={StyleSheet.absoluteFill} accessible={false}>
    <Defs>
      <RadialGradient id={light} cx="43%" cy="44%" rx="49%" ry="49%">
        <Stop offset="0" stopColor="#6c98c2" stopOpacity={0.45} />
        <Stop offset="1" stopColor="#385c84" stopOpacity={0} />
      </RadialGradient>
    </Defs>
    <Rect width={512} height={440} fill={"url(#" + light + ")"} />
    <Ellipse cx={256} cy={220} rx={236} ry={143} transform="rotate(-32 256 220)" strokeDasharray="2.3 4" stroke="#aecdec" strokeOpacity={0.2} strokeWidth={0.65} fill="none" />
    <Ellipse cx={256} cy={220} rx={204} ry={180} transform="rotate(42 256 220)" stroke="#aecdec" strokeOpacity={0.2} strokeWidth={0.65} fill="none" />
    <Path d="M39 158Q185 -30 444 246T174 340" stroke="#aecdec" strokeOpacity={0.1} strokeWidth={0.65} fill="none" />
  </Svg>
}

export function CompanyOrbit({ posts, beforeOpen }: Pick<ShortcutProps, "posts" | "beforeOpen">) {
  const S = useStyles(), colors = useColors()
  const { width, height } = useWindowDimensions()
  const compact = height < 610
  const size = Math.min(width * 0.53, compact ? 112 : height < 840 ? 180 : 220)
  const companies = useMemo(() => companiesOf(posts), [posts])
  const rooms: Planet[] = [topics[1], ...companies.slice(0, 2), topics[0], ...companies.slice(2, 4), ...topics.slice(2), ...companies.slice(4)]
  const [selected, select] = useState<string>()
  const key = (item: Planet) => item.category ?? item.companyId
  const current = Math.max(0, rooms.findIndex(item => key(item) === selected))
  const room = rooms[current]
  const destination: Href = { pathname: "/community", params: room.companyId ? { companyId: room.companyId, name: room.name } : { category: room.category } }
  function move(direction: number) {
    select(key(rooms[(current + rooms.length + direction) % rooms.length]))
  }
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => Math.abs(dx) > 14 && Math.abs(dx) > 2 * Math.abs(dy),
    onPanResponderRelease: (_, { dx, dy }) => {
      if (Math.abs(dx) > 48 && Math.abs(dy) < 38) move(dx < 0 ? 1 : -1)
    },
  })
  // Each satellite should lead to a distinct company (or topic in a company room).
  const nearby: ForumPost[] = []
  const labelFor = (item: ForumPost) => room.companyId ? categories[item.category] : item.companyName
  for (const item of posts) {
    if (item.status !== "visible") continue
    if (room.companyId ? item.companyId !== room.companyId : item.category !== room.category) continue
    if (nearby.some(other => labelFor(other) === labelFor(item))) continue
    nearby.push(item)
    if (nearby.length === 2) break
  }
  return <View style={S.orbit}>
    <View {...swipe.panHandlers} style={{ width: size, height: size * 440 / 512 }}>
      <OrbitTrace />
      <Link push asChild href={destination}>
        <TouchableOpacity activeOpacity={0.65} accessibilityRole="link" accessibilityLabel={"进入" + room.name + "星球"}
          onPress={() => beforeOpen()} style={StyleSheet.absoluteFill}>
          <Image source={surfaces[current % surfaces.length]} accessible={false} resizeMode="contain" style={{ width: "100%", height: "100%" }} />
        </TouchableOpacity>
      </Link>
      {!compact && nearby.map((post, index) => {
        const label = labelFor(post)
        return <Link key={post.id} push asChild href={{ pathname: "/community", params: { replyTo: post.id, companyId: post.companyId } }}>
          <TouchableOpacity activeOpacity={0.65} accessibilityRole="link" accessibilityLabel={label + " · " + post.title}
            onPress={() => beforeOpen()} style={StyleSheet.flatten([S.satellite, index === 0 ? S.first : S.second])}>
            <View style={S.moon}><MessageCircle size={17} color={colors.ink} /></View>
            <Text numberOfLines={1} style={S.caption}>{label}</Text>
          </TouchableOpacity>
        </Link>
      })}
    </View>
    <View style={S.dial}>
      <Link push asChild href={destination}>
        <TouchableOpacity activeOpacity={0.65} accessibilityRole="link" accessibilityLiveRegion="polite" onPress={() => beforeOpen()}
          style={S.room}>
          <Text numberOfLines={2} style={S.title}>{room.name}</Text>
          <View style={S.cta}>
            <Text style={S.action}>{room.companyId ? "进入公司讨论" : "进入话题讨论"}</Text>
            <ArrowUpRight accessible={false} color={colors.orbit} size={14} />
          </View>
        </TouchableOpacity>
      </Link>
      <View style={S.arrows}>
        <Pressable accessibilityRole="button" accessibilityLabel="上一颗星球" onPress={() => move(-1)} style={({ pressed }) => [S.arrow, pressed && S.pressed]}>
          <ChevronLeft size={18} color={colors.muted} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="下一颗星球" onPress={() => move(1)} style={({ pressed }) => [S.arrow, pressed && S.pressed]}>
          <ChevronRight size={18} color={colors.muted} />
        </Pressable>
      </View>
    </View>
  </View>
}

// Keep each company focusable independent of the selected planet. Restore by
// company ID only after the strip, its viewport and the shortcut have laid out.
export function CommunityShortcuts({ posts, beforeOpen, initialCompany, children }: ShortcutProps & { children: ReactNode }) {
  const strip = useRef<ScrollView>(null)
  const target = useRef<View>(null)
  const viewport = useRef(0)
  const center = useRef(0)
  const content = useRef(0)
  const restored = useRef(false)
  const companies = useMemo(() => companiesOf(posts), [posts])
  const S = useStyles()
  const { width, height } = useWindowDimensions()
  const compact = height < 610
  function restoreSelection() {
    if (!initialCompany || restored.current || !strip.current || !content.current || !viewport.current || !center.current) return
    restored.current = true
    const x = Math.max(0, Math.min(center.current - viewport.current / 2, content.current - viewport.current))
    strip.current.scrollTo({ x, animated: false })
    if (Platform.OS === "web" && target.current instanceof HTMLElement && document.activeElement === document.body) {
      target.current.focus({ preventScroll: true })
    }
  }
  const shortcuts = <ScrollView ref={strip} horizontal accessibilityLabel="公司社区" showsHorizontalScrollIndicator={false}
    style={compact ? { flexGrow: 0, flexShrink: 0 } : { flex: 1 }} onLayout={event => { viewport.current = event.nativeEvent.layout.width; restoreSelection() }}
    onContentSizeChange={width => { content.current = width; restoreSelection() }}
    contentContainerStyle={compact ? S.compact : S.links}>
    {!compact && children}
    {companies.map(({ companyId, name }) =>
      <Link key={companyId} push asChild href={{ pathname: "/community", params: { companyId, name } }}>
        <TouchableOpacity activeOpacity={0.65} ref={initialCompany === companyId ? target : undefined}
          onLayout={initialCompany === companyId ? event => {
            const box = event.nativeEvent.layout
            center.current = box.x + box.width / 2
            restoreSelection()
          } : undefined}
          style={StyleSheet.flatten([S.link, compact && { width: Math.min(90, Math.floor((width - 24) / 4)), justifyContent: "center" as const }])}
          accessibilityRole="link" accessibilityLabel={name + "社区"} onPress={() => beforeOpen(companyId)}>
          <View style={S.icon}><CompanyMark id={companyId} name={name} size={24} /></View>
          {!compact && <Text style={S.name} numberOfLines={1}>{name}</Text>}
        </TouchableOpacity>
      </Link>)}
  </ScrollView>
  if (compact) return <View style={{ flex: 1 }}>
    {companies.length > 0 && shortcuts}
    {children}
  </View>
  return shortcuts
}

const useStyles = themed(c => StyleSheet.create({
  orbit: { flexDirection: "row", justifyContent: "space-evenly", alignItems: "center", marginHorizontal: -16, gap: 8, paddingTop: 4, paddingBottom: 8 },
  dial: { alignItems: "center", gap: 6, width: 124, flexShrink: 1 },
  room: { alignItems: "center", justifyContent: "center", minHeight: 48, gap: 4 },
  cta: { flexDirection: "row", alignItems: "center", gap: 2 },
  title: { fontSize: 17, lineHeight: 23, color: c.ink, textAlign: "center", fontWeight: "600" },
  action: { fontSize: 13, color: c.orbit, flexShrink: 1 },
  arrows: { flexDirection: "row", gap: 18 },
  arrow: { width: 44, height: 44, borderWidth: 1, borderColor: c.borderSoft, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  satellite: { position: "absolute", maxWidth: "69%", minWidth: 46, minHeight: 46, alignItems: "center", gap: 4 },
  moon: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 18, borderWidth: 1, backgroundColor: c.bg, borderColor: c.borderSoft },
  caption: { flexShrink: 1, fontSize: 12, fontWeight: "500", color: c.muted, backgroundColor: c.bg },
  first: { top: -4, left: "3%", flexDirection: "row" },
  second: { bottom: -4, right: "3%", flexDirection: "row-reverse" },
  pressed: { opacity: 0.55 },
  compact: { paddingHorizontal: 12 },
  links: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 14 },
  link: { alignItems: "center", flexDirection: "row", gap: 6, minWidth: 44, maxWidth: 144, minHeight: 48 },
  icon: { borderRadius: 12, overflow: "hidden" },
  name: { color: c.muted, fontWeight: "500", fontSize: 14, flexShrink: 1 },
}))
