import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native"
import { router, useFocusEffect } from "expo-router"
import { Search } from "lucide-react-native"
import { SolidTopbar } from "../components/SinanPrimitives"
import { Action, S } from "../components/DirectoryUI"
import { getDirectory, getLeaderboard, type DirectoryPage, type Leaderboard } from "../lib/api"

const sorts = [["reviews","评价最多"], ["score","评分最高"], ["recent","最近收录"]]
const demo = process.env.EXPO_PUBLIC_DEMO_RATINGS === "true"

function Ranking() {
  const [data, setData] = useState<Leaderboard>()
  const [period, setPeriod] = useState<keyof Leaderboard>("year")
  const [error, setError] = useState(false)
  useFocusEffect(useCallback(() => {
    let live = true
    getLeaderboard().then(board => { if (live) { setData(board); setError(false) } })
      .catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, []))
  const selected = data?.[period]
  return <View style={S.panel}>
    <View style={S.row}>
      <View style={{ flex: 1 }}>
        <Text style={S.green}>{selected?.label}</Text>
        <Text style={S.name}>公司评分榜</Text>
      </View>
      {(["year","month"] as const).map(key => <Action key={key} label={key === "year" ? "年度" : "本月"}
        active={period === key} accessibilityState={{ selected: period === key }} onPress={() => setPeriod(key)} />)}
    </View>
    <Text style={S.meta}>{demo ? "示例数据 · " : ""}按平均分排序，至少 3 人打分。</Text>
    {error ? <Text style={S.error}>暂时无法加载榜单</Text> : !selected ? <ActivityIndicator /> :
      !selected.leaders.length ? <Text style={S.text}>这个周期还没有满足条件的公司</Text> :
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }} key={period}>
        {selected.leaders.map((item, index) =>
          <Pressable key={item.id} accessibilityRole="link" onPress={() => router.push(`/company/${item.id}`)}
            style={[S.card, { width: 158, gap: 5 }]}>
            <View style={S.row}><Text style={S.green}>#{index + 1}</Text><Text style={S.green}>★ {item.score.toFixed(1)}</Text></View>
            <Text numberOfLines={1} style={S.name}>{item.name}</Text>
            <Text style={S.meta} numberOfLines={1}>{item.industry} · {item.city}</Text>
            <Text style={S.meta}>{item.reviewCount} 份评分</Text>
          </Pressable>)}
      </ScrollView>}
  </View>
}

export default function DirectoryScreen() {
  const [picking, setPicking] = useState(false)
  const [query, setQuery] = useState("")
  const [term, setTerm] = useState("")
  const [city, setCity] = useState("")
  const [chooseCity, setChooseCity] = useState(false)
  const [sort, setSort] = useState("reviews")
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<DirectoryPage>()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(true)
  const [retry, setRetry] = useState(0)
  const input = useRef<TextInput>(null)
  const scroll = useRef<ScrollView>(null)

  useEffect(() => {
    const timer = setTimeout(() => { setTerm(query.trim()); setPage(1) }, 240)
    return () => clearTimeout(timer)
  }, [query])
  useFocusEffect(useCallback(() => {
    let live = true
    setBusy(true)
    setError(false)
    getDirectory(term, page, sort, city)
      .then(rows => { if (live) setResult(rows) })
      .catch(() => { if (live) setError(true) })
      .finally(() => { if (live) setBusy(false) })
    return () => { live = false }
  }, [term, page, sort, city, retry]))

  function changePage(n: number) {
    setPage(n)
    scroll.current?.scrollTo({ y: 0, animated: false })
  }
  return <View style={S.screen}>
    <SolidTopbar title="在场" />
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={S.body}>
      <View style={S.row}><Text style={S.title}>{picking ? "选择公司" : "公司库"}</Text>
        <Action label={picking ? "返回公司库" : "★ 给我的公司打分"} active={!picking} onPress={() => {
          if (picking) input.current?.blur()
          else input.current?.focus()
          setPicking(!picking)
        }} />
      </View>
      {picking && <Text style={S.meta}>请选择你工作过的公司。打分后仍可修改，每家公司只计一票。</Text>}
      <View style={[S.panel, { padding: 10 }]}>
        <View style={[S.row, S.input]}>
          <Search size={17} color="#61726d" />
          <TextInput ref={input} maxLength={80} accessibilityLabel="搜索公司" placeholder="搜索公司、品牌或股票代码"
            style={{ flex: 1, fontSize: 16 }} value={query} onChangeText={setQuery} returnKeyType="search" />
          {!!query && <Pressable onPress={() => setQuery("")} hitSlop={8} accessibilityLabel="清空搜索"><Text style={S.text}>×</Text></Pressable>}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 4 }}>
          <Action label={(city || "地区") + " ▾"} onPress={() => setChooseCity(true)} />
          {sorts.map(([key, label]) => <Action key={key} label={label} active={sort === key}
            onPress={() => { setSort(key); setPage(1) }} />)}
        </ScrollView>
      </View>
      {!picking && !query && !city && page === 1 && sort === "reviews" && <Ranking />}
      <View style={S.row}>
        <Text style={S.name}>{query || city ? "筛选结果" : "全部公司"}</Text>
        {!busy && !error && <Text style={S.meta}>{result?.total.toLocaleString()} 家</Text>}
      </View>
      {busy || term !== query.trim() ? <ActivityIndicator /> : error ? <Action label="加载失败，点击重试" onPress={() => setRetry(n => n + 1)} /> :
        result?.companies.map(company => {
          const name = company.shortName || company.name
          return <View key={company.id} style={S.card}>
            <Pressable accessibilityRole="link" onPress={() => router.push(picking ? `/company/${company.id}/ratings` : `/company/${company.id}`)} style={{ gap: 6 }}>
              <View style={S.row}>
                <Text style={[S.name, { flex: 1 }]}>{name}</Text>
                <Text style={S.green}>{company.employeeStars == null ? "暂无评分" : "★ " + company.employeeStars.toFixed(1)}</Text>
              </View>
              <Text style={S.meta}>{company.industry} · {company.city} · {company.ratingCount ?? 0} 份评分{demo && !!company.ratingCount ? "（含示例）" : ""}</Text>
              {!!company.description && <Text style={S.text} numberOfLines={2}>{company.description}</Text>}
            </Pressable>
            <Action label="给公司打分" accessibilityLabel={`给${name}打分`} onPress={() => router.push(`/company/${company.id}/ratings`)} />
          </View>
        })}
      {!busy && !error && !result?.total && <Text style={S.meta}>没有找到公司，请更换关键词或地区。</Text>}
      {!busy && !error && <View style={S.row}>
        <Action label="上一页" disabled={page === 1} onPress={() => changePage(page - 1)} />
        <Text style={S.meta}>第 {page} 页</Text>
        <Action label="下一页" disabled={!result?.nextPage} onPress={() => changePage(page + 1)} />
      </View>}
    </ScrollView>
    <Modal visible={chooseCity} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setChooseCity(false)}>
      <SolidTopbar title="选择地区" right={<Action label="关闭" onPress={() => setChooseCity(false)} />} />
      <FlatList data={["", ...(result?.cities ?? [])]} keyExtractor={value => value}
        renderItem={({ item }) => <Pressable style={{ padding: 16 }} onPress={() => { setCity(item); setPage(1); setChooseCity(false) }}>
          <Text style={item === city ? S.green : S.text}>{item || "全部地区"}</Text>
        </Pressable>} />
    </Modal>
  </View>
}
