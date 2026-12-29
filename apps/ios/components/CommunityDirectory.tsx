import { useEffect, useRef, useState } from "react"
import { ActivityIndicator, FlatList, TouchableOpacity, Text, TextInput, View } from "react-native"
import { Link, useScrollToTop } from "expo-router"
import { ChevronRight } from "lucide-react-native"
import { getDirectory, type CompanyPreview } from "../lib/api"
import { CompanyMark } from "./CompanyMark"
import { Action, useDirectoryStyles } from "./DirectoryUI"
import { SolidTopbar } from "./SinanPrimitives"
import { useColors } from "./Appearance"
import { createHistoryReturn } from "../lib/historyReturn"

const searchReturn = createHistoryReturn<string>()

// Every row opens a discussion board directly, even for companies without a post.
export function CommunityDirectory() {
  const S = useDirectoryStyles(), colors = useColors()
  const list = useRef<FlatList<CompanyPreview>>(null)
  useScrollToTop(list)
  const [query, setQuery] = useState(() => searchReturn.read() ?? "")
  const [rows, setRows] = useState<CompanyPreview[]>([])
  const [page, setPage] = useState(1)
  const [next, setNext] = useState<number | null>(null)
  const [retry, setRetry] = useState(0)
  const [pending, setPending] = useState(true)
  const [failed, setFailed] = useState(false)
  useEffect(() => { searchReturn.clear() }, [])
  useEffect(() => {
    let current = true
    setPending(true)
    setFailed(false)
    const timer = setTimeout(() => {
      getDirectory(query.trim(), page, "reviews", "").then(result => {
        if (!current) return
        if (!Array.isArray(result.companies)) throw new Error("公司列表暂不可用")
        setRows(existing => page === 1 ? result.companies : Array.from(new Map([...existing, ...result.companies].map(c => [c.id, c])).values()))
        setNext(result.nextPage && result.nextPage > page ? result.nextPage : null)
      }).catch(() => { if (current) setFailed(true) }).finally(() => { if (current) setPending(false) })
    }, page === 1 && query ? 240 : 0)
    return () => { current = false; clearTimeout(timer) }
  }, [page, query, retry])
  return <View style={S.screen}>
    <SolidTopbar title="发现公司社区" back />
    <View style={{ padding: 16, paddingBottom: 4 }}>
      <TextInput value={query} accessibilityLabel="搜索公司社区" clearButtonMode="while-editing"
        placeholder="搜索公司社区" placeholderTextColor={colors.muted} style={S.input} onChangeText={text => {
          setRows([]); setPage(1); setQuery(text)
        }} />
    </View>
    <FlatList ref={list} data={rows} keyExtractor={row => row.id} keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag" contentContainerStyle={[S.body, { paddingTop: 4, gap: 0 }]}
      renderItem={({ item }) => {
        const name = item.shortName || item.name
        return <Link push asChild href={{ pathname: "/company/[id]/community", params: { id: item.id, name } }}>
          <TouchableOpacity activeOpacity={0.65} accessibilityRole="link" accessibilityLabel={name + "社区"} onPress={() => searchReturn.save(query)}
            style={{ ...S.row, gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderColor: colors.borderSoft }}>
            <CompanyMark id={item.id} name={item.name} shortName={name} size={34} />
            <View style={{ flex: 1 }}>
              <Text style={S.emphasis} numberOfLines={2}>{name}</Text>
              <Text style={S.meta} numberOfLines={1}>{[item.city, item.industry].filter(Boolean).join(" · ")}</Text>
            </View>
            <ChevronRight size={16} color={colors.muted} />
          </TouchableOpacity>
        </Link>
      }}
      ListFooterComponent={<View style={{ paddingTop: 14 }}>
        {pending ? <ActivityIndicator accessibilityLabel="正在加载公司社区" /> :
          failed ? <Action label="加载失败，重试" onPress={() => setRetry(value => value + 1)} /> :
          !rows.length ? <Text style={S.text}>未找到匹配的公司，试试其他名称。</Text> :
          !!next && <Action label="更多公司社区" onPress={() => setPage(next)} />}
      </View>} />
  </View>
}
