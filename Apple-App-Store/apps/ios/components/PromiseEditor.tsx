import { useCallback, useImperativeHandle, useRef, useState, type Ref } from "react"
import { ActivityIndicator, Keyboard, Pressable, ScrollView, Text, View } from "react-native"
import { useFocusEffect } from "expo-router"
import { CheckCircle2 } from "lucide-react-native"
import {
  ApiError, getSession, onAccountChange, onExternalSessionChange, SessionChangedError, SessionVerificationError,
  submitPromiseRecord, myPromiseStatuses, promiseStates,
} from "../lib/api"
import { useColors } from "./Appearance"
import { useDirectoryStyles } from "./DirectoryUI"
import { SolidButton } from "./SolidButton"
import { SolidInput } from "./SolidInput"

const categories = { 薪酬: "薪酬", 晋升: "晋升", 工作地点: "工作地点", 岗位职责: "岗位职责", 奖金: "奖金", 其他: "其他" }
const results = { kept: "已兑现", partial: "部分兑现", broken: "未兑现" }
const proof = { offer: "录用通知", email: "邮件", chat: "沟通记录", policy: "制度文件", other: "其他" }
const empty = {
  promiseCategory: "薪酬", promiseDate: "", promiseText: "", outcomeText: "",
  outcomeStatus: "" as keyof typeof results | "", evidenceType: "offer" as keyof typeof proof, evidenceReference: "",
}
const today = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
function formatDate(input: string) {
  const digits = input.replace(/\D/g, "").slice(0, 8)
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].filter(Boolean).join("-")
}

function invalid(draft: typeof empty) {
  const { promiseDate, promiseText, outcomeStatus, outcomeText, evidenceReference } = draft
  if (!promiseDate) return "请填写承诺日期。"
  const date = new Date(promiseDate + "T00:00:00Z")
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== promiseDate) return "请输入有效日期，格式为年、月、日。"
  if (promiseDate > today()) return "承诺日期不能晚于今天。"
  if (promiseText.trim().length < 5) return "当时的承诺至少填写 5 个字。"
  if (!outcomeStatus) return "请选择兑现情况。"
  if (outcomeText.trim().length < 5) return "实际结果至少填写 5 个字。"
  if (evidenceReference.trim().length < 3) return "证据摘要至少填写 3 个字。"
  if ([promiseText, outcomeText, evidenceReference].some(value => /1[3-9]\d{9}|\d{17}[\dXx]|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(value))) {
    return "请去掉手机号、邮箱或身份证号。"
  }
}

function Choices<T extends string>({ label, options, selected, disabled, choose }: {
  label: string; options: Record<T, string>; selected: T | ""; disabled: boolean; choose: (key: T) => void
}) {
  const S = useDirectoryStyles(), colors = useColors()
  return <View style={{ gap: 8 }}>
    <Text style={S.emphasis}>{label}</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {(Object.keys(options) as T[]).map(key => <Pressable key={key} accessibilityRole="radio" disabled={disabled}
        accessibilityState={{ checked: key === selected, disabled }} aria-checked={key === selected}
        onPress={() => choose(key)} style={({ pressed }) => [S.button, key === selected && { backgroundColor: colors.orbitSoft },
          { minWidth: 44, opacity: pressed ? 0.6 : 1, paddingHorizontal: 12 }]}>
        <Text style={[S.action, key === selected && { color: colors.orbit }]}>{options[key]}</Text>
      </Pressable>)}
    </View>
  </View>
}

export type PromiseEditorHandle = { back: () => void }
type Access = "loading" | "error" | "guest" | "limited" | "changed" | "submitted" | { owner: string }

