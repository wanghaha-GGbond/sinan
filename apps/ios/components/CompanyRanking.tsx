import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { Link, useFocusEffect } from "expo-router"
import { ArrowLeftRight, ChevronDown, SlidersHorizontal, Trophy } from "lucide-react-native"
import { Glass } from "./Glass"
import { getLeaderboard, type Leaderboard } from "../lib/api"
import { darkPalette } from "../theme"
import { CompanyScore, CompanyTitle, isCompanyScore } from "./CompanyTitle"
import { themed, useColors } from "./Appearance"
import { CompanyMark } from "./CompanyMark"
import { Action, useDirectoryStyles } from "./DirectoryUI"

export type BoardView = {
  period: keyof Leaderboard; expanded: boolean; compare: boolean; rules: boolean
  filters?: boolean; industry?: string; city?: string; opened?: string
}
const demo = process.env.EXPO_PUBLIC_DEMO_RATINGS === "true"
const periodNames = { year: "年度", month: "本月" }

export function CompanyGlass({ subtle = false }: { subtle?: boolean }) {
  return <Glass kind={subtle ? "card" : "board"} radius={18} />
}

function ranked(data: Leaderboard | undefined, period: keyof Leaderboard) {
  const rows = data?.[period]?.leaders
  return Array.isArray(rows) ? rows.filter(row => Number.isInteger(row.reviewCount) && row.reviewCount >= 3 &&
    isCompanyScore(row.score)).map(row => isCompanyScore(row.displayScore) ? { ...row, score: row.displayScore } : row) : []
}

function PeriodScore({ data, period, id }: { data: Leaderboard; period: keyof Leaderboard; id: string }) {
  const R = useStyles()
  const leaders = ranked(data, period)
  const index = leaders.findIndex(row => row.id === id)
  const item = leaders[index]
  return <View style={R.grow}>
    <Text style={R.note}>{data[period].label}</Text>
    {item ? <View style={R.scoreRow}>
      <CompanyScore score={item.score} />
      <Text style={R.note}>第 {index + 1} 名 · {item.reviewCount} 份</Text>
    </View> : <Text style={R.note}>未上榜</Text>}
  </View>
}

