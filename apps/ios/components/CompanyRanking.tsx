import { useCallback, useEffect, useId, useRef, useState } from "react"
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { Link, useFocusEffect } from "expo-router"
import { ArrowLeftRight, ChevronDown, Info, Trophy } from "lucide-react-native"
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg"
import { getLeaderboard, type Leaderboard } from "../lib/api"
import { darkPalette } from "../theme"
import { CompanyTitle, isCompanyScore } from "./CompanyTitle"
import { themed, useColors } from "./Appearance"
import { CompanyMark } from "./CompanyMark"
import { Action, useDirectoryStyles } from "./DirectoryUI"

export type BoardView = { period: keyof Leaderboard; expanded: boolean; compare: boolean; rules: boolean }
const demo = process.env.EXPO_PUBLIC_DEMO_RATINGS === "true"
const periodNames = { year: "年度", month: "本月" }

export function CompanyGlass({ subtle = false }: { subtle?: boolean }) {
  const night = useColors() === darkPalette
  // On web the directory and the previous screen can share the same SVG namespace.
  const id = "companyGlass" + useId().replace(/[^a-zA-Z0-9]/g, "")
  return <Svg accessible={false} pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%">
    <Defs>
      <LinearGradient id={id} x1="0%" y1="0%" x2="97%" y2="100%">
        <Stop offset="0%" stopColor={night ? "#141A27" : "#F1F5FF"} />
        <Stop offset="47%" stopColor={night ? "#1C2B47" : "#D8E6FF"} />
        <Stop offset="100%" stopColor={night ? "#101720" : "#E7F6FF"} />
      </LinearGradient>
    </Defs>
    <Rect width="100%" height="100%" rx={17} fill={"url(#" + id + ")"} opacity={subtle ? 0.35 : 1} />
  </Svg>
}

function ranked(data: Leaderboard | undefined, period: keyof Leaderboard) {
  const rows = data?.[period]?.leaders
  return Array.isArray(rows) ? rows.filter(row => Number.isInteger(row.reviewCount) && row.reviewCount >= 3 &&
    isCompanyScore(row.score)) : []
}

export function CompanyRanking({ visible, board, setBoard, beforeOpen, onReady, onCollapse }: {
  visible: boolean
  board: BoardView
  setBoard: (board: BoardView) => void
  beforeOpen: () => void
  onReady: () => void
  onCollapse: (y: number) => void
}) {
  const S = useDirectoryStyles()
  const R = useStyles()
  const colors = useColors()
  const { height, width } = useWindowDimensions()
  const compact = height < 650
  const [retry, setRetry] = useState(0)
  const [data, setData] = useState<Leaderboard>()
  const { period, expanded, compare, rules } = board
  const [error, setError] = useState(false)
  const top = useRef(0)
  // Searching leaves this board mounted. Returning from a company may change its score.
  const loaded = useRef(false)
  useFocusEffect(useCallback(() => () => { loaded.current = false }, []))
  useFocusEffect(useCallback(() => {
    if (!visible || loaded.current) return
    let live = true
    setError(false)
    getLeaderboard().then(next => {
      if (!live) return
      if (!Array.isArray(next?.year?.leaders) || !Array.isArray(next?.month?.leaders)) {
        setError(true)
        return
      }
      loaded.current = true
      setData(next)
    }).catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, [visible, retry]))
  useEffect(() => {
    if (data || error) onReady()
  }, [data, error, onReady])
  if (!visible) return null

  const selected = data?.[period]
  const leaders = ranked(data, period)
  const rows = expanded ? leaders : leaders.slice(0, 5)
  const other = period === "year" ? "month" : "year"
  // Two overlapping periods, not a change over time. Missing entries are never zero.
  const peers = compare ? new Map(ranked(data, other).map(row => [row.id, row])) : undefined
  const caption = periodNames[other]

  return <View testID="company-ranking" onLayout={event => { top.current = event.nativeEvent.layout.y }} style={R.board}>
    <CompanyGlass />
    <View style={[S.row, R.heading]}>
      <Pressable accessibilityRole="button" accessibilityLabel="榜单规则" accessibilityState={{ expanded: rules }}
        aria-expanded={rules} onPress={() => setBoard({ ...board, rules: !rules })} style={R.control}>
        <Trophy size={16} strokeWidth={1.8} color={colors.gold} accessible={false} />
        <Text accessibilityRole="header" style={R.title}>公司评分榜</Text>
        <Info size={14} color={colors.muted} accessible={false} />
      </Pressable>
      <View style={R.periods}>
        {(["year", "month"] as const).map(key => <Pressable key={key} accessibilityRole="button"
          accessibilityState={{ selected: period === key }} aria-pressed={period === key} accessibilityLabel={periodNames[key]}
          style={R.periodButton} onPress={() => { if (period !== key) setBoard({ ...board, period: key, expanded: false }) }}>
          <Text style={[R.periodName, period === key && R.chosen]}>{periodNames[key]}</Text>
        </Pressable>)}
      </View>
    </View>
    {rules && <Text style={[S.meta, R.rules]} accessibilityLiveRegion="polite">
      按当期平均分排序，同分时评分份数多的优先。至少 3 份评分才会上榜，每期最多展示 20 家。本月评分也计入年度榜。
    </Text>}
    {error ? <Action label="无法加载榜单，点击重试" onPress={() => setRetry(n => n + 1)} /> :
      !selected ? <ActivityIndicator accessibilityLabel="正在加载榜单" color={colors.muted} style={R.loader} /> : <>
        <View style={[S.row, R.caption]}>
          <Text style={[S.meta, R.periodLabel]}>{selected.label} · 至少 3 份评分{demo ? " · 含示例" : ""}</Text>
          {rows.length > 0 && <Pressable accessibilityRole="button" accessibilityState={{ selected: compare }}
            aria-pressed={compare} onPress={() => setBoard({ ...board, compare: !compare })} style={R.control}>
            <ArrowLeftRight size={14} color={colors.orbit} accessible={false} />
            <Text style={R.compare}>{compare ? "结束对照" : "对照" + caption}</Text>
          </Pressable>}
        </View>
        {!rows.length && <Text style={[S.text, R.empty]}>本期还没有达到上榜条件的公司。</Text>}
        <View style={compact ? R.tightList : R.list}>
          {rows.map((item, index) => {
            const match = peers?.get(item.id)
            const secondary = !compare ? [item.city, item.industry?.split(" / ")[0]].filter(Boolean).join(" · ")
              : match ? caption + " " + match.score.toFixed(1) + " 分 · " + match.reviewCount + " 份" : caption + "未上榜"
            return <Link key={item.id} push asChild href={`/company/${item.id}`}>
              <Pressable accessibilityRole="link" onPress={beforeOpen}
                accessibilityLabel={`第 ${index + 1} 名，${item.name}，${item.industry}，${item.city}，${item.score.toFixed(1)} 分，${item.reviewCount} 份评分${compare ? "，" + secondary : ""}`}>
                {({ pressed }) => <View style={[S.row, R.leader, width < 360 && R.narrow, compact && R.compact,
                  index === 0 && R.leaderFirst, pressed && R.pressed]}>
                  <Text style={[R.rank, index === 0 && R.gold, index === 1 && R.silver, index === 2 && R.bronze]}>{index + 1}</Text>
                  <CompanyMark id={item.id} name={item.name} size={30} />
                  <View style={R.grow}>
                    <CompanyTitle name={item.name} score={item.score} />
                    {!!secondary && <Text numberOfLines={compare ? 2 : 1} style={[R.note, compare && match && R.compare]}>{secondary}</Text>}
                  </View>
                  <Text style={R.note}>{item.reviewCount} 份评分</Text>
                </View>}
              </Pressable>
            </Link>
          })}
        </View>
        {leaders.length > 5 && <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded}
          style={R.expand} onPress={() => {
            if (expanded) onCollapse(top.current)
            setBoard({ ...board, expanded: !expanded })
          }}>
          <Text style={R.expandText}>{expanded ? "收起榜单" : `查看前 ${leaders.length} 名`}</Text>
          <ChevronDown size={16} color={colors.orbit} style={{ transform: [{ rotate: expanded ? "180deg" : "0deg" }] }} />
        </Pressable>}
      </>}
  </View>
}

