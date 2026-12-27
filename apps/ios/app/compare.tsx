import { useCallback, useRef, useState } from "react"
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native"
import { Link, router, useFocusEffect, useLocalSearchParams } from "expo-router"
import { ArrowLeftRight, ChevronRight, Plus, RefreshCw } from "lucide-react-native"
import { comparisonScore, hasComparisonScore, isComparisonKey } from "@sinan/shared/company-comparison"
import { ComparisonActions, useComparisonMember } from "../components/ComparisonActions"
import { CompanyComparison } from "../components/CompanyComparison"
import { ComparisonPicker, companyId } from "../components/ComparisonPicker"
import { CompanyGlass } from "../components/CompanyRanking"
import { CompanyMark } from "../components/CompanyMark"
import { CompanyScore } from "../components/CompanyTitle"
import { SolidTopbar } from "../components/SinanPrimitives"
import { themed, useColors } from "../components/Appearance"
import { useDirectoryStyles } from "../components/DirectoryUI"
import { getCompany, type CompanyListItem } from "../lib/api"

type Side = "left" | "right"
type Detail = CompanyListItem | "failed" | "unavailable"
const sides = ["left", "right"] as const
const demo = process.env.EXPO_PUBLIC_DEMO_RATINGS === "true"

// Keep requests keyed by company, not by screen position. Swapping the two
// columns must never fetch again or let a slow response fill the wrong slot.
function useDetails(left: string, right: string) {
  const requests = useRef(new Map<string, symbol>())
  const [data, setData] = useState(new Map<string, Detail>())
  const load = useCallback((id: string) => {
    const token = Symbol()
    requests.current.set(id, token)
    function finish(result: Detail) {
      if (requests.current.get(id) === token) setData(prev => new Map(prev).set(id, result))
    }
    getCompany(id, "compare").then(company => {
      finish(company.id === id && company.reviewStatus === "reviewable" ? company : "unavailable")
    }).catch(() => finish("failed"))
  }, [])

  useFocusEffect(useCallback(() => () => {
    requests.current.clear()
    setData(new Map())
  }, []))
  useFocusEffect(useCallback(() => {
    const ids = new Set([left, right].filter(Boolean))
    for (const id of requests.current.keys()) {
      if (!ids.has(id)) requests.current.delete(id)
    }
    setData(prev => new Map([...prev].filter(([id]) => ids.has(id))))
    for (const id of ids) {
      if (!requests.current.has(id)) load(id)
    }
  }, [left, right, load]))

  function retry(id: string) {
    setData(prev => { const next = new Map(prev); next.delete(id); return next })
    load(id)
  }
  return { data, retry }
}

function Slot({ side, id, detail, name, edit, retry, active }: {
  side: Side; id: string; detail?: Detail; name: string; edit: () => void; retry: () => void; active: boolean
}) {
  const S = useStyles()
  const colors = useColors()
  const position = side === "left" ? "左侧" : "右侧"
  const company = typeof detail === "object" ? detail : undefined
  const { score, count } = comparisonScore(company)
  const label = score === null ? "暂无评分" : count + " 份评分"
  return <View testID={"compare-" + side} style={[S.slot, active && S.active]}>
    <CompanyGlass subtle />
    {!id ? <Pressable accessibilityRole="button" accessibilityLabel={position + "添加公司"} onPress={edit}
      style={({ pressed }) => [S.empty, pressed && S.pressed]}>
      <View style={S.plus}><Plus color={colors.orbit} size={22} accessible={false} /></View>
      <Text style={S.link}>添加公司</Text>
    </Pressable> : <>
      {company ? <Link push asChild href={{ pathname: "/company/[id]", params: { id } }}>
        <Pressable accessibilityRole="link" style={S.cardLink}
          accessibilityLabel={`查看${name}详情，${score === null ? label : score.toFixed(1) + " 分，" + label + (demo ? "，含示例评分" : "")}`}>
          <CompanyMark id={id} name={company.shortName || company.name} size={28} />
          <View style={S.nameRow}>
            <Text style={S.name} numberOfLines={2}>{name}</Text>
            <ChevronRight color={colors.muted} size={13} accessible={false} />
          </View>
          <View style={S.summary}>
            <CompanyScore score={score} />
            <Text style={S.note}>{label}</Text>
          </View>
        </Pressable>
      </Link> : <View style={S.empty}>
        {!detail ? <ActivityIndicator color={colors.muted} accessibilityLabel={"正在加载" + position + "公司"} /> : <>
          <Text accessibilityRole="alert" style={S.note}>{detail === "failed" ? "公司加载失败" : "公司暂不可用"}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={"重试加载" + position + "公司"} onPress={retry} style={S.action}>
            <Text style={S.link}>重试</Text>
          </Pressable>
        </>}
      </View>}
      <View style={S.replace}>
        {company && score === null && <Link push asChild href={{ pathname: "/company/[id]/ratings", params: { id } }}>
          <Pressable accessibilityRole="link" accessibilityLabel={`给${name}打分`} style={S.action}>
            <Text style={S.link}>给公司打分</Text>
          </Pressable>
        </Link>}
        <Pressable accessibilityRole="button" accessibilityLabel={"更换" + position + "公司"}
          style={({ pressed }) => [S.action, pressed && S.pressed]} onPress={edit}>
          {(!company || score !== null) && <RefreshCw size={13} color={colors.orbit} accessible={false} />}
          <Text style={S.link}>更换</Text>
        </Pressable>
      </View>
    </>}
  </View>
}

