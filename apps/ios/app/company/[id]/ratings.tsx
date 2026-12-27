import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { router, useFocusEffect, useLocalSearchParams } from "expo-router"
import { ChevronUp, Star } from "lucide-react-native"
import { themed, useColors } from "../../../components/Appearance"
import { RatingStar } from "../../../components/CompanyMedals"
import { CompanyMark } from "../../../components/CompanyMark"
import { SolidTopbar } from "../../../components/SinanPrimitives"
import { Action, useDirectoryStyles } from "../../../components/DirectoryUI"
import { RatingReceipt, ratingMetrics as metrics } from "../../../components/RatingReceipt"
import {
  ApiError, SessionChangedError, SessionVerificationError, loadRatingForViewer, saveCompanyRating, getCompany, getSession,
  onAccountChange, onExternalSessionChange, type EmployeeRating, type RatingResult,
} from "../../../lib/api"
import { createHistoryReturn } from "../../../lib/historyReturn"

const roles = [["current_employee","在职员工"], ["former_employee","前员工"], ["intern","实习生"]] as const
const empty = { pay_worth: 0, growth: 0, leader: 0, overtime_truth: 0, promise_delivery: 0 }

type Draft = {
  owner?: string
  guest: boolean
  role?: EmployeeRating["role"]
  stars: number
  scores: EmployeeRating["dimensions"]
  expires: number
}

type Choices = Pick<Draft, "role" | "stars" | "scores">
const guestReturn = createHistoryReturn<Choices & { companyId: string }>()

type Form = {
  state: "ready"
  account?: string
  data: RatingResult
  value: Choices
  stage: "edit" | "saved" | "guest" | "recover"
}
type Screen = Form | { state: "loading" | "failed" | "expired" | "changed" | "timeout" | "verify" }
const lifetime = 15 * 60_000

const feeling = ["轻点星星打分", "很不满意", "不满意", "一般", "满意", "非常满意"]
const prompts = {
  pay_worth: "薪酬和付出是否匹配",
  growth: "能否学到东西、获得发展",
  leader: "直属领导是否支持你的工作",
  overtime_truth: "实际工时与入职前的描述是否一致",
  promise_delivery: "入职时的承诺是否兑现",
}

function Stars({ label, value, onChange, disabled, overall }: { overall?: boolean; disabled: boolean; label: string; value: number; onChange: (v: number) => void }) {
  const colors = useColors()
  return <View style={{ flexDirection: "row" }}>
    {[1,2,3,4,5].map(n => <Pressable key={n} accessibilityRole="button" accessibilityLabel={label + " " + n + " 星"}
      disabled={disabled} aria-pressed={value === n} accessibilityState={{ selected: value === n, disabled }} onPress={() => onChange(n)}
      style={({ pressed }) => ({ width: overall ? 50 : 44, height: overall ? 50 : 44, justifyContent: "center", alignItems: "center",
        opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.9 : 1 }] })}>
      {overall ? <RatingStar selected={n <= value} /> :
        <Star accessible={false} size={25} strokeWidth={1.6}
          color={n <= value ? "#DE9717" : colors.mutedLight} fill={n <= value ? "#FFC43E" : "none"} />}
    </Pressable>)}
  </View>
}

export default function RatingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <Editor key={id} id={id} />
}

