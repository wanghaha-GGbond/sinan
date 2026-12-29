import { useEffect, useRef, useState } from "react"
import { router, useIsFocused, useLocalSearchParams } from "expo-router"
import {
  BackHandler, FlatList, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown, ChevronUp, RotateCcw, Share2 } from "lucide-react-native"
import { axes, badgeRows, codes, planets, trait, type Code } from "@sinan/shared/cbti-atlas"
import { measure, questions } from "@sinan/shared/cbti-test"

import { themed, useColors } from "../components/Appearance"
import { PersonaMatch } from "../components/PersonaMatch"
import { PersonaPlanet, FloatingPlanet } from "../components/PersonaPlanet"
import { PersonaShare } from "../components/PersonaShare"
import { onAccountChange, onExternalSessionChange } from "../lib/api"

type Result = ReturnType<typeof measure>
const pageNumber = (index: number) => String(index + 1).padStart(2, "0")

export default function PersonaScreen() {
  const { company: param } = useLocalSearchParams<{ company?: string }>()
  const company = typeof param === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(param) ? param : undefined
  const focused = useIsFocused()
  const [session, reset] = useState(0)

  // Tabs can remain mounted. Keep no answers on tab exit or account changes.
  useEffect(() => {
    const forget = () => reset(n => n + 1)
    const unsubscribe = onAccountChange(forget)
    const external = onExternalSessionChange(forget)
    return () => { unsubscribe(); external() }
  }, [])
  return focused ? <Atlas key={session + ":" + company} company={company} /> : null
}

function Atlas({ company }: { company?: string }) {
  const S = useStyles()
  const colors = useColors()
  const { top, left, right } = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const [current, setCurrent] = useState<Code>("RPGC")
  const [result, setResult] = useState<Result>()
  const [mode, setMode] = useState<"library" | "quiz" | "result">("library")
  const list = useRef<FlatList<Code>>(null)
  const active = mode === "result" ? result : undefined
  const code = active?.code ?? current
  const index = codes.indexOf(code)
  const [name, lines] = planets[code]
  const inset = 18 + Math.max(left, right)
  const pageWidth = Math.min(720, width - 2 * inset)
  const columns = pageWidth >= 620 ? 4 : 2
  const tileSize = Math.min(170, Math.floor(pageWidth / columns) - 16)
  const size = Math.min(pageWidth * 0.85, Math.max(150, height * 0.31), 305)
  function start() {
    setResult(undefined)
    setMode("quiz")
  }
  function select(selected?: Code) {
    if (selected) setCurrent(selected)
    setMode(selected ? "library" : "result")
    list.current?.scrollToOffset({ offset: 0, animated: false })
  }
  function leave() {
    router.navigate(company ? { pathname: "/company/[id]", params: { id: company } } : "/me")
  }
  return <View style={[S.frame, { paddingTop: top, paddingHorizontal: inset }]}>
    <View style={[S.row, S.header]}>
      <Text style={S.brand}>在场　/　CBTI</Text>
      <Pressable accessibilityRole="button" onPress={leave} style={S.minor}>
        <Text style={S.subtle}>{company ? "返回公司" : "返回我的"}</Text>
        <ArrowUpRight size={16} color={colors.muted} accessible={false} />
      </Pressable>
    </View>
    {mode === "quiz"
      ? <Quiz exit={() => setMode("library")} finish={next => { setResult(next); setMode("result") }} />
      : <FlatList key={columns} ref={list} data={codes} numColumns={columns} keyExtractor={c => c}
        style={S.list} contentContainerStyle={S.page} columnWrapperStyle={S.grid}
        initialNumToRender={4} maxToRenderPerBatch={4} windowSize={3}
        keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        ListHeaderComponent={<>
          <View style={S.hero} testID={active ? "cbti-result" : "cbti-home"}>
            <FloatingPlanet code={code} size={size} />
            {!active && <View style={[S.row, S.controls]}>
              <Pressable accessibilityRole="button" accessibilityLabel="上一个人格" style={S.control}
                onPress={() => select(codes[(index + codes.length - 1) % codes.length])}>
                <ArrowLeft size={18} color={colors.ink} />
              </Pressable>
              <Text style={S.meta}>{pageNumber(index)} / {codes.length}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="下一个人格" style={S.control}
                onPress={() => select(codes[(index + 1) % codes.length])}>
                <ArrowRight size={18} color={colors.ink} />
              </Pressable>
            </View>}
            <View accessibilityLiveRegion="polite" style={S.center}>
              <Text style={S.meta}>{active ? "你的工位人设" : "工位人设图鉴"}　/　{code}</Text>
              <Text accessibilityRole="header" style={S.title}>{name}</Text>
              <Text style={S.line}>{lines[0]}{"\n"}<Text style={S.punchline}>{lines[1]}</Text></Text>
            </View>
            <View style={S.traits}>{axes.map(([label], i) =>
              <View key={label} style={S.pill}><Text style={S.trait}>{trait(code, i)}</Text></View>)}</View>
            {active ? <Badge result={active} restart={start} /> : <>
              <Pressable accessibilityRole="button" onPress={result ? () => select() : start}
                style={({ pressed }) => [S.action, pressed && S.pressed]}>
                <Text style={S.actionText}>{result ? "查看我的结果" : "开始测试"}</Text>
                <ArrowRight size={18} color={colors.onPrimary} accessible={false} />
              </Pressable>
              <Text style={S.note}>{result ? "结果仅在本页保留" : "12 道题 · 约 2 分钟 · 答案仅在本页使用"}</Text>
            </>}
          </View>
          {active && <PersonaMatch code={code} company={company} />}
          <View style={[S.row, S.library]} testID="cbti-library">
            <Text accessibilityRole="header" style={S.heading}>{codes.length} 种打工人</Text>
            {result && !active
              ? <Pressable accessibilityRole="button" onPress={() => select()} style={S.minor}>
                <Text style={S.subtle}>回到我的结果</Text><ArrowRight size={16} color={colors.muted} />
              </Pressable>
              : <Text style={S.meta}>01 — {codes.length}</Text>}
          </View>
        </>}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityState={{ selected: code === item }}
          accessibilityLabel={planets[item][0] + " " + item} onPress={() => select(item)}
          style={({ pressed }) => [S.tile, code === item && S.selected, pressed && S.pressed]}>
          <PersonaPlanet code={item} size={tileSize} />
          <Text style={S.tileName}>{planets[item][0]}</Text><Text style={S.meta}>{item}</Text>
        </Pressable>}
        ListFooterComponent={<Text style={S.note}>CBTI 只描述你喜欢怎么工作，不评价能力。</Text>}
      />}
  </View>
}