export default function CompareScreen() {
  const params = useLocalSearchParams<{ left?: string; right?: string; focus?: string }>()
  const left = companyId(params.left)
  const right = params.right === left ? "" : companyId(params.right)
  const ids = { left, right }
  const { data, retry } = useDetails(left, right)
  const member = useComparisonMember()
  const choice = isComparisonKey(params.focus) ? params.focus : undefined
  const [editing, setEditing] = useState<Side>()
  const scroll = useRef<ScrollView>(null)
  const pickerY = useRef(0)
  const input = useRef<TextInput>(null)
  const S = useStyles()
  const D = useDirectoryStyles()
  const colors = useColors()
  const target = editing ?? (!left ? "left" : !right ? "right" : undefined)
  const first = data.get(left)
  const second = data.get(right)
  const a = typeof first === "object" ? first : undefined
  const b = typeof second === "object" ? second : undefined
  const sameName = a && b && (a.shortName || a.name) === (b.shortName || b.name)
  const display = (company?: CompanyListItem) => company
    ? (sameName ? company.registeredName : company.shortName) || company.name : ""
  const names = { left: display(a), right: display(b) }
  const scored = hasComparisonScore(a) || hasComparisonScore(b)
  const top = () => scroll.current?.scrollTo({ y: 0, animated: false })
  function cancel() {
    input.current?.blur()
    setEditing(undefined)
    top()
  }
  function select(id: string) {
    if (!target || id === left || id === right || !companyId(id)) return
    router.setParams({ ...ids, [target]: id })
    cancel()
  }

  return <View style={D.screen}>
    <SolidTopbar title="公司对比" subtitle={scored ? "满分 5 分" + (demo ? " · 含示例评分" : "") : undefined} back onBack={() => {
      if (editing && ids[editing]) cancel()
      else if (router.canGoBack()) router.back()
      else router.replace("/search")
    }} right={left && right && !editing ? <Pressable accessibilityRole="button" accessibilityLabel="交换两家公司"
      style={({ pressed }) => [S.action, pressed && S.pressed]} onPress={() => router.setParams({ left: right, right: left })}>
      <ArrowLeftRight size={16} color={colors.orbit} accessible={false} />
      <Text style={S.link}>交换</Text>
    </Pressable> : undefined} />
    <ScrollView ref={scroll} contentContainerStyle={[D.body, S.body]} automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
      <View style={S.pair}>
        {sides.map(side => <Slot key={side} side={side} id={ids[side]} detail={data.get(ids[side])}
          name={names[side]} active={side === target} retry={() => retry(ids[side])}
          edit={() => {
            setEditing(side)
            requestAnimationFrame(() => input.current?.focus())
          }} />)}
      </View>
      <ComparisonActions member={member} left={a} right={b} focus={choice} onOpen={selection => {
        router.setParams({ ...selection })
        cancel()
      }} />
      {!!((params.left && !left) || (params.right && !right)) && <Text accessibilityRole="alert" style={D.meta}>
        {left && params.right === left ? "请选两家不同的公司。" : "公司链接无效，请重新选择。"}
      </Text>}
      {target ? <View onLayout={event => { pickerY.current = event.nativeEvent.layout.y }}>
        <ComparisonPicker owner={member.owner} recheck={member.retry} side={target} input={input} left={left} right={right} select={select}
          cancel={ids[target] ? cancel : undefined}
          reveal={() => scroll.current?.scrollTo({ y: pickerY.current - 8, animated: false })} />
      </View> : a && b && <CompanyComparison left={a} right={b} names={names} choice={choice} setChoice={focus => router.setParams({ focus })} />}
    </ScrollView>
  </View>
}

const useStyles = themed(colors => StyleSheet.create({
  body: { paddingTop: 12, gap: 14 },
  pair: { flexDirection: "row", gap: 10 },
  slot: { flex: 1, minWidth: 0, minHeight: 112, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderSoft, borderRadius: 18 },
  active: { borderColor: colors.orbit },
  cardLink: { flexGrow: 1, alignItems: "center", gap: 4, paddingTop: 12, paddingHorizontal: 6, paddingBottom: 6 },
  empty: { flex: 1, padding: 8, justifyContent: "center", alignItems: "center", gap: 8 },
  plus: { backgroundColor: colors.orbitSoft, borderRadius: 18, height: 36, width: 36, alignItems: "center", justifyContent: "center" },
  link: { fontSize: 13, lineHeight: 19, fontWeight: "600", color: colors.orbit },
  nameRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", flexGrow: 1, gap: 2 },
  name: { flexShrink: 1, textAlign: "center", fontSize: 15, fontWeight: "700", lineHeight: 21, color: colors.ink },
  summary: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", columnGap: 6 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: "center" },
  action: { minHeight: 44, minWidth: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  replace: { flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap", columnGap: 6,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSoft, marginHorizontal: 10 },
  pressed: { opacity: 0.6 },
}))