function Editor({ id }: { id: string }) {
  const S = useDirectoryStyles()
  const colors = useColors()
  const R = useStyles()
  const targets = useRef(new Map<string, View>())
  const [name, setName] = useState("")
  const [view, setView] = useState<Screen>({ state: "loading" })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const scroll = useRef<ScrollView>(null)
  const epoch = useRef(0)
  const draft = useRef<Draft | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // This editor is keyed by company. No account choices go into navigation or storage.
  const forget = useCallback(() => {
    clearTimeout(timer.current)
    draft.current = null
    guestReturn.clear()
  }, [])

  function remember(value: Choices, owner?: string) {
    forget()
    draft.current = { ...value, owner, guest: !owner, expires: Date.now() + lifetime }
    timer.current = setTimeout(() => {
      forget()
      ++epoch.current
      setBusy(false)
      setView({ state: "timeout" })
    }, lifetime)
  }

  const block = useCallback((state: "changed" | "expired" | "timeout" | "verify" | "failed") => {
    ++epoch.current
    if (state === "changed" || state === "timeout") forget()
    setBusy(false)
    setError("")
    setView({ state })
    scroll.current?.scrollTo({ y: 0, animated: false })
  }, [forget])

  const load = useCallback(async () => {
    const current = ++epoch.current
    setView({ state: "loading" })
    setBusy(false)
    setError("")
    try {
      const [company, { user, result }] = await Promise.all([getCompany(id), loadRatingForViewer(id)])
      if (current !== epoch.current) return
      setName(company.shortName || company.name)
      if (!user && result.mine) return block("changed")
      const previous = draft.current
      const returned = guestReturn.read()
      if (returned || user) guestReturn.clear()
      const form: Form = {
        state: "ready", account: user?.id, data: result, stage: "edit",
        value: { role: result.mine?.role, stars: result.mine?.stars ?? 0, scores: result.mine?.dimensions ?? empty },
      }
      if (previous) {
        if (previous.expires <= Date.now()) return block("timeout")
        if (previous.owner && !user) return block("expired")
        if (previous.owner !== user?.id) return block("changed")
        if (user) form.stage = previous.guest ? "guest" : "recover"
        else {
          form.value = { role: previous.role, stars: previous.stars, scores: previous.scores }
          forget()
        }
      } else if (!user && returned?.companyId === id) {
        // Browser Back can remount the guest's original history entry.
        form.value = returned
      }
      setView(form)
    } catch (cause) {
      if (current !== epoch.current) return
      if (cause instanceof SessionChangedError && cause.reason === "changed") block("changed")
      else if (cause instanceof ApiError && cause.status === 401 && draft.current?.owner) block("expired")
      else block("failed")
    }
  }, [id, block, forget])

  useFocusEffect(useCallback(() => {
    void load()
    return () => {
      ++epoch.current
      setView({ state: "loading" })
    }
  }, [load]))

  useEffect(() => {
    const accountChange = onAccountChange(owner => {
      const previous = draft.current
      if (!owner || (previous?.owner && previous.owner !== owner)) {
        block("changed")
      } else if (previous?.guest && !previous.owner) {
        // Only a successful login in this app may claim a guest's choices.
        previous.owner = owner
      }
    })
    const externalChange = onExternalSessionChange(() => {
      // A new credential from another window is not a login handoff.
      block("changed")
    })
    return () => {
      accountChange()
      externalChange()
      clearTimeout(timer.current)
      draft.current = null
    }
  }, [block])

  function login() {
    if (view.state === "ready" && !view.account && (view.value.role || view.value.stars || Object.values(view.value.scores).some(Boolean))) {
      remember(view.value)
      guestReturn.save({ companyId: id, ...view.value })
    }
    router.push({ pathname: "/login", params: { next: `/company/${id}/ratings` } })
  }

  function discard() {
    forget()
    if (view.state === "ready") setView({ ...view, stage: "edit" })
    else void load()
  }

  async function restore() {
    const previous = draft.current
    if (view.state !== "ready" || busy || !previous) return
    const current = ++epoch.current
    setBusy(true)
    try {
      const user = await getSession()
      if (current !== epoch.current) return
      if (!user) return block("expired")
      if (user.id !== previous.owner || user.id !== view.account) return block("changed")
      if (previous.expires <= Date.now()) return block("timeout")
      forget()
      const { role, stars, scores } = previous
      setView({ ...view, stage: "edit", value: { role, stars, scores } })
      setBusy(false)
    } catch (cause) {
      if (current === epoch.current) block(cause instanceof ApiError && cause.status === 401 ? "expired" : "verify")
    }
  }

  async function save() {
    if (view.state !== "ready" || view.stage !== "edit" || !view.account || busy) return
    const { role, stars, scores } = view.value
    if (!role || !stars || metrics.some(([key]) => !scores[key])) return
    const current = ++epoch.current
    setBusy(true)
    setError("")
    try {
      const result = await saveCompanyRating(id, { role, stars, dimensions: scores }, view.account)
      if (current !== epoch.current) return
      forget()
      setView({ ...view, data: result, stage: "saved" })
    } catch (cause) {
      if (current !== epoch.current) return
      if ((cause instanceof SessionChangedError && cause.reason === "changed") || (cause instanceof ApiError && cause.status === 409)) block("changed")
      else if (cause instanceof SessionVerificationError || (cause instanceof ApiError && cause.status === 401)) {
        remember(view.value, view.account)
        block(cause instanceof SessionVerificationError ? "verify" : "expired")
      } else setError(cause instanceof Error ? cause.message : "提交未成功，请再试一次")
    } finally {
      if (current === epoch.current) setBusy(false)
    }
  }

  if (view.state !== "ready") {
    const state = view.state
    const messages = {
      changed: "登录账号已变更，本次内容未提交。",
      expired: "登录已过期，本次内容未提交。",
      timeout: "草稿已过期，请重新打分。",
      verify: "暂时无法核验账号，本次内容未提交。",
      failed: "暂时无法获取评分，请检查网络。",
    }
    return <View style={S.screen}>
      <SolidTopbar title="公司评分" back />
      <ScrollView contentContainerStyle={S.body}>
        {!!name && <Text style={S.title}>{name}</Text>}
        {state === "loading" ? <ActivityIndicator color={colors.muted} accessibilityLabel="正在加载评分" /> : <View style={S.panel}>
          <Text accessibilityRole="alert" style={S.name}>{messages[state]}</Text>
          {state === "expired" || state === "verify" ? <>
            <Text style={S.text}>草稿保留 15 分钟，仅原账号可恢复。</Text>
            <Action label={state === "expired" ? "重新登录" : "重新核验账号"} active onPress={state === "expired" ? login : () => void load()} />
            <Action label="放弃草稿" onPress={discard} />
          </> : <Action label={state === "changed" ? "查看当前账号的打分" : state === "timeout" ? "重新打分" : "重试"}
            active onPress={() => void load()} />}
        </View>}
      </ScrollView>
    </View>
  }

  const { account, data, value, stage } = view
  const { role, stars, scores } = value
  const completed = [!!role, !!stars, ...metrics.map(([key]) => !!scores[key])]
  const missing = metrics.filter(([key]) => !scores[key])
  const pending = [...(!role ? ["身份"] : []), ...(!stars ? ["总体评分"] : []), ...missing.map(([, label]) => label)]
  function anchor(key: string) {
    return (node: View | null) => {
      if (node) targets.current.set(key, node)
      else targets.current.delete(key)
    }
  }

  function revealMissing() {
    const target = targets.current.get(pending[0])
    const parent = scroll.current?.getInnerViewNode()
    if (!target || !parent) return
    target.measureLayout(parent, (_, y) => {
      if (Platform.OS === "web" && target instanceof HTMLElement) {
        target.querySelector<HTMLElement>('[role="button"],button')?.focus({ preventScroll: true })
      }
      scroll.current?.scrollTo({ y: Math.max(0, y - 14), animated: false })
    })
  }

  function change(fields: Partial<Choices>) {
    if (view.state !== "ready" || busy) return
    setError("")
    setView({ ...view, value: { ...value, ...fields } })
  }
  return <View style={S.screen}>
    <SolidTopbar title="公司评分" back />
    {/* Start each result and edit at the top, independent of the previous
        screen's scroll offset or an in-progress drag on the submit button. */}
    <ScrollView key={stage === "saved" ? "receipt" : "form"} ref={scroll} contentContainerStyle={[S.body, { gap: 13 }]}
      onContentSizeChange={() => { if (error) scroll.current?.scrollToEnd({ animated: false }) }}>
        {stage !== "saved" && <View style={R.company}>
          <CompanyMark id={id} name={name} size={40} />
          <View style={R.grow}>
            <Text accessibilityRole="header" style={R.companyName}>{name}</Text>
            <Text style={S.meta}>{data.summary.stars == null ? "暂无评分" :
              `★ ${data.summary.stars.toFixed(1)} / 5  ·  ${data.summary.count} 份评分${process.env.EXPO_PUBLIC_DEMO_RATINGS === "true" ? "（含示例）" : ""}`}</Text>
          </View>
        </View>}
        {stage === "saved" ? <RatingReceipt name={name} data={data}
          community={() => router.push({ pathname: "/community", params: { companyId: id, name } })}
          edit={() => setView({ ...view, stage: "edit" })} /> : stage !== "edit" ? <View style={S.panel}>
          <Text style={S.name}>{stage === "guest" ? "继续登录前的打分？" : "恢复未提交的打分？"}</Text>
          <Text style={S.text}>{data.mine ? `当前账号已有 ${data.mine.stars} 星打分。只有再次提交才会更新。` : "恢复后可以继续编辑，确认提交后才会计入评分。"}</Text>
          <Action label={busy ? "正在核验账号…" : "恢复草稿"} disabled={busy} active onPress={restore} />
          <Action label="放弃草稿" disabled={busy} onPress={discard} />
        </View> : <>
          {!account && <View style={[S.row, R.guest]}>
            <Text style={[S.meta, R.grow]}>先选星级，登录后确认提交。</Text>
            <Action label="登录后打分" active onPress={login} />
          </View>}
          <View style={[S.row, R.progress]}>
            <Text style={S.name}>{data.mine ? "修改我的打分" : "给我的公司打分"}</Text>
            <Text accessibilityLiveRegion="polite" style={R.count}>已选 {7 - pending.length} / 7</Text>
          </View>
          <View style={[S.row, { gap: 4 }]} accessibilityRole="progressbar" accessibilityLabel="打分进度"
            accessibilityValue={{ min: 0, max: 7, now: 7 - pending.length }}>
            {completed.map((chosen, i) => <View key={i} style={[R.progressBar, chosen && R.chosen]} />)}
          </View>
          <View ref={anchor("身份")} collapsable={false} style={[S.row, { flexWrap: "wrap" }]}>
            {roles.map(([key, label]) => <Action key={key} disabled={busy} label={label} wide active={role === key}
              accessibilityState={{ selected: role === key }} onPress={() => change({ role: key })} />)}
          </View>
          <View ref={anchor("总体评分")} collapsable={false} style={R.overall}>
            <Text style={S.name}>{stars ? "总体评分" : "你给公司打几星？"}</Text>
            <Stars disabled={busy} label="总体评分" value={stars} onChange={n => change({ stars: n })} overall />
            <View style={S.row}>
              {stars > 0 && <Text style={R.starValue}>{stars}<Text style={S.meta}> / 5</Text></Text>}
              <Text accessibilityLiveRegion="polite" style={stars ? R.count : S.meta}>{feeling[stars]}</Text>
            </View>
          </View>
          {metrics.map(([key, label]) => <View key={key} ref={anchor(label)} collapsable={false} style={R.dimension}>
            <View style={{ flexGrow: 1, flexBasis: 148, minWidth: 0 }}>
              <Text style={R.label}>{label}</Text>
              <Text style={S.meta}>{prompts[key]}</Text>
            </View>
            <Stars disabled={busy} label={label} value={scores[key]} onChange={n => change({ scores: { ...scores, [key]: n } })} />
          </View>)}
          <Text style={S.meta}>只公开汇总结果，同一账号在同一家公司只计一次。</Text>
          {!!error && <Text accessibilityRole="alert" style={S.error}>{error}</Text>}
          {!!pending.length && <Pressable accessibilityRole="button" accessibilityLabel={"补充" + pending[0]} onPress={revealMissing}
            style={[S.row, R.missing]}>
            <Text style={[R.count, R.grow]}>还需选择{pending.slice(0, 2).join("、")}{pending.length > 2 ? "等 " + pending.length + " 项" : ""}</Text>
            <Text style={R.count}>去补齐</Text>
            <ChevronUp size={16} color={colors.orbit} accessible={false} />
          </Pressable>}
          {account ? <Action active disabled={busy || !!pending.length} label={busy ? "提交中…" : data.mine ? "更新打分" : "提交打分"} onPress={save} />
            : <Action active label="登录并继续" onPress={login} />}
        </>}
    </ScrollView>
  </View>
}