function Quiz({ exit, finish }: { exit: () => void; finish: (result: Result) => void }) {
  const S = useStyles()
  const colors = useColors()
  const { height, width } = useWindowDimensions()
  const [answers, setAnswers] = useState<number[]>([])
  const [step, setStep] = useState(0)
  const scroll = useRef<ScrollView>(null)
  const [, , title, a, b] = questions[step]
  const size = Math.min(Math.max(height * 0.22, 96), 200, width * 0.6)
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false })
    if (Platform.OS !== "android") return
    const handler = BackHandler.addEventListener("hardwareBackPress", () => {
      if (step) setStep(step - 1)
      else exit()
      return true
    })
    return () => handler.remove()
  }, [step, exit])
  function choose(index: number) {
    const next = [...answers.slice(0, step), index]
    if (next.length === questions.length) finish(measure(next))
    else { setAnswers(next); setStep(step + 1) }
  }
  return <ScrollView ref={scroll} style={S.list} contentContainerStyle={S.quiz}>
    <View style={S.row}>
      <Pressable accessibilityRole="button" style={S.minor} onPress={step ? () => setStep(step - 1) : exit}>
        <ArrowLeft size={17} color={colors.muted} accessible={false} />
        <Text style={S.subtle}>{step ? "上一题" : "返回"}</Text>
      </Pressable>
      <Text style={S.meta}>{pageNumber(step)} / {questions.length}</Text>
    </View>
    <View accessibilityRole="progressbar" accessibilityLabel="答题进度"
      accessibilityValue={{ min: 0, max: questions.length, now: step + 1 }} style={S.track}>
      <View style={[S.fill, { width: `${(step + 1) / questions.length * 100}%` }]} />
    </View>
    <View style={S.center}><PersonaPlanet code={codes[step]} size={size} /></View>
    <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={S.question}>{title}</Text>
    {[a, b].map((option, i) => <Pressable key={i} testID={"cbti-option-" + i} accessibilityRole="button"
      accessibilityState={{ selected: answers[step] === i }} onPress={() => choose(i)}
      style={({ pressed }) => [S.option, answers[step] === i && S.chosen, pressed && S.pressed]}>
      <Text style={S.meta}>{i ? "B" : "A"}</Text><Text style={S.optionText}>{option}</Text>
      <ArrowRight size={16} color={colors.muted} accessible={false} />
    </Pressable>)}
    <Pressable accessibilityRole="button" style={S.minor} onPress={exit}>
      <Text style={S.subtle}>退出测试</Text>
    </Pressable>
  </ScrollView>
}

