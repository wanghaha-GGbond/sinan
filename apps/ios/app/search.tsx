import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, FlatList, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native"
import { Link, router, useFocusEffect, useLocalSearchParams } from "expo-router"
import { Check, ChevronDown, Search, Star, X } from "lucide-react-native"
import { themed, useColors } from "../components/Appearance"
import { SolidTopbar } from "../components/SinanPrimitives"
import { Action, useDirectoryStyles } from "../components/DirectoryUI"
import { getDirectory, getLeaderboard, type CompanyPreview, type DirectoryPage, type Leaderboard } from "../lib/api"
import { createHistoryReturn } from "../lib/historyReturn"

const sorts = { reviews: "评价最多", score: "评分最高", recent: "最近收录" }
const demo = process.env.EXPO_PUBLIC_DEMO_RATINGS === "true"
type Filter = { term: string; city: string; sort: keyof typeof sorts; page: number }
const defaults: Filter = { term: "", city: "", sort: "reviews", page: 1 }
type BoardView = { period: keyof Leaderboard; expanded: boolean }
const directoryReturn = createHistoryReturn<{ filter: Filter; offset: number; board: BoardView }>()
type Sheet = "city" | "sort"
const medals = [
  { backgroundColor: "#fef3c7", color: "#78350f" },
  { backgroundColor: "#e2e8f0", color: "#334155" },
  { backgroundColor: "#ffedd5", color: "#7c2d12" },
]

function Ranking({ visible, board, setBoard, beforeOpen, onReady, onCollapse }: {
  visible: boolean
  board: BoardView
  setBoard: (board: BoardView) => void
  beforeOpen: () => void
  onReady: () => void
  onCollapse: (y: number) => void
}) {
  const S = useDirectoryStyles()
  const styles = useStyles()
  const colors = useColors()
  const [retry, setRetry] = useState(0)
  const [data, setData] = useState<Leaderboard>()
  const { period, expanded } = board
  const [error, setError] = useState(false)
  const top = useRef(0)
  // Reuse the board across searches. Refresh after leaving the tab to rate a company.
  const loaded = useRef(false)
  useFocusEffect(useCallback(() => () => { loaded.current = false }, []))
  useFocusEffect(useCallback(() => {
    if (!visible || loaded.current) return
    let live = true
    setError(false)
    getLeaderboard().then(board => {
      if (live) {
        loaded.current = true
        setData(board)
      }
    }).catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, [visible, retry]))
  useEffect(() => {
    if (data || error) onReady()
  }, [data, error, onReady])
  if (!visible) return null

  const selected = data?.[period]
  const leaders = selected?.leaders.filter(item => item.reviewCount >= 3 && Number.isFinite(item.score)) ?? []
  const rows = expanded ? leaders : leaders.slice(0, 5)
  return <View onLayout={event => { top.current = event.nativeEvent.layout.y }} style={[S.card, styles.board]}>
    <View style={[S.row, styles.boardHeading]}>
      <Text accessibilityRole="header" style={S.name}>公司评分榜</Text>
      <View style={[S.row, { gap: 4 }]}>
        {(["year", "month"] as const).map(key => <Action key={key} label={key === "year" ? "年度" : "本月"}
          active={period === key} accessibilityState={{ selected: period === key }} aria-pressed={period === key}
          onPress={() => { if (period !== key) setBoard({ period: key, expanded: false }) }} />)}
      </View>
    </View>
    {error ? <Action label="无法加载榜单，点击重试" onPress={() => setRetry(n => n + 1)} /> :
      !selected ? <ActivityIndicator accessibilityLabel="正在加载榜单" color={colors.muted} style={styles.loader} /> : <>
        <Text style={[S.meta, { paddingBottom: 8 }]}>{selected.label} · 至少 3 人打分{demo ? " · 示例数据" : ""}</Text>
        {!rows.length && <Text style={[S.text, { paddingVertical: 12 }]}>本期还没有达到上榜条件的公司。</Text>}
        {rows.map((item, index) => <Link key={item.id} push asChild href={`/company/${item.id}`}>
          <Pressable accessibilityRole="link" onPress={beforeOpen}
            accessibilityLabel={`第 ${index + 1} 名，${item.name}，${item.industry}，${item.city}，${item.score.toFixed(1)} 分，${item.reviewCount} 份评分`}>
            {({ pressed }) => <View style={[S.row, styles.leader, pressed && styles.pressed]}>
              <Text style={[S.meta, styles.rank, medals[index]]}>{index + 1}</Text>
              <View style={styles.grow}>
                <Text numberOfLines={2} style={[S.name, styles.leaderName]}>{item.name}</Text>
                <Text style={S.meta} numberOfLines={2}>{[item.industry, item.city].filter(Boolean).join(" · ")}</Text>
              </View>
              <View style={{ alignItems: "flex-end", maxWidth: "39%" }}>
                <View style={styles.stars}>
                  <Star size={14} color={colors.gold} fill={colors.gold} />
                  <Text style={S.emphasis}>{item.score.toFixed(1)}</Text>
                </View>
                <Text style={S.meta}>{item.reviewCount} 份评分</Text>
              </View>
            </View>}
          </Pressable>
        </Link>)}
        {leaders.length > 5 && <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded}
          style={styles.expand} onPress={() => {
            if (expanded) onCollapse(top.current)
            setBoard({ period, expanded: !expanded })
          }}>
          <Text style={S.emphasis}>{expanded ? "收起榜单" : `查看前 ${leaders.length} 名`}</Text>
          <ChevronDown size={16} color={colors.primary} style={{ transform: [{ rotate: expanded ? "180deg" : "0deg" }] }} />
        </Pressable>}
      </>}
  </View>
}