function BoardFilter({ value, items, label, select }: {
  value: string; items: string[]; label: string; select: (value: string) => void
}) {
  const R = useStyles()
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={"榜内" + label} contentContainerStyle={R.chips}>
    {["", ...new Set(items.filter(Boolean))].map(item => <Pressable key={item} accessibilityRole="button"
      accessibilityState={{ selected: item === value }} aria-pressed={item === value} style={R.control} onPress={() => select(item)}>
      <Text style={[R.chip, item === value && R.activeChip]}>{item || "全部" + label}</Text>
    </Pressable>)}
  </ScrollView>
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
  const { width, fontScale } = useWindowDimensions()
  const narrow = width / fontScale < 360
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
  const { filters, opened } = board
  const city = leaders.some(item => item.city === board.city) ? board.city : ""
  const industry = leaders.some(item => item.industry === board.industry) ? board.industry : ""
  const filtered = !!city || !!industry
  // Never present a filtered position as a new official rank.
  const matches = leaders.map((item, index) => ({ item, rank: index + 1 }))
    .filter(({ item }) => (!city || city === item.city) && (!industry || industry === item.industry))
  const rows = expanded ? matches : matches.slice(0, 5)
  const other = period === "year" ? "month" : "year"
  const peers = compare ? new Map(ranked(data, other).map(row => [row.id, row])) : undefined
  const caption = periodNames[other]
  const change = (next: Partial<BoardView>) => setBoard({ ...board, expanded: false, opened: undefined, ...next })

  return <View testID="company-ranking" onLayout={event => { top.current = event.nativeEvent.layout.y }} style={[R.board, narrow && R.narrow]}>
    <Glass kind="board" radius={20} />
    <View style={R.heading}>
      <Pressable accessibilityRole="button" accessibilityLabel="榜单规则" accessibilityState={{ expanded: rules }}
        aria-expanded={rules} onPress={() => setBoard({ ...board, rules: !rules })} style={R.titleBlock}>
        <View style={R.titleRow}>
          <Trophy size={16} strokeWidth={1.7} color={colors.gold} accessible={false} />
          <Text accessibilityRole="header" style={[R.title, narrow && R.small]}>{periodNames[period]}公司评分榜</Text>
        </View>
        <Text style={R.note}>{selected?.label}{demo && leaders.length > 0 ? "   示例数据" : ""}</Text>
      </Pressable>
      <View style={R.periods}>
        {(["year", "month"] as const).map(key => <Pressable key={key} accessibilityRole="button"
          accessibilityState={{ selected: period === key }} aria-pressed={period === key} accessibilityLabel={periodNames[key]}
          style={R.control} onPress={() => { if (period !== key) change({ period: key, filters: false, city: "", industry: "" }) }}>
          <Text style={[R.periodName, period === key && R.chosen]}>{periodNames[key]}</Text>
          {period === key && <View style={R.underline} />}
        </Pressable>)}
        {leaders.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={filtered ? "清除榜内筛选" : filters ? "收起筛选" : "榜内筛选"}
          accessibilityState={{ expanded: !!filters }} aria-expanded={!!filters} style={R.control}
          onPress={() => change({ filters: !filters, industry: "", city: "" })}>
          <SlidersHorizontal size={16} color={filters ? colors.orbit : R.note.color} accessible={false} />
        </Pressable>}
      </View>
    </View>
    {rules && <Text style={[S.meta, R.rules]} accessibilityLiveRegion="polite">
      按当期平均分排序，同分时评分份数多的优先。至少 3 份评分才会上榜，每期最多展示 20 家。本月评分也计入年度榜。
    </Text>}
    {error ? <Action label="无法加载榜单，点击重试" onPress={() => setRetry(n => n + 1)} /> :
      !selected || !data ? <ActivityIndicator accessibilityLabel="正在加载榜单" color={colors.muted} style={R.loader} /> : <>
        {filters && leaders.length > 0 && <View style={R.filters}>
          <BoardFilter label="行业" items={leaders.map(item => item.industry)} value={industry || ""} select={value => change({ industry: value })} />
          <BoardFilter label="地区" items={leaders.map(item => item.city)} value={city || ""} select={value => change({ city: value })} />
        </View>}
        {!rows.length && <Text style={[S.text, R.empty]}>{filtered ? "本期上榜公司中没有匹配项，试试其他行业或地区。" : "本期还没有达到上榜条件的公司。"}</Text>}
        <View style={R.list}>
          {rows.map(({ item, rank }) => {
            const match = peers?.get(item.id)
            const open = opened === item.id
            const secondary = match ? caption + " " + match.score.toFixed(1) + " 分 · " + match.reviewCount + " 份" : caption + "未上榜"
            return <View key={item.id} style={[R.leader, rank === 1 && R.leaderFirst]}>
              <Glass kind={rank === 1 ? "gold" : "row"} radius={15} />
              <View style={R.entry}>
                <Link push asChild href={`/company/${item.id}`}>
                  <Pressable accessibilityRole="link" onPress={beforeOpen}
                    style={R.grow}
                    accessibilityLabel={`第 ${rank} 名，${item.name}，${item.industry}，${item.city}，${item.score.toFixed(1)} 分，${item.reviewCount} 份评分${compare ? "，" + secondary : ""}`}>
                    {({ pressed }) => <View style={[R.link, pressed && R.pressed]}>
                      <Text style={[R.rank, rank === 1 && R.gold, rank === 2 && R.silver, rank === 3 && R.bronze]}>{rank}</Text>
                      <CompanyMark id={item.id} name={item.fullName ?? item.name} shortName={item.name} size={32} />
                      <View style={R.grow}>
                        <CompanyTitle name={item.name} score={item.score} />
                        {compare ? <Text numberOfLines={2} style={[R.note, match && R.accent]}>{secondary}</Text> :
                          <View style={R.caption}>
                            <Text numberOfLines={1} style={[R.note, R.location]}>{[item.city, !narrow && item.industry].filter(Boolean).join(" · ")}</Text>
                            <Text style={R.note}>· {item.reviewCount} 份评分</Text>
                          </View>}
                      </View>
                    </View>}
                  </Pressable>
                </Link>
                <Pressable accessibilityRole="button" accessibilityLabel={item.name + "年度与月度评分对照"}
                  accessibilityState={{ expanded: open }} aria-expanded={open}
                  onPress={() => setBoard({ ...board, opened: open ? undefined : item.id })} style={R.control}>
                  <View style={open && R.rotated}><ChevronDown size={16} color={open ? colors.orbit : R.note.color} /></View>
                </Pressable>
              </View>
              {open && <View style={R.details}>
                {narrow && <Text style={R.note}>{item.city} · {item.industry}</Text>}
                <View style={R.scoreRow}>
                  <PeriodScore data={data} period="year" id={item.id} />
                  <PeriodScore data={data} period="month" id={item.id} />
                </View>
                <View style={R.actions}>
                  <Link push asChild href={{ pathname: "/company/[id]/community", params: { id: item.id, name: item.name } }}>
                    <Pressable accessibilityRole="link" accessibilityLabel={"进入" + item.name + "公司社区"}
                      onPress={beforeOpen} style={R.detailLink}><Text style={R.actionText}>公司社区</Text></Pressable>
                  </Link>
                  <Link push asChild href={`/company/${item.id}/ratings`}>
                    <Pressable accessibilityRole="link" accessibilityLabel={"给" + item.name + "打分"}
                      onPress={beforeOpen} style={R.detailLink}><Text style={[R.actionText, R.accent]}>给公司打分</Text></Pressable>
                  </Link>
                </View>
              </View>}
            </View>
          })}
        </View>
        {leaders.length > 0 && <View style={R.footer}>
          <Text style={R.note}>{filtered ? `榜内 ${matches.length} 家 · 保留原名次` : narrow ? "至少 3 人打分" : "按均分排序 · 至少 3 人打分"}</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: compare }}
            accessibilityLabel={compare ? "结束对照" : "对照" + caption} aria-pressed={compare}
            onPress={() => setBoard({ ...board, compare: !compare })} style={R.control}>
            <ArrowLeftRight size={15} color={compare ? colors.orbit : R.note.color} accessible={false} />
            {((compare && !narrow) || matches.length <= 5) && <Text style={[R.note, R.accent]}>{compare ? "结束对照" : "对照" + caption}</Text>}
          </Pressable>
          {matches.length > 5 && <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded}
            style={[R.control, R.expand]} onPress={() => {
              if (expanded) onCollapse(top.current)
              change({ expanded: !expanded })
            }}>
            <Text style={[R.actionText, R.accent]}>{expanded ? "收起榜单" : filtered ? `查看 ${matches.length} 家` : `查看前 ${matches.length} 名`}</Text>
            <View style={expanded && R.rotated}><ChevronDown size={16} color={colors.orbit} /></View>
          </Pressable>}
        </View>}
      </>}
  </View>
}

