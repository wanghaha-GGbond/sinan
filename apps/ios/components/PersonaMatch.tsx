import { useCallback, useState } from "react"
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native"
import { router, useFocusEffect } from "expo-router"
import { ChevronRight, Search } from "lucide-react-native"
import { isCBTIProgress, workStyleQuestions } from "@sinan/shared"
import { axes, planets, trait, type Code } from "@sinan/shared/cbti-atlas"
import { comparableCompanyCode, compareTypes } from "@sinan/shared/cbti-test"
import { getCompany, searchCompanies, type CompanyListItem } from "../lib/api"
import { themed, useColors } from "./Appearance"
import { CompanyMark } from "./CompanyMark"
import { Action, useDirectoryStyles } from "./DirectoryUI"

type Choice = Pick<CompanyListItem, "id" | "name" | "shortName" | "city">
type Result =
  | { state: "loading" | "error" }
  | { state: "choices"; items: Choice[] }
  | { state: "company"; item: CompanyListItem }

const validId = (id: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(id)
const displayName = (item: Choice) => item.shortName?.trim() || item.name.trim()

export function PersonaMatch({ code, company }: { code: Code; company?: string }) {
  const id = company && validId(company) ? company : ""
  return <MatchPicker key={id} code={code} initialId={id} />
}

function MatchPicker({ code, initialId }: { code: Code; initialId: string }) {
  const S = useDirectoryStyles()
  const M = useStyles()
  const colors = useColors()
  const [id, setId] = useState(initialId)
  const [query, setQuery] = useState("")
  const [attempt, setAttempt] = useState(0)
  const [limit, setLimit] = useState(4)
  const [result, setResult] = useState<Result>({ state: "loading" })

  // Only public company lookups leave this screen. Recheck the selected company
  // after visiting its rating form and ignore responses from earlier searches.
  useFocusEffect(useCallback(() => {
    let active = true
    setResult({ state: "loading" })
    const timer = setTimeout(async () => {
      try {
        if (id) {
          const item = await getCompany(id)
          if (item.id !== id || item.reviewStatus !== "reviewable" || !displayName(item)) throw Error("company")
          if (active) setResult({ state: "company", item })
        } else {
          const items = await searchCompanies(query.trim())
          if (!active) return
          const choices = new Map<string, Choice>()
          for (const item of items) {
            if (item.reviewStatus === "reviewable" && validId(item.id) && displayName(item)) choices.set(item.id, item)
          }
          setResult({ state: "choices", items: Array.from(choices.values()) })
        }
      } catch {
        if (active) setResult({ state: "error" })
      }
    }, id ? 0 : 280)
    return () => { active = false; clearTimeout(timer) }
  }, [id, query, attempt]))

  return <View style={M.section}>
    <View style={S.row}>
      <Text accessibilityRole="header" style={M.heading}>公司匹配</Text>
      {!!id && <Pressable accessibilityRole="button" onPress={() => setId("")}
        style={({ pressed }) => [M.change, pressed && M.pressed]}>
        <Search size={16} color={colors.orbit} accessible={false} />
        <Text style={M.link}>换家公司</Text>
      </Pressable>}
    </View>
    {!id && <TextInput accessibilityLabel="搜索公司或品牌" placeholder="搜索公司或品牌"
      placeholderTextColor={colors.muted} style={S.input} value={query} returnKeyType="search"
      autoCorrect={false} autoCapitalize="none" maxLength={80} clearButtonMode="while-editing"
      onChangeText={text => { setQuery(text); setLimit(4) }} />}
    {result.state === "loading" && <Text role="status" style={S.meta}>{id ? "正在读取公司画像…" : "正在查找公司…"}</Text>}
    {result.state === "error" && <View style={M.stack}>
      <Text role="alert" style={S.error}>{id ? "暂时无法读取公司画像。" : "暂时无法搜索公司。"}</Text>
      <Action label="重试" onPress={() => setAttempt(n => n + 1)} />
    </View>}
    {result.state === "choices" && !id && <View>
      {!result.items.length && <Text role="status" style={S.text}>没找到这家公司，试试品牌名或简称。</Text>}
      {result.items.slice(0, limit).map(item => {
        const name = displayName(item)
        const detail = [item.city, item.name !== name ? item.name : ""].filter(Boolean).join(" · ")
        return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={[name, detail].filter(Boolean).join("，")}
          onPress={() => { Keyboard.dismiss(); setId(item.id) }}
          style={({ pressed }) => [M.choice, pressed && M.pressed]}>
          <CompanyMark id={item.id} name={item.name} shortName={name} size={30} />
          <View style={M.grow}>
            <Text style={M.name}>{name}</Text>
            {!!detail && <Text style={S.meta}>{detail}</Text>}
          </View>
          <ChevronRight size={16} color={colors.muted} accessible={false} />
        </Pressable>
      })}
      {result.items.length > limit && <Action label="更多公司" onPress={() => setLimit(n => n + 8)} />}
    </View>}
    {result.state === "company" && result.item.id === id && <MatchResult code={code} item={result.item} />}
  </View>
}

function MatchResult({ code, item }: { code: Code; item: CompanyListItem }) {
  const S = useDirectoryStyles()
  const M = useStyles()
  const name = displayName(item)
  const progress = isCBTIProgress(item.cbtiProgress) ? item.cbtiProgress : undefined
  const ready = workStyleQuestions.filter(({ key }) => progress?.ready[key]).length
  const other = comparableCompanyCode(item.cbti, progress)
  const match = other && compareTypes(code, other)
  const unavailable = progress?.tied ? "意见相持" : ready === axes.length ? "暂无可比画像" : "样本征集中"

  return <View style={M.stack}>
    <View style={S.row} accessibilityLiveRegion="polite">
      <CompanyMark id={item.id} name={item.name} shortName={name} size={32} />
      <Text accessibilityRole="header" style={[S.name, M.grow]}>{name}</Text>
      <Text style={M.link}>{match ? `${match.count} / 4 项一致` : unavailable}</Text>
    </View>
    {match && other ? <>
      {process.env.EXPO_PUBLIC_DEMO_RATINGS === "true" && <Text style={S.meta}>公司工作方式含示例数据</Text>}
      <Text style={S.text}>{planets[other][2]}</Text>
      <View role="table" accessibilityLabel="四项工作方式对比" style={M.table}>
        <View role="row" style={M.head}>
          <Text role="columnheader" style={[S.meta, M.axis]}>维度</Text>
          <Text role="columnheader" style={[S.meta, M.column]}>我 · {code}</Text>
          <Text role="columnheader" style={[S.meta, M.column]}>公司 · {other}</Text>
        </View>
        {axes.map(([key], i) => {
          const mine = trait(code, i), theirs = trait(other, i)
          const same = match.same[i]
          return <View key={key} role="row" style={M.row} accessible={Platform.OS !== "web"}
            accessibilityLabel={Platform.OS === "web" ? undefined : `${key}，我${mine}，公司${theirs}，${same ? "一致" : "不同"}`}>
            <Text role="rowheader" style={[S.meta, M.axis]}>{key}</Text>
            <Text role="cell" style={[M.cell, M.column]}>{mine}</Text>
            <Text role="cell" accessibilityLabel={theirs + (same ? "，一致" : "，不同")}
              style={[M.cell, M.column, same && M.link]}>{theirs} {same ? "✓" : "≠"}</Text>
          </View>
        })}
      </View>
      <View style={M.prompt}>
        <Text style={M.link}>面试时可以问</Text>
        <Text style={S.text}>{match.ask[0] ?? "上次大家一起做的那件事，是怎么分工的？"}</Text>
      </View>
      <Text style={S.meta}>同一家公司的不同团队，做事方式也可能不同。</Text>
    </> : <Text style={S.text}>
      {progress?.tied ? "有些维度的两种选择票数相同，暂时无法比较。"
        : ready === axes.length ? "四项样本已达标，等待公开的工作方式画像。"
        : progress ? `每项至少需要 ${progress.minimum} 人回答，目前有 ${ready} 项达标。`
        : "这家公司的工作方式还在征集中，暂时无法比较。"}
    </Text>}
    <View style={M.actions}>
      <Action label="给公司打分" wide active={!match}
        onPress={() => router.push({ pathname: "/company/[id]/ratings", params: { id: item.id, section: "culture" } })} />
      <Action label="去公司社区" wide active={!!match}
        onPress={() => router.push({ pathname: "/company/[id]/community", params: { id: item.id, name } })} />
    </View>
  </View>
}

const line = { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 8 } as const
const useStyles = themed(colors => StyleSheet.create({
  section: { gap: 10, minWidth: 0 },
  stack: { gap: 12 },
  heading: { color: colors.ink, fontSize: 20, lineHeight: 28, fontWeight: "700", flexShrink: 1 },
  change: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
  link: { color: colors.orbit, fontSize: 14, lineHeight: 20, fontWeight: "600" },
  choice: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9,
    borderBottomColor: colors.borderSoft, borderBottomWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.6 },
  grow: { flex: 1, minWidth: 0 },
  name: { color: colors.ink, fontSize: 15, lineHeight: 22, fontWeight: "600" },
  table: { borderRadius: 14, borderWidth: 1, borderColor: colors.borderSoft, overflow: "hidden" },
  head: { ...line, backgroundColor: colors.surfaceMuted },
  row: { ...line, borderTopColor: colors.borderSoft, borderTopWidth: 1 },
  axis: { width: 42 },
  column: { flex: 1, minWidth: 0, textAlign: "center" },
  cell: { color: colors.ink, fontSize: 14, lineHeight: 20, fontWeight: "500" },
  prompt: { borderLeftColor: colors.orbit, borderLeftWidth: 2, paddingLeft: 12, gap: 3 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
}))