function Badge({ result, restart }: { result: Result; restart: () => void }) {
  const S = useStyles()
  const colors = useColors()
  const [expanded, setExpanded] = useState(false)
  const [share, setShare] = useState(false)
  const Arrow = expanded ? ChevronUp : ChevronDown
  const { code, votes } = result
  return <View style={S.badge}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} style={[S.row, S.reveal]} onPress={() => setExpanded(!expanded)}>
      <Text style={S.label}>看看我的工牌</Text><Arrow size={18} color={colors.ink} accessible={false} />
    </Pressable>
    {expanded && <View style={S.details}>{badgeRows(code).map(([label, value]) =>
      <View key={label} style={S.row}><Text style={S.subtle}>{label}</Text><Text style={S.value}>{value}</Text></View>)}</View>}
    {axes.map(([label], i) => <View key={label} style={[S.row, S.score]}>
      <Text style={S.subtle}>{label} · {trait(code, i)}</Text>
      <Text style={S.meta}>{Math.max(votes[i], 3 - votes[i])} / 3</Text>
    </View>)}
    <View style={[S.row, S.buttons]}>
      <Pressable accessibilityRole="button" style={({ pressed }) => [S.action, S.grow, pressed && S.pressed]} onPress={() => setShare(true)}>
        <Text style={S.actionText}>分享人设</Text><Share2 size={16} color={colors.onPrimary} accessible={false} />
      </Pressable>
      <Pressable accessibilityRole="button" style={S.minor} onPress={restart}>
        <RotateCcw size={15} color={colors.muted} accessible={false} /><Text style={S.subtle}>重测</Text>
      </Pressable>
    </View>
    {share && <PersonaShare code={code} close={() => setShare(false)} />}
  </View>
}

const useStyles = themed(c => StyleSheet.create({
  frame: { flex: 1, backgroundColor: c.bg },
  list: { flex: 1, alignSelf: "center", width: "100%", maxWidth: 720 },
  page: { paddingBottom: 32 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  header: { width: "100%", maxWidth: 720, alignSelf: "center", minHeight: 50, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  brand: { fontWeight: "600", fontSize: 14, color: c.ink, letterSpacing: 0.8 },
  center: { alignItems: "center" },
  minor: { alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6, minHeight: 44, minWidth: 44 },
  subtle: { color: c.muted, fontSize: 14, lineHeight: 21 },
  hero: { alignItems: "center", alignSelf: "center", width: "100%", maxWidth: 480, paddingTop: 8, paddingBottom: 26 },
  controls: { width: 190, marginTop: -14, marginBottom: 12 },
  control: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
  meta: { color: c.muted, fontSize: 12, lineHeight: 19, letterSpacing: 1, fontVariant: ["tabular-nums"] },
  title: { color: c.ink, fontWeight: "600", fontSize: 31, lineHeight: 42, textAlign: "center", marginVertical: 8 },
  line: { color: c.muted, fontSize: 15, lineHeight: 25, textAlign: "center" },
  punchline: { color: c.ink, fontWeight: "500" },
  traits: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 5, marginTop: 14, marginBottom: 21 },
  pill: { borderRadius: 20, borderWidth: 1, borderColor: c.border, paddingHorizontal: 8, paddingVertical: 5 },
  trait: { color: c.inkSoft, fontSize: 12, lineHeight: 17 },
  action: { flexDirection: "row", alignSelf: "stretch", alignItems: "center", justifyContent: "center", gap: 18, minHeight: 50, borderRadius: 28, backgroundColor: c.primary },
  actionText: { fontSize: 16, fontWeight: "600", color: c.onPrimary },
  note: { textAlign: "center", color: c.muted, fontSize: 12, lineHeight: 18, marginTop: 13 },
  pressed: { opacity: 0.65 },
  library: { paddingVertical: 18, flexWrap: "wrap", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
  heading: { color: c.ink, fontWeight: "600", fontSize: 22 },
  grid: { gap: 6, marginBottom: 6 },
  tile: { flex: 1, alignItems: "center", paddingBottom: 16, borderRadius: 20, borderWidth: 1, borderColor: "transparent" },
  selected: { backgroundColor: c.surfaceMuted, borderColor: c.border },
  tileName: { textAlign: "center", fontSize: 15, fontWeight: "600", lineHeight: 22, marginBottom: 3, color: c.ink },
  quiz: { width: "100%", maxWidth: 560, alignSelf: "center", paddingVertical: 10 },
  track: { height: 3, borderRadius: 2, backgroundColor: c.border, marginVertical: 10 },
  fill: { height: 3, borderRadius: 2, backgroundColor: c.ink },
  question: { color: c.ink, fontWeight: "600", fontSize: 23, lineHeight: 33, marginTop: 12, marginBottom: 22 },
  option: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 68, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: c.border, marginBottom: 12 },
  optionText: { flex: 1, color: c.ink, fontSize: 15, lineHeight: 23 },
  chosen: { borderColor: c.ink, backgroundColor: c.surface },
  badge: { alignSelf: "stretch" },
  reveal: { minHeight: 46 },
  label: { fontSize: 15, fontWeight: "600", color: c.ink },
  details: { backgroundColor: c.surfaceMuted, borderRadius: 16, padding: 14, gap: 10, marginBottom: 10 },
  value: { flex: 1, textAlign: "right", color: c.ink, fontSize: 14, lineHeight: 21 },
  score: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, paddingVertical: 8 },
  buttons: { marginTop: 16, gap: 24, paddingRight: 8 },
  grow: { flex: 1 },
}))
