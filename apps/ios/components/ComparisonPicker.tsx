import { useCallback, useRef, useState, type RefObject } from "react"
import { useFocusEffect } from "expo-router"
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native"
import { Plus, Search, X } from "lucide-react-native"
import type { ComparisonChoice } from "@sinan/shared/company-comparison"
import { ApiError, followedCompanies, searchComparisonCompanies } from "../lib/api"
import { useColors, themed } from "./Appearance"
import { CompanyMark } from "./CompanyMark"
import { Action, useDirectoryStyles } from "./DirectoryUI"

export function companyId(value: unknown) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value) ? value : ""
}

type ChoiceProps = {
  owner?: string
  recheck: () => void
  input: RefObject<TextInput | null>
  left: string
  right: string
  select: (id: string) => void
  reveal: () => void
  initial: RefObject<ComparisonChoice[] | undefined>
}

export function ComparisonPicker({ side, cancel, owner, recheck, ...props }: Omit<ChoiceProps, "initial"> & {
  side: "left" | "right"; cancel?: () => void
}) {
  const S = useStyles()
  const D = useDirectoryStyles()
  const [following, setFollowing] = useState<string>()
  const source = owner && following === owner ? owner : undefined
  const initial = useRef<ComparisonChoice[]>(undefined)
  const denied = useCallback(() => {
    setFollowing(undefined)
    recheck()
  }, [recheck])
  return <View style={S.picker}>
    <View style={[D.row, { flexWrap: "wrap" }]}>
      <Text accessibilityRole="header" style={S.title}>{cancel ? "更换" : "添加"}{side === "left" ? "左" : "右"}侧公司</Text>
      <View style={D.row}>
        {owner && <Pressable accessibilityRole="button" aria-pressed={!!source} accessibilityState={{ selected: !!source }}
          onPress={() => setFollowing(source ? undefined : owner)} style={S.tap}>
          <Text style={S.action}>{source ? "搜索全部公司" : "我关注的公司"}</Text>
        </Pressable>}
        {cancel && <Pressable onPress={cancel} accessibilityRole="button" style={S.tap}>
          <Text style={S.action}>取消</Text>
        </Pressable>}
      </View>
    </View>
    {/* A private search, its results and its in-flight callbacks all belong
        to one verified owner. Never send the filter to public search. */}
    <Choices key={source ? "private:" + source : "public"} {...props} owner={source} recheck={denied} initial={initial} />
  </View>
}