const useStyles = themed(colors => StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  company: { flexDirection: "row", alignItems: "center", gap: 11 },
  companyName: { fontSize: 20, lineHeight: 27, fontWeight: "800", color: colors.ink },
  guest: { backgroundColor: colors.card, borderColor: colors.borderSoft, borderWidth: 1, paddingLeft: 14, padding: 6, borderRadius: 16 },
  progress: { flexWrap: "wrap", rowGap: 2 },
  progressBar: { height: 4, flex: 1, backgroundColor: colors.border, borderRadius: 3 },
  chosen: { backgroundColor: colors.orbit },
  count: { color: colors.orbit, fontWeight: "600", fontSize: 13, lineHeight: 19 },
  starValue: { fontWeight: "800", fontSize: 22, color: colors.ink },
  overall: { alignItems: "center", gap: 5, paddingVertical: 16, backgroundColor: colors.card,
    borderWidth: 1, borderColor: colors.borderSoft, borderRadius: 18 },
  dimension: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap",
    columnGap: 12, rowGap: 2, paddingBottom: 8, borderBottomColor: colors.borderSoft, borderBottomWidth: 1 },
  label: { color: colors.ink, fontSize: 16, lineHeight: 23, fontWeight: "600" },
  missing: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.orbitSoft, borderRadius: 14 },
}))