const useStyles = themed(colors => StyleSheet.create({
  board: { paddingHorizontal: 10, borderRadius: 20, borderWidth: 1, overflow: "hidden",
    backgroundColor: colors.surface, borderColor: colors === darkPalette ? "#263148" : "#D8E4F7" },
  narrow: { paddingHorizontal: 8 },
  heading: { minHeight: 60, paddingVertical: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", columnGap: 4 },
  titleBlock: { minHeight: 44, justifyContent: "center", gap: 2 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { color: colors.ink, fontWeight: "600", fontSize: 16, lineHeight: 24 },
  small: { fontSize: 15 },
  periods: { flexDirection: "row", marginLeft: "auto" },
  periodName: { color: colors === darkPalette ? "#BAC7DF" : "#495774", fontSize: 13, lineHeight: 19, fontWeight: "500" },
  chosen: { color: colors.orbit, fontWeight: "600" },
  underline: { position: "absolute", bottom: 4, height: 2, borderRadius: 2, backgroundColor: colors.orbit, width: "56%" },
  control: { flexDirection: "row", justifyContent: "center", gap: 4, minHeight: 44, minWidth: 44, alignItems: "center" },
  rules: { paddingBottom: 10, lineHeight: 20 },
  filters: { paddingBottom: 8 },
  chips: { gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 7, fontSize: 13, color: colors.inkSoft, borderRadius: 10, overflow: "hidden", backgroundColor: colors.surfaceMuted },
  activeChip: { backgroundColor: colors.orbitSoft, color: colors.orbit, fontWeight: "600" },
  loader: { paddingVertical: 20 },
  empty: { paddingBottom: 12 },
  list: { gap: 6, paddingBottom: 4 },
  leader: { borderRadius: 15, borderWidth: 1, overflow: "hidden", borderColor: colors === darkPalette ? "#FFFFFF16" : "#FFFFFF" },
  leaderFirst: { borderColor: colors === darkPalette ? "#FFCC644D" : "#F5CC7E" },
  entry: { flexDirection: "row", alignItems: "center" },
  link: { minWidth: 0, flexDirection: "row", alignItems: "center", minHeight: 56, gap: 6, paddingVertical: 6, paddingLeft: 6 },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  rotated: { transform: [{ rotate: "180deg" }] },
  pressed: { opacity: 0.6 },
  note: { color: colors === darkPalette ? "#BAC7DF" : "#495774", fontSize: 12, lineHeight: 16 },
  caption: { flexDirection: "row", alignItems: "center", gap: 6 },
  location: { flexShrink: 1, minWidth: 0 },
  rank: { width: 22, textAlign: "center", color: colors.muted, fontSize: 13, lineHeight: 20,
    fontVariant: ["tabular-nums"], fontWeight: "500" },
  gold: { color: colors === darkPalette ? "#EBBD64" : "#976200", fontWeight: "700" },
  silver: { color: colors === darkPalette ? "#BDC9DB" : "#637790", fontWeight: "700" },
  bronze: { color: colors === darkPalette ? "#DAA27B" : "#A15A31", fontWeight: "700" },
  details: { backgroundColor: colors.surfaceMuted, paddingHorizontal: 12, paddingTop: 12, borderRadius: 12, gap: 8, marginHorizontal: 6, marginBottom: 6 },
  scoreRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 8, rowGap: 2 },
  actions: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  detailLink: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center" },
  actionText: { fontSize: 13, lineHeight: 19, color: colors.ink, fontWeight: "600" },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", minHeight: 44 },
  accent: { color: colors.orbit },
  expand: { marginLeft: "auto" },
}))
