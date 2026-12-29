import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { router, useFocusEffect, useLocalSearchParams } from "expo-router"
import { ChevronUp, ShieldCheck, Star } from "lucide-react-native"
import { isWorkStyle, workStyleQuestions, type WorkStyle } from "@sinan/shared"
import { Glass } from "../../../components/Glass"
import { CompanySections } from "../../../components/CompanySections"
import { WorkStyleStep } from "../../../components/WorkStyleStep"
import { authReturnParams } from "../../../lib/navigation"
import { themed, useColors } from "../../../components/Appearance"
import { CompanyTitle } from "../../../components/CompanyTitle"
import { CompanyMark } from "../../../components/CompanyMark"
import { SolidTopbar } from "../../../components/SinanPrimitives"
import { Action, useDirectoryStyles } from "../../../components/DirectoryUI"
import { RatingReceipt, ratingMetrics as metrics } from "../../../components/RatingReceipt"
import {
  ApiError, SessionChangedError, SessionVerificationError, loadRatingForViewer, saveCompanyRating, getCompany, getSession,
  onAccountChange, onExternalSessionChange, type EmployeeRating, type RatingResult,
} from "../../../lib/api"
import { createHistoryReturn } from "../../../lib/historyReturn"
import { feedback, pressStyle } from "../../../lib/haptics"

const roles = [["current_employee","在职员工"], ["former_employee","前员工"], ["intern","实习生"]] as const
const empty = { pay_worth: 0, growth: 0, leader: 0, overtime_truth: 0, promise_delivery: 0 }

type Draft = {
  owner?: string
  guest: boolean
  loginHandoff: boolean
  role?: EmployeeRating["role"]
  stars: number
  scores: EmployeeRating["dimensions"]
  workStyle?: Partial<WorkStyle> | null
  skipped?: boolean
  expires: number
}

type Choices = Pick<Draft, "role" | "stars" | "scores" | "workStyle" | "skipped">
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

const feeling = ["点亮星星，分享整体感受", "很不满意", "不太满意", "一般", "满意", "非常满意"]
const prompts = {
  pay_worth: "想想最近一次发薪，你的努力得到了相应回报吗？",
  growth: "和刚入职时相比，你能独立解决更多问题了吗？",
  leader: "上次工作遇到困难，直属领导给了你多少支持？",
  overtime_truth: "实际的下班时间，和入职前沟通的一致吗？",
  promise_delivery: "面试时谈好的岗位、待遇和机会，后来兑现了吗？",
}

function Stars({ label, value, onChange, disabled, overall }: { overall?: boolean; disabled: boolean; label: string; value: number; onChange: (v: number) => void }) {
  const colors = useColors()
  return <View style={{ flexDirection: "row", maxWidth: "100%" }}>
    {[1,2,3,4,5].map(n => <Pressable key={n} accessibilityRole="button" accessibilityLabel={label + " " + n + " 星"}
      disabled={disabled} aria-pressed={value === n} accessibilityState={{ selected: value === n, disabled }} onPress={() => {
        if (disabled || value === n) return
        onChange(n)
        feedback("selection")
      }}
      style={({ pressed }) => [{ width: overall ? 48 : 44, flexShrink: 1, height: 44, justifyContent: "center", alignItems: "center" },
        pressStyle(pressed, disabled, 0.93)]}>
      <Star accessible={false} size={overall ? 28 : 21} strokeWidth={1.6}
        color={n <= value ? colors.gold : colors.muted} fill={n <= value ? colors.gold : "none"} />
    </Pressable>)}
  </View>
}

export default function RatingScreen() {
  const { id, from, role, section } = useLocalSearchParams<{ id: string; from?: string; role?: string; section?: string }>()
  const workplace = from === "workplace"
  const initialRole = workplace && (role === "current_employee" || role === "former_employee") ? role : undefined
  return <Editor key={id} id={id} workplace={workplace} initialRole={initialRole} culture={section === "culture"} />
}