function CompanyCard({ company, intent, beforeOpen }: {
  beforeOpen: () => void
  company: CompanyPreview & { registeredName?: string | null; reviewCount?: number }
  intent?: string
}) {
  const S = useDirectoryStyles()
  const styles = useStyles()
  const colors = useColors()
  const name = company.shortName?.trim() || company.name
  const fullName = company.registeredName?.trim() || company.name
  const count = company.ratingCount ?? 0
  const rated = count > 0 && company.employeeStars != null && Number.isFinite(company.employeeStars)
  const posting = intent === "post"
  const rating = intent === "rate"
  const community = { pathname: "/community", params: { companyId: company.id, name, compose: posting ? "1" : "0" } } as const
  const rate = `/company/${company.id}/ratings` as const
  return <View style={S.card}>
    <Link push asChild href={posting ? community : rating ? rate : `/company/${company.id}`}>
      <Pressable accessibilityRole="link" onPress={beforeOpen}>
        {({ pressed }) => <View style={[styles.identity, pressed && styles.pressed]}>
          <View style={S.row}>
            <View style={styles.monogram} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
              <Text style={S.name}>{Array.from(name)[0]?.toUpperCase()}</Text>
            </View>
            <View style={styles.grow}>
              <Text style={S.name}>{name}</Text>
              <View style={styles.metadata}>
                {!!company.industry && <Text style={S.meta}>{company.industry}</Text>}
                {!!company.city && <Text style={S.meta}>{company.city}</Text>}
              </View>
            </View>
          </View>
          {fullName !== name && <Text style={S.text}>{fullName}</Text>}
          <View style={styles.metadata}>
            {rated ? <>
              <View style={styles.stars}>
                <Star size={16} color={colors.gold} fill={colors.gold} />
                <Text style={S.name}>{company.employeeStars?.toFixed(1)}</Text>
                <Text style={S.meta}>/ 5</Text>
              </View>
              <Text style={S.meta}>{count} 份评分{demo ? "（含示例）" : ""}</Text>
            </> : <Text style={S.meta}>暂无评分</Text>}
            {!!company.reviewCount && <Text style={S.meta}>{company.reviewCount} 条长评价</Text>}
          </View>
        </View>}
      </Pressable>
    </Link>
    <View style={[S.row, styles.wrap]}>
      {!rating && <Action wide active={posting} label={posting ? "在这里发帖" : "公司社区"}
        accessibilityLabel={name + (posting ? "发帖" : "社区")} onPress={() => { beforeOpen(); router.push(community) }} />}
      {!posting && <Action wide active={rating} label="给公司打分" accessibilityLabel={`给${name}打分`} onPress={() => { beforeOpen(); router.push(rate) }} />}
    </View>
  </View>
}

