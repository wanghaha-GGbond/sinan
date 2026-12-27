import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native"
import { Link, useFocusEffect } from "expo-router"
import { ArrowLeftRight, ChevronDown, ChevronRight, Info, Star } from "lucide-react-native"
import { getLeaderboard, type Leaderboard } from "../lib/api"
import { CompanyTrophy, RankingLight } from "./CompanyMedals"
import { themed, useColors } from "./Appearance"
import { CultureBadge, cultureLabel } from "./CompanyCulture"
import { CompanyMark } from "./CompanyMark"
import { Action, useDirectoryStyles } from "./DirectoryUI"

export type BoardView = { period: keyof Leaderboard; expanded: boolean; compare: boolean; rules: boolean }
const demo = process.env.EXPO_PUBLIC_DEMO_RATINGS === "true"
const periodNames = { year: "年度", month: "本月" }

function ranked(data: Leaderboard | undefined, period: keyof Leaderboard) {
  const rows = data?.[period]?.leaders
  return Array.isArray(rows) ? rows.filter(row => Number.isInteger(row.reviewCount) && row.reviewCount >= 3 &&
    Number.isFinite(row.score) && row.score >= 0 && row.score <= 5) : []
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

  return <View onLayout={event => { top.current = event.nativeEvent.layout.y }} style={[S.card, R.board]}>
    <RankingLight />
    <View style={S.row}>
      <View style={R.grow}>
        <Pressable accessibilityRole="button" accessibilityLabel="榜单规则" accessibilityState={{ expanded: rules }}
          aria-expanded={rules} onPress={() => setBoard({ ...board, rules: !rules })} style={R.control}>
          <Text accessibilityRole="header" style={R.title}>公司评分榜</Text>
          <Info size={15} color={colors.muted} accessible={false} />
        </Pressable>
        <View style={R.periods}>
          {(["year", "month"] as const).map(key => <Pressable key={key} accessibilityRole="button"
            accessibilityState={{ selected: period === key }} aria-pressed={period === key} accessibilityLabel={periodNames[key]}
            style={R.periodButton} onPress={() => { if (period !== key) setBoard({ ...board, period: key, expanded: false }) }}>
            <Text style={[R.periodName, period === key && R.chosen]}>{key === "year" ? "年度总榜" : "本月榜"}</Text>
          </Pressable>)}
        </View>
      </View>
      <CompanyTrophy />
    </View>
    {rules && <Text style={[S.meta, R.rules]} accessibilityLiveRegion="polite">
      按当期平均分排序，同分时评分份数多的优先。至少 3 份评分才会上榜，每期最多展示 20 家。本月评分也计入年度榜。公司 MBTI 来自工作风格问卷，与榜单评分分开计算。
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
        <View style={{ gap: 7 }}>
          {rows.map((item, index) => {
            const match = peers?.get(item.id)
            const secondary = !compare ? [item.city, item.industry?.split(" / ")[0]].filter(Boolean).join(" · ")
              : match ? caption + " " + match.score.toFixed(1) + " 分 · " + match.reviewCount + " 份" : caption + "未上榜"
            return <Link key={item.id} push asChild href={`/company/${item.id}`}>
              <Pressable accessibilityRole="link" onPress={beforeOpen}
                accessibilityLabel={`第 ${index + 1} 名，${item.name}，${item.industry}，${item.city}，${item.score.toFixed(1)} 分，${item.reviewCount} 份评分，${cultureLabel(item)}${compare ? "，" + secondary : ""}`}>
                {({ pressed }) => <View style={[S.row, R.leader, index === 0 && R.leaderFirst, pressed && R.pressed]}>
                  <Text style={[R.rank, index === 0 && R.gold, index === 1 && R.silver, index === 2 && R.bronze]}>{index + 1}</Text>
                  <CompanyMark id={item.id} name={item.name} size={34} />
                  <View style={R.grow}>
                    <Text numberOfLines={2} style={R.name}>{item.name}</Text>
                    <CultureBadge company={item} />
                    {!!secondary && <Text numberOfLines={compare ? 2 : 1} style={[R.note, compare && match && R.compare]}>{secondary}</Text>}
                  </View>
                  <View style={R.score}>
                    <View style={R.stars}>
                      <Star size={15} color="#E5A626" fill="#FFCB54" accessible={false} />
                      <Text style={R.number}>{item.score.toFixed(1)}</Text>
                    </View>
                    <Text style={R.note}>{item.reviewCount} 份评分</Text>
                  </View>
                  <ChevronRight size={14} color={colors.muted} accessible={false} />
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
  board: { paddingHorizontal: 10, paddingTop: 8, paddingBottom: 6, gap: 0, borderWidth: 0, overflow: "hidden" },
  title: { color: colors.ink, fontWeight: "800", fontSize: 25, lineHeight: 34 },
  periods: { flexDirection: "row", alignSelf: "flex-start", backgroundColor: "#7996BB28", borderRadius: 24, paddingHorizontal: 4 },
  periodButton: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  periodName: { color: colors.inkSoft, fontSize: 14, lineHeight: 20, fontWeight: "600", paddingVertical: 8, paddingHorizontal: 12, overflow: "hidden", borderRadius: 20 },
  chosen: { backgroundColor: "#1159E7", color: "#FFFFFF", fontWeight: "700" },
  control: { flexDirection: "row", gap: 4, minHeight: 44, minWidth: 44, alignItems: "center" },
  rules: { padding: 12, backgroundColor: colors.surfaceMuted, borderRadius: 12, marginTop: 6 },
  caption: { minHeight: 44, flexWrap: "wrap", rowGap: 0 },
  periodLabel: { fontSize: 13, flexShrink: 1, color: colors.textSecondary },
  compare: { fontSize: 13, color: colors.orbit, fontWeight: "600" },
  loader: { paddingVertical: 20 },
  empty: { paddingBottom: 12 },
  leader: { gap: 6, minHeight: 76, paddingVertical: 7, paddingLeft: 8, paddingRight: 5, borderRadius: 14,
    backgroundColor: colors.surface + "DA", borderWidth: 1, borderColor: colors.onPrimary + "88",
    shadowColor: "#021E52", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.07, shadowRadius: 6 },
  leaderFirst: { backgroundColor: colors.riskSoft, borderColor: "#EBAE4A" },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  pressed: { opacity: 0.65 },
  name: { color: colors.ink, fontWeight: "700", fontSize: 18, lineHeight: 25 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  rank: { minWidth: 21, textAlign: "center", color: colors.muted, fontSize: 13, lineHeight: 22,
    borderRadius: 6, overflow: "hidden", fontVariant: ["tabular-nums"], fontWeight: "800" },
  gold: { backgroundColor: "#FFCF66", color: "#733B00" },
  silver: { backgroundColor: "#D6DFEF", color: "#35445D" },
  bronze: { backgroundColor: "#FFC39C", color: "#823909" },
  score: { alignItems: "flex-end", maxWidth: "35%" },
  stars: { flexDirection: "row", alignItems: "center", gap: 4 },
  number: { color: colors.ink, fontSize: 22, lineHeight: 28, fontWeight: "700", fontVariant: ["tabular-nums"] },
  expand: { flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 46, gap: 4 },
  expandText: { color: colors.orbit, fontWeight: "600", fontSize: 14 },
}))
