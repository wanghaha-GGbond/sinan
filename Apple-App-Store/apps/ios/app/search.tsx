import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, FlatList, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native"
import { Link, router, useFocusEffect, useLocalSearchParams, useScrollToTop } from "expo-router"
import { ArrowLeftRight, Check, ChevronDown, MapPin, Search, Star, UsersRound, X } from "lucide-react-native"
import { themed, useColors } from "../components/Appearance"
import { SolidTopbar } from "../components/SinanPrimitives"
import { AppTopbar } from "../components/AppTopbar"
import { AddCompany } from "../components/AddCompany"
import { Glass } from "../components/Glass"
import { DirectoryBookmark, useDirectoryBookmarks, type Bookmarks } from "../components/DirectoryBookmarks"
import { CompanyRanking, type BoardView } from "../components/CompanyRanking"
import { CultureBadge } from "../components/CompanyCulture"
import { CompanyTitle, isCompanyScore } from "../components/CompanyTitle"
import { CitySuggestion } from "../components/CitySuggestion"
import { CompanyMark } from "../components/CompanyMark"
import { Action, useDirectoryStyles } from "../components/DirectoryUI"
import { getDirectory, type CompanyPreview, type DirectoryPage } from "../lib/api"
import { createHistoryReturn } from "../lib/historyReturn"
import { darkPalette } from "../theme"

const sorts = { featured: "综合推荐", reviews: "评价最多", score: "评分最高", recommendation: "推荐率最高", recent: "最近收录" }
const demo = process.env.EXPO_PUBLIC_DEMO_RATINGS === "true"
const popularCities = ["北京", "上海", "深圳", "广州", "杭州", "成都", "武汉", "南京", "苏州", "西安", "重庆", "长沙"]
const categories = ["大型国企", "央企", "上市公司", "在华外企", "独角兽", "国际学校"]
type Filter = { term: string; rated: boolean; city: string; sort: keyof typeof sorts; page: number }
const defaults: Filter = { term: "", rated: false, city: "", sort: "featured", page: 1 }
const directoryReturn = createHistoryReturn<{ filter: Filter; offset: number; board: BoardView }>()
type Sheet = "city" | "sort"

type Listing = CompanyPreview & {
  registeredName?: string | null; aliases?: string[] | null; size?: string | null; reviewCount?: number
  ratingSampleCount?: number; directionScore?: number; recommendationRate?: number
}

function staffLabel(size?: string | null) {
  if (typeof size !== "string") return
  const value = size.trim()
  if (!/\d[\s+万余多]*人/.test(value)) return
  const group = /^集团\s*·\s*(\d{4}\.\d{2})\s*·\s*([\d,]+\s*人)$/.exec(value)
  if (group) return `集团员工 ${group[2]} · ${group[1]}`
  // Keep narrower disclosures such as 研发人员约… or 总部超… in their original scope.
  return /^[约近超逾]?\s*\d/.test(value) ? `员工 ${value}` : value
}