export function PromiseEditor({ ref, id, done, login }: {
  ref: Ref<PromiseEditorHandle>; id: string; done: () => void; login: () => void
}) {
  const S = useDirectoryStyles(), colors = useColors()
  const [owner, setOwner] = useState<string>()
  const [access, setAccess] = useState<Access>("loading")
  const [retry, setRetry] = useState(0)
  const [draft, setDraft] = useState(empty)
  const [discard, setDiscard] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [uncertain, setUncertain] = useState(false)
  const lock = useRef(false)
  const revision = useRef(0)

  // Keep the private form in this sheet and bind it to one verified viewer.
  const clear = useCallback((next: Access) => {
    revision.current++
    lock.current = false
    if (next !== "submitted" && next !== "limited") setOwner(undefined)
    setAccess(next)
    setDraft(empty)
    setSubmitting(false)
    setUncertain(false)
    setDiscard(false)
    setError("")
  }, [])
  useFocusEffect(useCallback(() => {
    clear("loading")
    const current = revision.current
    const changed = () => clear("changed")
    const stop = onAccountChange(changed)
    const external = onExternalSessionChange(changed)
    getSession().then(user => {
      if (current !== revision.current) return
      setOwner(user?.id)
      setAccess(!user ? "guest" : (user.trustLevel ?? 0) < 2 ? "limited" : { owner: user.id })
    }).catch(() => { if (current === revision.current) setAccess("error") })
    return () => { stop(); external(); clear("loading") }
  }, [clear, id, retry]))

  useImperativeHandle(ref, () => ({
    back() {
      if (lock.current) return
      Keyboard.dismiss()
      if (discard) return setDiscard(false)
      if (draft !== empty) return setDiscard(true)
      done()
    },
  }))
  function change(patch: Partial<typeof empty>) {
    if (lock.current) return
    setError("")
    setDraft(previous => ({ ...previous, ...patch }))
  }

  async function submit() {
    if (typeof access !== "object" || lock.current || !draft.outcomeStatus || invalid(draft)) return
    lock.current = true
    setSubmitting(true)
    setError("")
    Keyboard.dismiss()
    const current = revision.current
    try {
      const result = await submitPromiseRecord(access.owner, {
        ...draft, companyId: id, outcomeStatus: draft.outcomeStatus, promiseText: draft.promiseText.trim(),
        outcomeText: draft.outcomeText.trim(), evidenceReference: draft.evidenceReference.trim(),
      })
      if (current !== revision.current) return
      if (!result.record?.id || result.record.status !== "pending_review") throw new Error()
      clear("submitted")
    } catch (cause) {
      if (current !== revision.current) return
      if (cause instanceof SessionChangedError || (cause instanceof ApiError && [401, 409].includes(cause.status))) return clear("changed")
      if (cause instanceof ApiError && cause.status === 403) return clear("limited")
      if (cause instanceof SessionVerificationError) setError("暂时无法核实账号，尚未提交，请稍后重试。")
      else if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 408) {
        setError(cause.status === 429 ? "提交次数较多，请稍后再试。" : "请核对公司和填写内容，移除个人信息或攻击性表达。")
      } else setUncertain(true)
    } finally {
      if (current === revision.current) { lock.current = false; setSubmitting(false) }
    }
  }

  function field(key: "promiseText" | "outcomeText" | "evidenceReference", title: string, placeholder: string, max: number) {
    return <View style={{ gap: 6 }}>
      <View style={S.row}>
        <Text style={S.emphasis}>{title}</Text><Text style={S.meta}>{draft[key].length} / {max}</Text>
      </View>
      <SolidInput multiline style={{ minHeight: 84, fontSize: 16, textAlignVertical: "top" }} editable={!submitting}
        accessibilityLabel={title} placeholder={placeholder} value={draft[key]} maxLength={max}
        onChangeText={text => change({ [key]: text })} autoCorrect={false} />
    </View>
  }

  const hint = invalid(draft)
  return <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 14, paddingVertical: 10 }}
    keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
    {!!owner && !discard && <Receipts key={owner + String(access === "submitted")} id={id} owner={owner}
      onChanged={() => clear("changed")} disabled={submitting} />}
    {access === "loading" ? <ActivityIndicator accessibilityLabel="正在核验账号" color={colors.orbit} />
      : access === "submitted" ? <>
        <CheckCircle2 color={colors.orbit} size={26} accessible={false} />
        <Text style={S.name} role="status" accessibilityLiveRegion="polite">承诺记录已提交，等待审核</Text>
        <Text style={S.text}>通过审核后会出现在这家公司的公开记录中。证据摘要不会公开。</Text>
        <SolidButton title="查看公开记录" onPress={done} />
      </> : access === "changed" || access === "error" ? <>
        <Text style={S.text} accessibilityRole="alert">{access === "changed" ? "账号已更改或过期，已清除本次填写内容。" : "暂时无法核实登录状态。"}</Text>
        <SolidButton title="重新核验账号" onPress={() => setRetry(n => n + 1)} />
      </> : access === "guest" || access === "limited" ? <>
        <Text style={S.name} accessibilityRole="header">{access === "guest" ? "登录后记录你的经历" : "提交承诺记录需要 L2"}</Text>
        <Text style={S.text}>仅 L2 及以上账号可提交。任职认证用于同事圈，与账号等级分开审核。</Text>
        {access === "guest" ? <SolidButton title="登录后继续" onPress={login} />
          : <SolidButton title="重新核验资格" variant="secondary" onPress={() => setRetry(n => n + 1)} />}
      </> : discard ? <>
        <Text style={S.name} accessibilityRole="header">放弃这次填写的内容？</Text>
        <Text style={S.text}>退出后，这份草稿无法恢复。</Text>
        <SolidButton title="继续填写" onPress={() => setDiscard(false)} />
        <SolidButton title="放弃填写" variant="secondary" onPress={done} />
      </> : <>
        <Text style={S.meta}>审核后公开承诺和结果。请隐去姓名、联系方式、工号和内部资料。</Text>
        <Choices label="承诺类型" options={categories} selected={draft.promiseCategory} disabled={submitting}
          choose={promiseCategory => change({ promiseCategory })} />
        <View style={{ gap: 6 }}>
          <Text style={S.emphasis}>承诺日期</Text>
          <View style={S.row}>
            <SolidInput containerStyle={{ flex: 1 }} style={{ minHeight: 44, fontSize: 16 }} accessibilityLabel="承诺日期"
              placeholder="年-月-日" keyboardType="number-pad" editable={!submitting} value={draft.promiseDate} maxLength={10}
              onChangeText={text => change({ promiseDate: formatDate(text) })} />
            <SolidButton variant="secondary" title="今天" disabled={submitting} onPress={() => change({ promiseDate: today() })} />
          </View>
        </View>
        {field("promiseText", "当时的承诺", "当时约定了什么？至少 5 个字", 160)}
        <Choices label="兑现情况" options={results} selected={draft.outcomeStatus} disabled={submitting}
          choose={outcomeStatus => change({ outcomeStatus })} />
        {field("outcomeText", "实际结果", "后来发生了什么？至少 5 个字", 160)}
        <Choices label="证据类型" options={proof} selected={draft.evidenceType} disabled={submitting}
          choose={evidenceType => change({ evidenceType })} />
        <Text style={S.meta}>无需上传原件。证据只保存类型和摘要的数字指纹，不保存摘要原文。</Text>
        {field("evidenceReference", "证据摘要", "例如录用通知第 3 条，至少 3 个字", 300)}
        {!!hint && <Text style={S.meta} accessibilityLiveRegion="polite">{hint}</Text>}
        {!!error && <Text style={S.error} accessibilityRole="alert">{error}</Text>}
        {uncertain && <Text style={S.error} accessibilityRole="alert">上次提交结果无法确认，请先核实。再次提交可能产生重复记录。</Text>}
        <SolidButton disabled={submitting || !!hint} title={submitting ? "正在提交…" : uncertain ? "确认重新提交" : "提交人工审核"} onPress={submit} />
      </>}
  </ScrollView>
}