function Choices({ input, left, right, select, reveal, initial, owner, recheck }: ChoiceProps) {
  const colors = useColors()
  const S = useStyles()
  const D = useDirectoryStyles()
  const [query, setQuery] = useState("")
  const keyword = query.trim()
  const term = owner ? "" : keyword
  const [response, setResponse] = useState<{ term: string; items?: ComparisonChoice[] }>()
  const [retry, setRetry] = useState(0)
  const [focused, setFocused] = useState(false)
  const [limit, setLimit] = useState(12)

  // Keep the initial suggestions while choosing the second company. Never
  // display a response (including an empty state) for an older search term.
  useFocusEffect(useCallback(() => {
    if (!owner && !term && initial.current) {
      setResponse({ term, items: initial.current })
      return
    }
    let live = true
    const timer = setTimeout(async () => {
      try {
        if (owner) {
          const follows = await followedCompanies(owner, true)
          if (!live) return
          if (follows.companyIds.length && !follows.companies) {
            setResponse({ term })
          } else {
            const items = (follows.companies ?? []).map(item => ({ ...item, city: "" }))
            setResponse({ term, items })
          }
          return
        }
        const items = await searchComparisonCompanies(term)
        if (!live) return
        if (!term) initial.current = items
        setResponse({ term, items })
      } catch (error) {
        if (!live) return
        if (owner && error instanceof ApiError && (error.status === 401 || error.status === 409)) recheck()
        else setResponse({ term })
      }
    }, term ? 300 : 0)
    return () => {
      live = false
      clearTimeout(timer)
      if (owner) setResponse(undefined)
    }
  }, [term, retry, owner, recheck, initial]))

  function clear() {
    setQuery("")
    input.current?.focus()
  }

  const items = owner && keyword ? response?.items?.filter(item =>
    [item.shortName, item.name].some(name => name?.toLowerCase().includes(keyword.toLowerCase()))) : response?.items
  return <>
    <View style={[D.row, D.input, S.search, focused && { borderColor: colors.orbit }]}>
      <Search size={17} color={colors.muted} accessible={false} />
      <TextInput accessibilityLabel={owner ? "搜索已关注公司" : "搜索公司"} ref={input} placeholder={owner ? "在关注中搜索" : "公司名称、简称或品牌"}
        placeholderTextColor={colors.muted} value={query} style={S.field} maxLength={80} autoCapitalize="none"
        returnKeyType="search" autoCorrect={false} onChangeText={text => { setQuery(text); setLimit(12) }} onSubmitEditing={() => input.current?.blur()}
        onFocus={() => { setFocused(true); reveal() }} onBlur={() => setFocused(false)} />
      {!!query && <Pressable accessibilityRole="button" accessibilityLabel="清空搜索" style={S.tap} onPress={clear}>
        <X color={colors.muted} size={19} accessible={false} />
      </Pressable>}
    </View>
    {response?.term !== term ? <ActivityIndicator accessibilityLabel="搜索中" color={colors.muted} style={S.tap} />
      : !items ? <View style={D.row}>
        <Text accessibilityRole="alert" style={[D.meta, S.grow]}>公司列表暂时无法加载。</Text>
        <Action label="重试搜索" onPress={() => { setResponse(undefined); setRetry(n => n + 1) }} />
      </View> : !items.length ? <View style={D.row}>
        <Text accessibilityLiveRegion="polite" style={[D.meta, S.grow]}>{keyword ? "没有匹配的公司，试试其他名称。" : owner ? "还没有关注公司。" : "暂无可选公司。"}</Text>
        {keyword ? <Action label="修改关键词" onPress={clear} /> : !owner &&
          <Action label="重新加载" onPress={() => { initial.current = undefined; setResponse(undefined); setRetry(n => n + 1) }} />}
      </View> : <View>
        {items.slice(0, limit).map(item => {
          const selected = item.id === left || item.id === right
          const name = item.shortName?.trim() || item.name
          const detail = [item.city, item.name !== name && item.name].filter(Boolean).join(" · ")
          return <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ disabled: selected }} disabled={selected}
            accessibilityLabel={(selected ? "已选择" : "选择") + name + (detail ? "，" + detail : "")}
            style={({ pressed }) => [D.row, S.result, pressed && { opacity: 0.6 }]} onPress={() => {
              input.current?.blur()
              setQuery("")
              select(item.id)
            }}>
            <CompanyMark id={item.id} name={item.name} shortName={name} />
            <View style={S.grow}>
              <Text style={S.name}>{name}</Text>
              {!!detail && <Text style={S.note}>{detail}</Text>}
            </View>
            {selected ? <Text style={S.note}>已选择</Text> : <Plus size={18} color={colors.orbit} accessible={false} />}
          </Pressable>
        })}
        {items.length > limit && <Action label="显示更多公司" onPress={() => setLimit(n => n + 12)} />}
      </View>}
  </>
}

const useStyles = themed(colors => StyleSheet.create({
  picker: { gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  title: { fontSize: 16, fontWeight: "700", color: colors.ink, lineHeight: 23 },
  action: { fontSize: 14, fontWeight: "600", color: colors.orbit },
  search: { paddingRight: 0, paddingVertical: 0, gap: 6 },
  field: { flex: 1, minWidth: 0, minHeight: 44, fontSize: 16, color: colors.ink, paddingVertical: 8,
    outlineStyle: "solid", outlineWidth: 0, outlineColor: "transparent" },
  tap: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
  result: { minHeight: 56, paddingVertical: 10, gap: 10, borderBottomColor: colors.borderSoft, borderBottomWidth: StyleSheet.hairlineWidth },
  name: { color: colors.ink, fontWeight: "600", fontSize: 15, lineHeight: 22 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18 },
}))