const useStyles = themed(colors => StyleSheet.create({
  board: { paddingHorizontal: 9, paddingBottom: 8, borderRadius: 18, borderWidth: 1,
    backgroundColor: colors.surface, borderColor: colors === darkPalette ? "#31405B" : "#D3E0F6" },
  heading: { flexWrap: "wrap", rowGap: 0 },
  title: { color: colors.ink, fontWeight: "700", fontSize: 17, lineHeight: 24 },
  periods: { flexDirection: "row" },
  periodButton: { minHeight: 44, minWidth: 48, justifyContent: "center", alignItems: "center" },
  periodName: { color: colors.muted, fontSize: 13, lineHeight: 19, fontWeight: "500", paddingVertical: 5,
    paddingHorizontal: 10, borderBottomWidth: 2, borderBottomColor: "transparent" },
  chosen: { borderBottomColor: colors.orbit, color: colors.orbit, fontWeight: "700" },
  control: { flexDirection: "row", gap: 6, minHeight: 44, minWidth: 44, alignItems: "center" },
  rules: { paddingVertical: 8, lineHeight: 20 },
  caption: { minHeight: 44, rowGap: 0 },
  periodLabel: { fontSize: 12, flexShrink: 1 },
  compare: { fontSize: 12, color: colors.orbit, fontWeight: "500" },
  loader: { paddingVertical: 20 },
  empty: { paddingBottom: 12 },
  list: { gap: 6 },
  tightList: { gap: 4 },
  leader: { gap: 8, minHeight: 58, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 13, borderWidth: 1,
    backgroundColor: colors === darkPalette ? "#0D121DD6" : "#FFFFFFCC",
    borderColor: colors === darkPalette ? "#C2DCFF20" : "#FFFFFF" },
  narrow: { gap: 5, paddingHorizontal: 5 },
  compact: { minHeight: 44, paddingVertical: 1 },
  leaderFirst: { backgroundColor: colors === darkPalette ? "#302415EB" : "#FFFAECF2",
    borderColor: colors === darkPalette ? "#95703A" : "#EBC778" },
  grow: { flex: 1, minWidth: 0, gap: 1 },
  pressed: { opacity: 0.65 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  rank: { minWidth: 19, textAlign: "center", color: colors.muted, fontSize: 13, lineHeight: 20,
    fontVariant: ["tabular-nums"], fontWeight: "600" },
  gold: { color: colors.gold },
  silver: { color: colors === darkPalette ? "#BBC5D3" : "#647184" },
  bronze: { color: colors === darkPalette ? "#DF9A76" : "#934F26" },
  expand: { flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 44, gap: 4, marginBottom: -8 },
  expandText: { color: colors.orbit, fontWeight: "500", fontSize: 13 },
}))