function Receipts({ id, owner, onChanged, disabled }: { id: string; owner: string; onChanged: () => void; disabled: boolean }) {
  const S = useDirectoryStyles()
  const [records, setRecords] = useState<Awaited<ReturnType<typeof myPromiseStatuses>>>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const current = useRef(0)
  useFocusEffect(useCallback(() => () => { current.current++ }, []))
  async function load() {
    const seq = ++current.current
    setBusy(true)
    setFailed(false)
    try {
      const data = await myPromiseStatuses(id, owner)
      if (seq === current.current) setRecords(data)
    } catch (error) {
      if (seq !== current.current) return
      if (error instanceof SessionChangedError || (error instanceof ApiError && error.status === 409)) return onChanged()
      setFailed(true)
    } finally {
      if (seq === current.current) setBusy(false)
    }
  }
  return <View style={{ gap: 8 }}>
    <SolidButton title={records ? "收起我的记录" : busy ? "正在查询…" : "查看我的审核进度"}
      variant="secondary" size="sm" disabled={busy || disabled} onPress={() => records ? setRecords(undefined) : void load()} />
    {failed && <Text style={S.error} role="alert">读取失败，请重新查询。</Text>}
    {records && <View style={S.panel}>
      <Text style={S.meta}>{records.length ? "这家公司的最近 10 条提交 · 仅自己可见" : "这家公司还没有你的提交记录。"}</Text>
      {records.map(item => <View style={S.row} key={item.id}>
        <View style={{ flex: 1 }}>
          <Text style={S.action}>{item.category} · {item.date}</Text>
          <Text style={S.meta}>{new Date(item.submittedAt).toLocaleString("zh-CN")} 提交</Text>
        </View>
        <Text style={S.emphasis}>{promiseStates[item.status]}</Text>
      </View>)}
    </View>}
  </View>
}