function FilterSheet({ sheet, filter, cities, close, apply }: {
  sheet: Sheet; filter: Filter; cities: string[]; close: () => void; apply: (change: Partial<Filter>) => void
}) {
  const S = useDirectoryStyles()
  const styles = useStyles()
  const colors = useColors()
  const [keyword, setKeyword] = useState("")
  const byCity = sheet === "city"
  const options = byCity ? ["", ...cities].map(value => ({ value, label: value || "全部地区" }))
    : Object.entries(sorts).map(([value, label]) => ({ value, label }))
  return <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
    <SolidTopbar title={byCity ? "选择地区" : "排序方式"} right={<Action label="关闭" onPress={close} />} />
    <FlatList style={S.screen} contentContainerStyle={[S.body, { gap: 0 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      ListHeaderComponent={byCity && cities.length > 10 ? <TextInput style={[S.input, { marginBottom: 8 }]}
        accessibilityLabel="搜索地区" placeholder="搜索地区" placeholderTextColor={colors.muted}
        value={keyword} onChangeText={setKeyword} clearButtonMode="while-editing" /> : null}
      data={options.filter(item => item.label.includes(keyword.trim()))} keyExtractor={item => item.value || "all"}
      ListEmptyComponent={<Text style={S.meta}>没有匹配的地区，请换个关键词。</Text>}
      renderItem={({ item }) => {
        const selected = item.value === filter[sheet]
        return <Pressable accessibilityRole="button" accessibilityState={{ selected }} aria-pressed={selected} style={[S.row, styles.option]}
          onPress={() => { apply({ [sheet]: item.value }); close() }}>
          <Text style={[selected ? S.emphasis : S.text, styles.grow]}>{item.label}</Text>
          {selected && <Check color={colors.primary} size={18} />}
        </Pressable>
      }} />
  </Modal>
}

export default function DirectoryScreen() {
  const S = useDirectoryStyles()
  const styles = useStyles()
  const colors = useColors()
  const { intent } = useLocalSearchParams<{ intent?: string }>()
  const picking = intent === "rate" || intent === "post"
  const posting = intent === "post"
  const [previous] = useState(directoryReturn.read)
  const [query, setQuery] = useState(previous?.filter.term ?? "")
  const [filter, setFilter] = useState(previous?.filter ?? defaults)
  const [board, setBoard] = useState<BoardView>(previous?.board ?? { period: "year", expanded: false })
  const [boardReady, setBoardReady] = useState(false)
  const onBoardReady = useCallback(() => setBoardReady(true), [])
  const offset = useRef(0)
  const restoreOffset = useRef(previous?.offset ?? 0)
  const [sheet, setSheet] = useState<Sheet>()
  const [focused, setFocused] = useState(false)
  const [response, setResponse] = useState<{ filter: Filter; rows: DirectoryPage }>()
  const [failed, setFailed] = useState<Filter>()
  const [retry, setRetry] = useState(0)
  const input = useRef<TextInput>(null)
  const scroll = useRef<ScrollView>(null)
  const { city, sort, page, term } = filter
  const typing = query.trim() !== term
  const changed = !!city || sort !== defaults.sort
  const result = !typing && response?.filter === filter ? response.rows : undefined
  const error = !typing && failed === filter
  const showRanking = !picking && !query.trim() && !changed && page === 1

  function beforeOpen() {
    directoryReturn.save({ filter, board, offset: offset.current })
  }

  // A direct link may remount on Back, unlike a normal tab switch. Wait until
  // both lists have their real height before scrolling, even on a slow network.
  useEffect(() => {
    if (!restoreOffset.current || !result || (showRanking && !boardReady)) return
    const frame = requestAnimationFrame(() => {
      scroll.current?.scrollTo({ y: restoreOffset.current, animated: false })
      restoreOffset.current = 0
    })
    return () => cancelAnimationFrame(frame)
  }, [result, showRanking, boardReady])

  function scrollToTop() {
    scroll.current?.scrollTo({ y: 0, animated: false })
  }

  // Apply the input, filters and page together so resetting never requests an intermediate page.
  const apply = useCallback((change: Partial<Filter>) => {
    const next = { ...filter, term: query.trim(), page: 1, ...change }
    if (next.term === term && next.city === city && next.sort === sort && next.page === page) return
    restoreOffset.current = 0
    directoryReturn.clear()
    setFilter(next)
    scrollToTop()
  }, [filter, query, term, city, sort, page])

  useEffect(scrollToTop, [intent])
  useEffect(() => {
    if (!typing) return
    const timer = setTimeout(() => apply({}), 300)
    return () => clearTimeout(timer)
  }, [apply, typing])
  // Keep the same page mounted when returning from a rating or post, including its scroll offset.
  useFocusEffect(useCallback(() => {
    let live = true
    setFailed(undefined)
    getDirectory(filter.term, filter.page, filter.sort, filter.city)
      .then(rows => { if (live) setResponse({ filter, rows }) })
      .catch(() => { if (live) setFailed(filter) })
    return () => { live = false }
  }, [filter, retry]))

  function clearSearch() {
    setQuery("")
    apply({ term: "" })
    input.current?.focus()
  }

  return <View style={S.screen}>
    <SolidTopbar title="在场" />
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      onScroll={Platform.OS === "web" ? event => { offset.current = event.nativeEvent.contentOffset.y } : undefined}
      scrollEventThrottle={16} automaticallyAdjustKeyboardInsets contentContainerStyle={S.body}>
      <View style={[S.row, styles.wrap]}>
        <Text accessibilityRole="header" style={S.title}>{posting ? "选择社区" : picking ? "选择公司" : "公司库"}</Text>
        <Action label={picking ? "返回公司库" : "给我的公司打分"} active={!picking} onPress={() => {
          if (picking) input.current?.blur()
          else input.current?.focus()
          router.setParams({ intent: picking ? "" : "rate" })
        }} />
      </View>
      {picking && <Text style={S.meta}>{posting ? "选好公司后，在它的社区里发帖。" : "选择你工作过的公司。每家公司只计一票，可以修改。"}</Text>}
      <View style={{ gap: 8 }}>
        <View style={[S.row, S.input, styles.search, focused && { borderColor: colors.primary }]}>
          <Search size={18} color={colors.muted} />
          <TextInput ref={input} maxLength={80} accessibilityLabel="搜索公司" placeholder="搜索公司、品牌或股票代码"
            placeholderTextColor={colors.muted} style={styles.field} value={query} onChangeText={setQuery}
            autoCapitalize="none" autoCorrect={false} returnKeyType="search" onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)} onSubmitEditing={event => {
              const text = event.nativeEvent.text
              setQuery(text)
              if (text.trim() !== term) apply({ term: text.trim() })
              input.current?.blur()
            }} />
          {!!query && <Pressable onPress={clearSearch} style={styles.clear} accessibilityRole="button" accessibilityLabel="清空搜索">
            <X color={colors.muted} size={20} />
          </Pressable>}
        </View>
        <View style={[S.row, styles.wrap, { justifyContent: "flex-start" }]}>
          {(["city", "sort"] as const).map(key => {
            const active = key === "city" ? !!city : sort !== defaults.sort
            const label = key === "city" ? city || "全部地区" : sorts[sort]
            return <Pressable key={key} accessibilityRole="button" accessibilityState={{ expanded: sheet === key }} aria-expanded={sheet === key}
              accessibilityLabel={(key === "city" ? "地区，" : "排序，") + label} style={[S.button, styles.filter, active && S.active]}
              onPress={() => { input.current?.blur(); setSheet(key) }}>
              <Text style={[S.action, { flexShrink: 1 }, active && S.selectedText]}>{label}</Text>
              <ChevronDown size={15} color={active ? colors.onPrimary : colors.muted} />
            </Pressable>
          })}
          {changed && <Pressable accessibilityRole="button" accessibilityLabel="重置筛选" style={styles.reset}
            onPress={() => apply({ city: "", sort: defaults.sort })}><Text style={S.emphasis}>重置</Text></Pressable>}
        </View>
      </View>
      <Ranking visible={showRanking} board={board} setBoard={setBoard} beforeOpen={beforeOpen}
        onReady={onBoardReady} onCollapse={y => scroll.current?.scrollTo({ y, animated: false })} />
      <View style={[S.row, styles.wrap]} accessibilityLiveRegion="polite">
        <Text style={S.name} accessibilityRole="header">{query.trim() || city ? "筛选结果" : "全部公司"}</Text>
        {result && <Text style={S.meta}>{result.total.toLocaleString()} 家{page > 1 ? ` · 第 ${page} 页` : ""}</Text>}
      </View>
      {error ? <View style={S.panel}>
        <Text accessibilityRole="alert" style={S.text}>{result ? "公司列表更新失败，当前显示上次的结果。" : "公司列表加载失败，请稍后重试。"}</Text>
        <Action label="重新加载" onPress={() => setRetry(n => n + 1)} />
        {!result && page > 1 && <Action label="返回上一页" onPress={() => apply({ page: page - 1 })} />}
      </View> : !result ? <ActivityIndicator accessibilityLabel="正在查找公司" color={colors.muted} style={styles.loader} /> : null}
      {result?.companies.map(company => <CompanyCard key={company.id} company={company} intent={intent} beforeOpen={beforeOpen} />)}
      {result && !result.companies.length && !error && <View style={S.panel}>
        <Text style={S.name}>{page > 1 ? "这一页没有公司了" : term || city ? "没有匹配的公司" : "暂时没有收录的公司"}</Text>
        {!!term && <Text style={S.text}>试试公司简称、品牌或股票代码。</Text>}
        {page > 1 && <Action label="回到第一页" onPress={() => apply({ page: 1 })} />}
        {!!city && <Action active label="去掉地区限制" onPress={() => apply({ city: "" })} />}
        {!!term && <Action label="修改关键词" onPress={() => { scrollToTop(); input.current?.focus() }} />}
        {!term && !city && page === 1 && <Action label="重新加载" onPress={() => setRetry(n => n + 1)} />}
      </View>}
      {result && (page > 1 || result.nextPage != null) && <View style={[S.row, styles.wrap]}>
        <Action label="上一页" disabled={page === 1} onPress={() => apply({ page: page - 1 })} />
        <Text style={S.meta}>第 {page} 页</Text>
        <Action label="下一页" disabled={!result.nextPage} onPress={() => apply({ page: result.nextPage ?? page })} />
      </View>}
    </ScrollView>
    {sheet && <FilterSheet sheet={sheet} filter={filter} cities={response?.rows.cities ?? []} close={() => setSheet(undefined)} apply={apply} />}
  </View>
}

const useStyles = themed(colors => StyleSheet.create({
  wrap: { flexWrap: "wrap" },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.65 },
  loader: { paddingVertical: 20 },
  search: { paddingRight: 0, paddingVertical: 0, gap: 6 },
  field: { flex: 1, minWidth: 0, minHeight: 44, fontSize: 16, color: colors.ink, paddingVertical: 8, outlineStyle: "solid", outlineColor: "transparent", outlineWidth: 0 },
  clear: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center" },
  filter: { gap: 4, flexDirection: "row", paddingHorizontal: 10, maxWidth: "100%" },
  reset: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  option: { minHeight: 48, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  board: { paddingHorizontal: 12, paddingVertical: 4, gap: 0 },
  boardHeading: { flexWrap: "wrap", paddingTop: 5, paddingBottom: 6 },
  leader: { minHeight: 56, paddingVertical: 7, borderTopWidth: 1, borderTopColor: colors.borderSoft },
  leaderName: { fontSize: 15, lineHeight: 21 },
  rank: { minWidth: 22, textAlign: "center", lineHeight: 22, fontWeight: "700", borderRadius: 6, overflow: "hidden" },
  expand: { flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 44, gap: 4, borderTopWidth: 1, borderTopColor: colors.borderSoft },
  stars: { flexDirection: "row", alignItems: "center", gap: 4 },
  identity: { gap: 7 },
  monogram: { minWidth: 38, minHeight: 38, borderRadius: 11, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  metadata: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 10, rowGap: 3 },
}))