function Editor({ id, workplace, initialRole, culture }: {
  id: string; workplace: boolean; initialRole?: EmployeeRating["role"]; culture: boolean
}) {
  const S = useDirectoryStyles()
  const colors = useColors()
  const R = useStyles()
  const targets = useRef(new Map<string, View>())
  const jumpToCulture = useRef(culture)
  const workplaceAction = workplace ? <Action label="返回同事圈"
    onPress={() => router.navigate({ pathname: "/company/[id]/colleagues", params: { id } })} /> : undefined
  const [{ fullName, name, companyMeta }, setCompany] = useState({ fullName: "", name: "", companyMeta: "" })
  const edited = useRef(false)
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

  function remember(value: Choices, owner?: string, loginHandoff = false) {
    forget()
    draft.current = { ...value, owner, guest: !owner, loginHandoff, expires: Date.now() + lifetime }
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
      setCompany({
        fullName: company.name,
        name: company.shortName || company.name,
        companyMeta: [company.city, company.industry].filter(Boolean).join(" · "),
      })
      edited.current = false
      if (!user && result.mine) return block("changed")
      const previous = draft.current
      const returned = guestReturn.read()
      if (returned || user) guestReturn.clear()
      const form: Form = {
        state: "ready", account: user?.id, data: result, stage: "edit",
        value: { role: initialRole ?? result.mine?.role, stars: result.mine?.stars ?? 0, scores: result.mine?.dimensions ?? empty,
          workStyle: result.mine?.workStyle ?? undefined },
      }
      if (previous) {
        if (previous.expires <= Date.now()) return block("timeout")
        if (previous.owner && !user) return block("expired")
        if (previous.owner !== user?.id) return block("changed")
        if (user) form.stage = previous.guest ? "guest" : "recover"
        else {
          const { role, stars, scores, workStyle, skipped } = previous
          form.value = { role, stars, scores, workStyle, skipped }
          edited.current = true
          forget()
        }
      } else if (!user && returned?.companyId === id) {
        // Browser Back can remount the guest's original history entry.
        form.value = returned
        edited.current = true
      }
      setView(form)
    } catch (cause) {
      if (current !== epoch.current) return
      if (cause instanceof SessionChangedError && cause.reason === "changed") block("changed")
      else if (cause instanceof ApiError && cause.status === 401 && draft.current?.owner) block("expired")
      else block("failed")
    }
  }, [id, initialRole, block, forget])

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
        // Only a deliberate login from the rating form can claim a guest
        // draft. Signing in from another company section must not claim it.
        if (!previous.loginHandoff) return block("changed")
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

  function leaveSection() {
    if (!edited.current || view.state !== "ready" || view.stage !== "edit" || busy) return
    remember(view.value, view.account)
    if (!view.account) guestReturn.save({ companyId: id, ...view.value })
  }

  function login() {
    if (view.state === "ready" && !view.account && (view.value.role || view.value.stars || view.value.workStyle || view.value.skipped || Object.values(view.value.scores).some(Boolean))) {
      remember(view.value, undefined, true)
      guestReturn.save({ companyId: id, ...view.value })
    }
    const params = workplace ? "?from=workplace" + (initialRole ? "&role=" + initialRole : "") : culture ? "?section=culture" : ""
    router.push({ pathname: "/login", params: authReturnParams(`/company/${encodeURIComponent(id)}/ratings${params}`) })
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
      const { role, stars, scores, workStyle, skipped } = previous
      edited.current = true
      setView({ ...view, stage: "edit", value: { role, stars, scores, workStyle, skipped } })
      setBusy(false)
    } catch (cause) {
      if (current === epoch.current) block(cause instanceof ApiError && cause.status === 401 ? "expired" : "verify")
    }
  }

  async function save() {
    if (view.state !== "ready" || view.stage !== "edit" || !view.account || busy) return
    const { role, stars, scores, workStyle } = view.value
    if (!role || !stars || metrics.some(([key]) => !scores[key]) || (workStyle != null && !isWorkStyle(workStyle))) return
    const current = ++epoch.current
    setBusy(true)
    setError("")
    try {
      const result = await saveCompanyRating(id, { role, stars, dimensions: scores, workStyle }, view.account)
      if (current !== epoch.current) return
      forget()
      edited.current = false
      setView({ ...view, data: result, stage: "saved", value: { role, stars, scores, workStyle: result.mine?.workStyle ?? undefined } })
      feedback("success")
    } catch (cause) {
      if (current !== epoch.current) return
      feedback(cause instanceof ApiError && cause.status < 500 ? "warning" : "error")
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
      <SolidTopbar title="公司评分" back right={workplaceAction} />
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
  const { role, stars, scores, workStyle } = value
  const partial = !!workStyle && !isWorkStyle(workStyle)
  const completed = [!!stars, ...metrics.map(([key]) => !!scores[key]), ...workStyleQuestions.map(q => !!workStyle?.[q.key])]
  const missing = metrics.filter(([key]) => !scores[key])
  const pending = [...(!role ? ["身份"] : []), ...(!stars ? ["总体评分"] : []), ...missing.map(([, label]) => label)]
  function anchor(key: string) {
    return (node: View | null) => {
      if (node) targets.current.set(key, node)
      else targets.current.delete(key)
    }
  }

  function reveal(key: string) {
    const target = targets.current.get(key)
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
    edited.current = true
    setView({ ...view, value: { ...value, ...fields } })
  }
  const loginAction = !account && stage === "edit" ? (
    <Pressable accessibilityRole="button" onPress={login} style={({ pressed }) => [R.login, pressed && { opacity: 0.6 }]}>
      <Text style={R.count}>登录后打分</Text>
    </Pressable>
  ) : undefined
  return <View style={S.screen}>
    <SolidTopbar title="公司评分" back right={workplaceAction ?? loginAction} />
    {/* Start each result and edit at the top, independent of the previous
        screen's scroll offset or an in-progress drag on the submit button. */}
    <ScrollView key={stage === "saved" ? "receipt" : "form"} ref={scroll}
      contentContainerStyle={[S.body, { gap: 0, paddingTop: stage === "saved" ? 16 : 12 }]}
      onContentSizeChange={() => {
        if (error) scroll.current?.scrollToEnd({ animated: false })
        else if (stage === "edit" && jumpToCulture.current && targets.current.has("工作风格")) {
          jumpToCulture.current = false
          reveal("工作风格")
        }
      }}>
        {stage !== "saved" && <View style={R.company}>
          <CompanyMark id={id} name={fullName} shortName={name} size={36} />
          <View style={R.grow}>
            <CompanyTitle name={name} score={data.summary.stars} heading />
            <Text style={R.metadata} numberOfLines={1}>
              {companyMeta || "公司评分"} · {data.summary.stars == null ? "暂无评分" : data.summary.count + " 份评分"}
              {process.env.EXPO_PUBLIC_DEMO_RATINGS === "true" && data.summary.stars != null && "（含示例）"}
            </Text>
          </View>
        </View>}
        {stage === "edit" && <CompanySections id={id} name={name} active="评分" disabled={busy}
          beforeLeave={leaveSection} ratings={() => scroll.current?.scrollTo({ y: 0, animated: true })} />}
        {stage === "saved" ? <RatingReceipt name={name} data={data}
          community={() => router.push({ pathname: "/community", params: { companyId: id, name } })}
          edit={() => setView({ ...view, stage: "edit" })} /> : stage !== "edit" ? <View style={S.panel}>
          <Text style={S.name}>{stage === "guest" ? "继续登录前的打分？" : "恢复未提交的打分？"}</Text>
          <Text style={S.text}>{data.mine ? `当前账号已有 ${data.mine.stars} 星打分。只有再次提交才会更新。` : "恢复后可以继续编辑，确认提交后才会计入评分。"}</Text>
          <Action label={busy ? "正在核验账号…" : "恢复草稿"} disabled={busy} active onPress={restore} />
          <Action label="放弃草稿" disabled={busy} onPress={discard} />
        </View> : <View style={R.editor}>
          <Glass kind="card" radius={14} />
          <View style={[S.row, R.progress]}>
            <Text style={R.title}>{data.mine ? "修改我的打分" : "给我的公司打分"}</Text>
            <Text accessibilityLiveRegion="polite" style={R.count}>已答 {completed.filter(Boolean).length} / 10</Text>
          </View>
          <View style={[S.row, { gap: 4 }]} accessibilityRole="progressbar" accessibilityLabel="打分进度"
            accessibilityValue={{ min: 0, max: 10, now: completed.filter(Boolean).length }}>
            {completed.map((chosen, i) => <View key={i} style={[R.progressBar, i === 6 && { marginLeft: 4 }, chosen && R.chosen]} />)}
          </View>
          <View style={R.instructions}>
            <Text style={S.meta}>6 项星评 · 4 道工作风格选答</Text>
            <View style={R.privacy}>
              <ShieldCheck size={16} color={colors.muted} accessible={false} />
              <Text style={[S.meta, R.grow]}>仅公开汇总结果，账号和任职身份保密。</Text>
            </View>
            {workplace && <Text style={R.count}>打分与任职认证分开处理，不影响审核结果。</Text>}
          </View>
          <View ref={anchor("身份")} collapsable={false} style={R.roles}>
            {roles.map(([key, label]) => <Pressable key={key} accessibilityRole="button" disabled={busy}
              aria-pressed={role === key} accessibilityState={{ selected: role === key, disabled: busy }}
              onPress={() => {
                if (role === key || busy) return
                change({ role: key })
                feedback("selection")
              }}
              style={({ pressed }) => [R.role, role === key && R.selected, pressStyle(pressed, busy)]}>
              <Text style={[R.roleText, role === key && R.selectedText]}>{label}</Text>
            </Pressable>)}
          </View>
          <View ref={anchor("总体评分")} collapsable={false} style={R.overall}>
            <Text style={R.label}><Text style={R.index}>01  </Text>总体评分</Text>
            <Stars disabled={busy} label="总体评分" value={stars} onChange={n => change({ stars: n })} overall />
            <Text accessibilityLiveRegion="polite" style={stars ? R.value : S.meta}>
              {stars > 0 ? stars + " 星 · " : ""}{feeling[stars]}
            </Text>
          </View>
          {metrics.map(([key, label], index) => <View key={key} ref={anchor(label)} collapsable={false} style={R.dimension}>
            <View style={{ flexGrow: 1, flexBasis: 282, minWidth: 0, gap: 5 }}>
              <Text style={R.label}><Text style={R.index}>0{index + 2}  </Text>{label}</Text>
              <Text style={R.prompt}>{prompts[key]}</Text>
            </View>
            <View style={[S.row, { flexGrow: 1, flexWrap: "wrap" }]}>
              <Stars disabled={busy} label={label} value={scores[key]} onChange={n => change({ scores: { ...scores, [key]: n } })} />
              {!!scores[key] && <Text accessibilityLiveRegion="polite" style={R.value}>{scores[key]} 星</Text>}
            </View>
          </View>)}
          <Text accessibilityLiveRegion="polite" style={R.count}>必填身份与星评 · 已选 {7 - pending.length} / 7</Text>
          <View ref={anchor("工作风格")} collapsable={false}>
            <WorkStyleStep disabled={busy} value={workStyle} existing={data.mine?.workStyle} skipped={value.skipped}
              onChange={(next, skipped = false) => change({ workStyle: next, skipped })} />
          </View>
          {partial && <Text style={R.count}>请答完四道工作风格题，或整组跳过。</Text>}
          <Text style={S.meta}>只公开汇总结果。同一账号给同一家公司打分只计一次。</Text>
          {!!error && <Text accessibilityRole="alert" style={S.error}>{error}</Text>}
          {!!pending.length && <Pressable accessibilityRole="button" accessibilityLabel={"补充" + pending[0]} onPress={() => reveal(pending[0])}
            style={[S.row, R.missing]}>
            <Text style={[R.count, R.grow]}>还需选择{pending.slice(0, 2).join("、")}{pending.length > 2 ? "等 " + pending.length + " 项" : ""}</Text>
            <Text style={R.count}>去补齐</Text>
            <ChevronUp size={16} color={colors.orbit} accessible={false} />
          </Pressable>}
          {account ? <Action active disabled={busy || !!pending.length || partial} label={busy ? "提交中…" : data.mine ? "更新打分" : "提交打分"} onPress={save} />
            : <Action active label="登录并继续" onPress={login} />}
        </View>}
    </ScrollView>
  </View>
}

const useStyles = themed(colors => StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  company: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  metadata: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  editor: { marginTop: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 14, backgroundColor: colors.surface,
    padding: 16, gap: 12, overflow: "hidden" },
  instructions: { gap: 4, marginTop: -4, marginBottom: 4 },
  privacy: { flexDirection: "row", gap: 6, alignItems: "center" },
  login: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  title: { color: colors.ink, fontSize: 18, lineHeight: 26, fontWeight: "700" },
  progress: { flexWrap: "wrap", rowGap: 2 },
  progressBar: { height: 3, flex: 1, backgroundColor: colors.borderSoft, borderRadius: 2 },
  chosen: { backgroundColor: colors.orbit },
  count: { color: colors.orbit, fontWeight: "600", fontSize: 13, lineHeight: 19 },
  roles: { flexDirection: "row", borderRadius: 12, padding: 3, backgroundColor: colors.surfaceMuted },
  role: { flex: 1, minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 9, paddingVertical: 4 },
  roleText: { fontSize: 14, lineHeight: 20, color: colors.ink, textAlign: "center" },
  selected: { backgroundColor: colors.orbitSoft, borderWidth: 1, borderColor: colors.orbit },
  selectedText: { color: colors.orbit, fontWeight: "600" },
  overall: { alignItems: "center", gap: 4, paddingVertical: 12, backgroundColor: colors.card, borderRadius: 12 },
  value: { color: colors.inkSoft, fontSize: 13, lineHeight: 19, fontWeight: "600", fontVariant: ["tabular-nums"] },
  dimension: { flexDirection: "row", alignItems: "center", flexWrap: "wrap",
    columnGap: 24, rowGap: 2, paddingBottom: 8, borderBottomColor: colors.borderSoft, borderBottomWidth: 1 },
  label: { color: colors.ink, fontSize: 15, lineHeight: 22, fontWeight: "600" },
  index: { color: colors.muted, fontSize: 13, fontWeight: "500", fontVariant: ["tabular-nums"] },
  prompt: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  missing: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.orbitSoft, borderRadius: 14 },
}))