function CompanyCard({ company, intent, beforeOpen, bookmarks, filter }: {
  beforeOpen: () => void
  company: Listing
  intent?: string
  bookmarks: Bookmarks
  filter: Filter
}) {
  const styles = useStyles()
  const name = company.shortName?.trim() || company.name
  const fullName = company.registeredName?.trim()
  const count = company.ratingCount ?? 0
  const samples = company.ratingSampleCount ?? 0
  const direction = company.directionScore
  const score = count > 0 && isCompanyScore(company.employeeStars) ? company.employeeStars :
    samples > 0 && typeof direction === "number" && isCompanyScore(direction / 2) ? direction / 2 : null
  const recommendation = company.recommendationRate
  const showRecommendation = filter.sort === "recommendation" && samples > 0 &&
    typeof recommendation === "number" && recommendation >= 0 && recommendation <= 100
  const posting = intent === "post"
  const rating = intent === "rate"
  const verifying = intent === "verify"
  const workplace = `/company/${company.id}/colleagues` as const
  const community = { pathname: "/community", params: { companyId: company.id, name, compose: posting ? "1" : "0" } } as const
  const rate = `/company/${company.id}/ratings` as const
  const subtitle = [company.city, company.industry].filter(Boolean).join(" · ")
  const staff = staffLabel(company.size)
  const code = company.aliases?.find(value => /^\d{6}$/.test(value))
  const summary = (filter.term || code) && [fullName !== name && fullName, code].filter(Boolean).join(" · ")
  return <View testID={`company-card-${company.id}`} style={styles.company}>
    <Glass kind="card" radius={18} />
    <Link push asChild href={verifying ? workplace : posting ? community : rating ? rate : `/company/${company.id}`}>
      <Pressable accessibilityRole="link" onPress={beforeOpen}>
        {({ pressed }) => <View style={[styles.identity, pressed && styles.pressed]}>
          <View style={{ marginTop: 2 }}><CompanyMark id={company.id} name={company.name} shortName={name} size={36} /></View>
          <View style={styles.grow}>
            <View style={styles.titleBlock}>
              <CompanyTitle name={name} score={score} />
              <View style={styles.metadata}>
                <CultureBadge company={company} />
                {!!subtitle && <Text style={[styles.note, styles.subtitle]} numberOfLines={1}>{subtitle}</Text>}
              </View>
            </View>
            {!!summary && <Text style={styles.note} numberOfLines={1}>{summary}</Text>}
            {showRecommendation && <Text style={styles.note}>推荐率 {recommendation}%</Text>}
            {!!staff && <View style={styles.staff}>
              <UsersRound size={13} color={styles.note.color} strokeWidth={1.7} accessible={false} />
              <Text style={[styles.note, styles.staffText]}>{staff}</Text>
            </View>}
          </View>
        </View>}
      </Pressable>
    </Link>
    <DirectoryBookmark key={typeof bookmarks.state === "object" ? bookmarks.state.owner : bookmarks.state}
      name={name} id={company.id} bookmarks={bookmarks} />
    <View style={styles.actions}>
      <View style={styles.counts}>
        {count > 0 && <Text style={styles.note}>{count.toLocaleString("zh-CN")} 份评分</Text>}
        {!!company.reviewCount && <Text style={styles.note}>{company.reviewCount} 条评价</Text>}
        {((demo && count > 0) || company.cbti?.generatedBy === "mock") && <Text style={styles.note}>含示例</Text>}
      </View>
      <View style={styles.links}>
        {rating && <Pressable accessibilityRole="button" accessibilityLabel={`查看${name}详情`}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          onPress={() => { beforeOpen(); router.push(`/company/${company.id}`) }}>
          <Text style={styles.actionText}>看详情</Text>
        </Pressable>}
        {verifying && <Pressable accessibilityRole="button" accessibilityLabel={name + "任职认证"}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          onPress={() => { beforeOpen(); router.push(workplace) }}>
          <Text style={[styles.actionText, styles.emphasis]}>任职认证</Text>
        </Pressable>}
        {!verifying && !rating && <Pressable accessibilityRole="button" accessibilityLabel={name + (posting ? "发帖" : "社区")}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          onPress={() => { beforeOpen(); router.push(community) }}>
          <Text style={[styles.actionText, posting && styles.emphasis]}>{posting ? "在这里发帖" : "公司社区"}</Text>
        </Pressable>}
        {!verifying && !posting && <Pressable accessibilityRole="button" accessibilityLabel={`给${name}打分`}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          onPress={() => { beforeOpen(); router.push(rate) }}>
          <Text style={[styles.actionText, styles.emphasis]}>给公司打分</Text>
        </Pressable>}
      </View>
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
  const quick = byCity && cities.length > 10 && !keyword.trim() ? popularCities.filter(city => cities.includes(city)) : []
  const choose = (city: string) => { apply({ city }); close() }
  const options = byCity ? ["", ...cities.filter(city => !quick.includes(city))].map(value => ({ value, label: value || "全部地区" }))
    : Object.entries(sorts).map(([value, label]) => ({ value, label }))
  return <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
    <SolidTopbar title={byCity ? "选择地区" : "排序方式"} right={<Action label="关闭" onPress={close} />} />
    <FlatList style={S.screen} contentContainerStyle={[S.body, { gap: 0 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      ListHeaderComponent={byCity ? <View>
        {cities.length > 10 && <TextInput style={[S.input, { marginBottom: 10 }]}
          accessibilityLabel="搜索地区" placeholder="搜索地区" placeholderTextColor={colors.muted}
          value={keyword} onChangeText={setKeyword} clearButtonMode="while-editing" />}
        {!keyword.trim() && <CitySuggestion choices={cities} select={choose} />}
        {quick.length > 0 && <View style={styles.quickCities}>
          {quick.map(city => <Pressable key={city} accessibilityRole="button" accessibilityState={{ selected: filter.city === city }}
            style={({ pressed }) => [styles.quickCity, filter.city === city && styles.quickCurrent, pressed && styles.pressed]}
            onPress={() => choose(city)}>
            <Text style={filter.city === city ? S.emphasis : S.text}>{city}</Text>
          </Pressable>)}
        </View>}
      </View> : <Text style={[S.meta, { marginBottom: 10 }]}>综合推荐优先展示知名公司，并参考评价和评分人数。不会影响评分榜名次。</Text>}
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
  const { width, fontScale } = useWindowDimensions()
  const narrow = width / fontScale < 366
  const bookmarks = useDirectoryBookmarks()
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const verifying = intent === "verify"
  const rating = intent === "rate"
  const posting = intent === "post"
  const picking = verifying || rating || posting
  const [previous] = useState(directoryReturn.read)
  const [query, setQuery] = useState(previous?.filter.term ?? "")
  const [filter, setFilter] = useState(previous?.filter ?? defaults)
  const [board, setBoard] = useState<BoardView>(previous?.board ?? { period: "year", expanded: false, compare: false, rules: false })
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
  useScrollToTop(scroll)
  const { city, sort, page, term, rated } = filter
  const typing = query.trim() !== term
  const changed = rated || !!city || sort !== defaults.sort
  const result = !typing && response?.filter === filter ? response.rows : undefined
  const error = !typing && failed === filter
  const showRanking = !picking && !query.trim() && !changed && page === 1
  const placeholder = focused || verifying || posting ? "公司、品牌或股票代码" : rating ? "搜索你工作过的公司"
    : narrow ? "搜自己的公司或同行" : "搜索自己的公司，或看看同行"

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
    if (next.term === term && next.city === city && next.sort === sort && next.page === page && next.rated === rated) return
    restoreOffset.current = 0
    directoryReturn.clear()
    setFilter(next)
    scrollToTop()
  }, [filter, query, term, city, sort, page, rated])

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
    getDirectory(filter.term, filter.page, filter.sort, filter.city, filter.rated)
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
    {picking ? <SolidTopbar title={posting ? "选择社区" : "选择公司"} right={
      <Pressable accessibilityRole="button" style={({ pressed }) => [styles.action, pressed && styles.pressed]} onPress={() => {
        input.current?.blur()
        if (rating) {
          setQuery("")
          setCategoriesOpen(false)
          apply(defaults)
        }
        router.setParams({ intent: "" })
      }}>
        <Text style={[styles.actionText, styles.emphasis]}>{rating ? "浏览其他公司" : "返回公司库"}</Text>
      </Pressable>
    } /> : <AppTopbar signedIn={bookmarks.signedIn} />}
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      onScroll={Platform.OS === "web" ? event => { offset.current = event.nativeEvent.contentOffset.y } : undefined}
      scrollEventThrottle={16} automaticallyAdjustKeyboardInsets contentContainerStyle={[S.body, styles.body]}>
      {picking ? <Text style={[S.meta, styles.help]}>{verifying ? "选择现在或曾经任职的公司，申请加入同事圈。" : posting ? "选好公司后，在它的社区里发帖。" : "搜索你工作过的公司，点公司名打分。每家公司只计一票，可以修改。"}</Text> :
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={styles.headingText}>公司库</Text>
          <Link push asChild href="/compare">
            <Pressable accessibilityRole="link" accessibilityLabel="公司对比" onPress={beforeOpen} style={styles.action}>
              {width / fontScale >= 360 && <ArrowLeftRight size={14} color={colors.ink} accessible={false} />}
              <Text style={[styles.actionText, styles.compare]}>公司对比</Text>
            </Pressable>
          </Link>
          <Pressable accessibilityRole="button" accessibilityLabel="给我的公司打分" accessibilityHint="搜索你工作过的公司"
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
            onPress={() => {
              setCategoriesOpen(false)
              router.setParams({ intent: "rate" })
              input.current?.focus()
            }}>
            <View style={styles.ratePill}>
              <Glass kind="gold" radius={17} />
              <Star size={15} color={colors.gold} fill={colors.gold} strokeWidth={1.3} style={{ position: "relative" }} accessible={false} />
              <Text style={[styles.actionText, styles.invite]}>给我的公司打分</Text>
            </View>
          </Pressable>
        </View>}
      <View>
        <View style={[S.row, S.input, styles.search, focused && { borderColor: colors.orbit }]}>
          <Glass kind="card" radius={16} />
          <Search size={18} color={focused ? colors.orbit : colors.muted} style={{ position: "relative" }} accessible={false} />
          <TextInput ref={input} maxLength={80} accessibilityLabel="搜索公司" placeholder={placeholder}
            placeholderTextColor={colors.muted} style={[styles.field, !query && !focused && styles.placeholder]} value={query}
            onChangeText={text => { setCategoriesOpen(false); setQuery(text) }}
            autoCapitalize="none" autoCorrect={false} returnKeyType="search" onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)} onSubmitEditing={event => {
              const text = event.nativeEvent.text
              setQuery(text)
              if (text.trim() !== term) apply({ term: text.trim() })
              input.current?.blur()
            }} />
          {query ? <Pressable onPress={clearSearch} style={styles.clear} accessibilityRole="button" accessibilityLabel="清空搜索">
            <X color={colors.muted} size={18} />
          </Pressable> : <Pressable accessibilityRole="button" accessibilityState={{ expanded: categoriesOpen }}
            aria-expanded={categoriesOpen} style={[styles.action, styles.categoryButton]}
            onPress={() => { input.current?.blur(); setCategoriesOpen(value => !value) }}>
            <Text style={[styles.categoryText, categoriesOpen && styles.emphasis]}>分类</Text>
            <View style={categoriesOpen && styles.rotated}>
              <ChevronDown size={14} color={categoriesOpen ? colors.orbit : colors.muted} />
            </View>
          </Pressable>}
        </View>
        <View style={[S.row, styles.wrap, styles.filters]}>
          {(["city", "sort"] as const).map(key => {
            const active = key === "city" ? !!city : sort !== defaults.sort
            const label = key === "city" ? city || "全部地区" : sorts[sort]
            return <Pressable key={key} accessibilityRole="button" accessibilityState={{ expanded: sheet === key }} aria-expanded={sheet === key}
              accessibilityLabel={(key === "city" ? "地区，" : "排序，") + label}
              style={[styles.action, styles.filter, key === "sort" && styles.sort]}
              onPress={() => { input.current?.blur(); setSheet(key) }}>
              {key === "city" && !narrow && <MapPin size={14} color={active ? colors.orbit : colors.muted} />}
              <Text numberOfLines={1} style={[styles.filterText, narrow && styles.smallText, active && styles.emphasis]}>{label}</Text>
              <ChevronDown size={14} color={active ? colors.orbit : colors.muted} />
            </Pressable>
          })}
          <Pressable accessibilityRole="checkbox" accessibilityLabel="只看有评价或评分" accessibilityState={{ checked: rated }}
            aria-checked={rated} style={styles.action} onPress={() => { input.current?.blur(); apply({ rated: !rated }) }}>
            <View style={[styles.check, rated && styles.checked]}>
              {rated && <Check size={13} strokeWidth={3} color={colors.onPrimary} />}
            </View>
            <Text style={[styles.filterText, narrow && styles.smallText, rated && styles.emphasis]}>{width > 400 && "只看"}有评价或评分</Text>
          </Pressable>
        </View>
        {categoriesOpen && !query && <View style={styles.categories}>
          {categories.map(category => <Pressable key={category} accessibilityRole="button"
            style={({ pressed }) => [styles.category, pressed && styles.pressed]}
            onPress={() => { setCategoriesOpen(false); setQuery(category); apply({ term: category }) }}>
            <Text style={styles.filterText}>{category}</Text>
          </Pressable>)}
        </View>}
      </View>
      <CompanyRanking visible={showRanking} board={board} setBoard={setBoard} beforeOpen={beforeOpen}
        onReady={onBoardReady} onCollapse={y => scroll.current?.scrollTo({ y, animated: false })} />
      <View style={[S.row, styles.wrap, styles.section]}>
        <View style={styles.total} accessibilityLiveRegion="polite">
          <Text style={styles.sectionText} accessibilityRole="header">{city && !query.trim() ? city + "公司" : query.trim() || changed ? "搜索结果" : "全部公司"}</Text>
          {result && <Text style={styles.totalText}>{result.total.toLocaleString("zh-CN")}{page > 1 ? ` · 第 ${page} 页` : ""}</Text>}
        </View>
        {changed || query.trim() ? <Pressable accessibilityRole="button"
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          onPress={() => { setQuery(""); setCategoriesOpen(false); apply(defaults) }}>
          <Text style={styles.actionText}>清除筛选</Text>
        </Pressable> : <AddCompany initialName={query.trim()} />}
      </View>
      {error ? <View style={S.panel}>
        <Text accessibilityRole="alert" style={S.text}>{result ? "公司列表更新失败，当前显示上次的结果。" : "公司列表加载失败，请稍后重试。"}</Text>
        <Action label="重新加载" onPress={() => setRetry(n => n + 1)} />
        {!result && page > 1 && <Action label="返回上一页" onPress={() => apply({ page: page - 1 })} />}
      </View> : !result ? <ActivityIndicator accessibilityLabel="正在查找公司" color={colors.muted} style={styles.loader} /> : null}
      {result?.companies.map(company => <CompanyCard key={company.id} company={company} intent={intent} filter={filter}
        bookmarks={bookmarks} beforeOpen={beforeOpen} />)}
      {result && !result.companies.length && !error && <View style={S.panel}>
        <Text style={S.name}>{page > 1 ? "这一页没有公司了" : term || changed ? "没有匹配的公司" : "暂时没有收录的公司"}</Text>
        {!!term && <Text style={S.text}>试试公司简称、品牌或股票代码。</Text>}
        {page > 1 && <Action label="回到第一页" onPress={() => apply({ page: 1 })} />}
        {!!city && <Action active label="去掉地区限制" onPress={() => apply({ city: "" })} />}
        {!!term && <Action label="修改关键词" onPress={() => { scrollToTop(); input.current?.focus() }} />}
        {!term && !changed && page === 1 && <Action label="重新加载" onPress={() => setRetry(n => n + 1)} />}
      </View>}
      {result && !error && (changed || !!query.trim()) && <View style={styles.helpRow}>
        <Text style={S.meta}>找不到自己的公司？</Text>
        <AddCompany initialName={query.trim()} />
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
  grow: { flex: 1, minWidth: 0, gap: 3 },
  body: { gap: 0, paddingTop: 8 },
  pressed: { opacity: 0.65 },
  loader: { paddingVertical: 20 },
  help: { paddingBottom: 10 },
  helpRow: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "center", paddingVertical: 8 },
  heading: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 8, marginBottom: 8 },
  headingText: { marginRight: "auto", color: colors.ink, fontSize: 22, lineHeight: 31, fontWeight: "700", letterSpacing: -0.5 },
  compare: { color: colors.ink, fontWeight: "600" },
  ratePill: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 11,
    minHeight: 34, borderRadius: 17, borderWidth: 1, borderColor: colors === darkPalette ? "#5A4C34" : "#F0DBAE" },
  invite: { color: colors === darkPalette ? "#FFDC97" : "#764A0A", fontWeight: "600" },
  search: { paddingRight: 4, paddingVertical: 0, gap: 8, borderRadius: 16, borderColor: colors === darkPalette ? colors.border : "#DDE5F1" },
  field: { flex: 1, position: "relative", minWidth: 0, minHeight: 44, fontSize: 16, color: colors.ink,
    paddingVertical: 8, outlineStyle: "solid", outlineColor: "transparent", outlineWidth: 0 },
  placeholder: { fontSize: 14 },
  rotated: { transform: [{ rotate: "180deg" }] },
  clear: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center" },
  categoryButton: { gap: 4, paddingHorizontal: 8 },
  categoryText: { fontSize: 14, fontWeight: "500", color: colors.muted },
  categories: { flexDirection: "row", flexWrap: "wrap", padding: 4, marginBottom: 8, borderRadius: 12, backgroundColor: colors.surfaceMuted },
  category: { minHeight: 44, width: "33.333%", alignItems: "center", justifyContent: "center" },
  filters: { marginBottom: 4, rowGap: 0 },
  filter: { flex: 1, minWidth: 76, gap: 2, paddingHorizontal: 4, justifyContent: "space-between" },
  sort: { flex: 1.1, minWidth: 82 },
  filterText: { color: colors.ink, fontSize: 14, fontWeight: "500", flexShrink: 1 },
  smallText: { fontSize: 12 },
  check: { width: 16, height: 16, borderRadius: 3, borderWidth: 1, borderColor: colors.mutedLight, alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: colors.primary, borderColor: colors.primary },
  quickCities: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  quickCity: { flexBasis: "21%", flexGrow: 1, minHeight: 44, justifyContent: "center", alignItems: "center",
    borderRadius: 13, borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: colors.surface },
  quickCurrent: { borderColor: colors.orbit, backgroundColor: colors.primarySoft },
  option: { minHeight: 48, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  section: { minHeight: 54, paddingTop: 8, paddingBottom: 2, alignContent: "center" },
  sectionText: { fontSize: 16, lineHeight: 24, color: colors.ink, fontWeight: "600" },
  total: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: 8 },
  totalText: { color: colors.muted, fontSize: 14, lineHeight: 20, fontVariant: ["tabular-nums"] },
  company: { paddingTop: 12, paddingHorizontal: 14, paddingBottom: 2, marginBottom: 12, borderRadius: 18,
    overflow: "hidden", borderWidth: 1, borderColor: colors === darkPalette ? "#FFFFFF1A" : "#DDE5F1", backgroundColor: colors.surface },
  identity: { flexDirection: "row", gap: 10, alignItems: "flex-start", minHeight: 44 },
  titleBlock: { paddingRight: 44, gap: 3 },
  metadata: { flexDirection: "row", alignItems: "center", gap: 8 },
  subtitle: { flexShrink: 1 },
  staff: { flexDirection: "row", alignItems: "center", gap: 5 },
  staffText: { flexShrink: 1, color: colors.textSecondary, fontVariant: ["tabular-nums"] },
  note: { fontSize: 12, lineHeight: 16, color: colors.muted, maxWidth: "100%" },
  actions: { flexDirection: "row", columnGap: 4, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" },
  counts: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8, paddingVertical: 4 },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, marginLeft: "auto" },
  action: { flexDirection: "row", gap: 6, minHeight: 44, minWidth: 44, alignItems: "center" },
  actionText: { color: colors.muted, fontSize: 13, lineHeight: 19, fontWeight: "500" },
  emphasis: { color: colors.orbit, fontWeight: "600" },
}))
