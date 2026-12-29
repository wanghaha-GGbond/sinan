import { useEffect, useRef, useState } from "react"
import { ActivityIndicator, Pressable, Text, TextInput, View, useWindowDimensions } from "react-native"
import { Link, router } from "expo-router"
import { ChevronRight, Search, X } from "lucide-react-native"
import type { ForumFollows } from "@sinan/shared"
import { followedCompanies } from "../lib/api"
import { useColors } from "./Appearance"
import { CompanyMark } from "./CompanyMark"
import { Action, useDirectoryStyles } from "./DirectoryUI"
import type { RevealForumField } from "./ForumComposer"

export type FollowFilter = { expanded: boolean; query: string }
const preview = 3

// The company index and the posts are independent reads. A slow discussion
// must not prevent a member from opening a followed company with no posts.
export function FollowingCompanies({ owner, fromPersonal, filter, change, beforeOpen, denied, emptyFeed, reveal }: {
  owner: string; fromPersonal: boolean; filter?: FollowFilter; change: (next: FollowFilter) => void
  beforeOpen: () => void; denied: (cause: unknown) => boolean; emptyFeed: boolean
  reveal: RevealForumField
}) {
  const S = useDirectoryStyles()
  const colors = useColors()
  const input = useRef<TextInput>(null)
  const field = useRef<View>(null)
  const { height } = useWindowDimensions()
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (focused && height < 460) reveal(field.current, undefined, 8)
  }, [focused, height, reveal])
  const [data, setData] = useState<ForumFollows | "failed">()
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    followedCompanies(owner, true).then(result => {
      if (active) setData(result)
    }).catch(cause => {
      if (active && !denied(cause)) setData("failed")
    })
    return () => { active = false }
  }, [owner, retry, denied])

  if (!data) return <View style={[S.row, { minHeight: 44, justifyContent: "flex-start" }]}>
    <ActivityIndicator color={colors.muted} />
    <Text accessibilityLiveRegion="polite" style={S.meta}>正在加载关注的公司</Text>
  </View>
  if (data === "failed" || (!data.companies && data.companyIds.length > 0)) {
    return <View style={[S.row, { flexWrap: "wrap" }]}>
      <Text accessibilityRole="alert" style={[S.text, { flexBasis: 150, flexGrow: 1 }]}>
        {data !== "failed" && "已关注 " + data.companyIds.length + " 家，"}公司列表暂不可用。
      </Text>
      <Action label="重试公司列表" onPress={() => { setData(undefined); setRetry(n => n + 1) }} />
    </View>
  }
  const companies = data.companies ?? []
  if (!companies.length) return <View style={S.panel}>
    <Text accessibilityRole="header" style={S.name}>还没有关注公司</Text>
    <Text style={S.text}>在公司社区点「关注」，就能在这里看到它的讨论。</Text>
    <Action label="找公司讨论" onPress={() => { beforeOpen(); router.navigate("/search") }} />
  </View>

  const expanded = companies.length > preview && !!filter?.expanded
  const searchable = expanded && companies.length > 8
  const query = searchable ? filter?.query ?? "" : ""
  const keyword = query.trim().toLowerCase()
  const visible = !expanded ? companies.slice(0, preview) : !keyword ? companies :
    companies.filter(item => item.name.toLowerCase().includes(keyword) || item.shortName?.toLowerCase().includes(keyword))

  return <View style={{ gap: 4 }}>
    <View style={[S.row, { flexWrap: "wrap" }]}>
      <Text accessibilityRole="header" style={S.name}>已关注 {companies.length} 家</Text>
      {companies.length > preview && <Action label={expanded ? "收起" : "查看全部"} aria-expanded={expanded}
        accessibilityState={{ expanded }} onPress={() => change({ expanded: !expanded, query: "" })} />}
    </View>
    {searchable && <View ref={field} collapsable={false} style={[S.row, { backgroundColor: colors.surfaceHover,
      borderRadius: 12, paddingLeft: 12, borderWidth: 1, borderColor: focused ? colors.primary : "transparent" }]}>
      <Search size={17} color={colors.muted} accessible={false} />
      <TextInput ref={input} accessibilityLabel="搜索已关注公司" placeholder="按名称或简称搜索" value={query}
        placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} returnKeyType="search"
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onSubmitEditing={() => input.current?.blur()}
        onChangeText={query => change({ expanded: true, query })}
        style={{ flex: 1, minWidth: 0, minHeight: 44, color: colors.ink, fontSize: 16,
          outlineStyle: "solid", outlineColor: "transparent", outlineWidth: 0 }} />
      {!!query && <Pressable accessibilityRole="button" accessibilityLabel="清空搜索"
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        onPress={() => { change({ expanded: true, query: "" }); input.current?.focus() }}>
        <X size={19} color={colors.ink} />
      </Pressable>}
    </View>}
    {keyword && <Text accessibilityLiveRegion="polite" style={S.meta}>
      {visible.length ? "找到 " + visible.length + " 家公司" : "没有匹配的公司，试试其他名称或简称。"}
    </Text>}
    {visible.map(({ id, name, shortName }) =>
      <View key={id} style={S.row}>
        <Link push asChild href={fromPersonal
          ? { pathname: "/company/[id]/community", params: { id, name } }
          : { pathname: "/community", params: { companyId: id, name } }}>
          <Pressable accessibilityRole="link" accessibilityLabel={name + "社区"} onPress={beforeOpen} style={{ flex: 1, minWidth: 0 }}>
            {({ pressed }) => <View style={[S.row, { minHeight: 44, opacity: pressed ? 0.65 : 1 }]}>
              <CompanyMark id={id} name={name} shortName={shortName || name} />
              <Text style={[S.text, { color: colors.ink, flex: 1 }]}>{name}</Text>
              <ChevronRight size={18} color={colors.muted} accessible={false} />
            </View>}
          </Pressable>
        </Link>
        <Link push asChild href={{ pathname: "/compare", params: { left: id } }}>
          <Pressable accessibilityRole="link" accessibilityLabel={"对比" + name} onPress={beforeOpen}
            style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
            <Text style={[S.meta, { color: colors.orbit, fontWeight: "600" }]}>对比</Text>
          </Pressable>
        </Link>
      </View>)}
    {emptyFeed && !keyword && <Text style={[S.meta, { paddingVertical: 12 }]}>关注的公司暂无公开讨论。</Text>}
  </View>
}
