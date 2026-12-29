"use client"

import { confirmsRating, isWorkStyle, starValues, workStyleQuestions, type CompanyRatingResult } from "@sinan/shared"
import { formHeaders } from "@/lib/form-owner"
import { useEffect, useId, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { createDraftHandoff } from "@/components/forum/draft-handoff"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronLeft, Loader2, Star, ShieldCheck } from "lucide-react"
import { WebButton } from "@/components/ui/web-button"
import { useAuth } from "@/lib/auth-context"
import { withNext } from "@/lib/navigation"
import { ratingEntry } from "@/lib/rating-navigation"
import { REVIEW_RATING_LABELS } from "@/lib/review-ratings"
import { CompanyPicker } from "./company-picker"
import { RatingResult } from "./rating-result"
import { WorkStyleSteps } from "./work-style-steps"
import styles from "./company-experience.module.css"
import { CompanyRating } from "./star-rating"
import { dimensions, RatingBreakdown, RatingSessionChanged, useCompanyRating, type Rating } from "./rating-summary"

export function RatingPicker() {
  const router = useRouter()
  return <CompanyPicker onPick={item => router.push("/company/" + item.id + "/ratings")} />
}

const roles = [["current_employee", "在职员工"], ["former_employee", "前员工"], ["intern", "实习生"]]
const wholeStars = starValues.filter(Number.isInteger)
const feelings = ["点亮星星，分享整体感受", "很不满意", "很不满意", "不太满意", "不太满意", "略有不满", "一般", "比较满意", "满意", "很满意", "非常满意"]
const hints = {
  pay_worth: "想想最近一次发薪，你的努力得到了相应回报吗？",
  growth: "和刚入职时相比，你能独立解决更多问题了吗？",
  leader: "上次工作遇到困难，直属领导给了你多少支持？",
  overtime_truth: "实际的下班时间，和入职前沟通的一致吗？",
  promise_delivery: "面试时谈好的岗位、待遇和机会，后来兑现了吗？",
}

function Stars({ label, value, change, large }: { label: string; value: number; change: (n: number) => void; large?: boolean }) {
  const [hover, setHover] = useState(0)
  const hintId = useId()
  const preview = hover || value
  const size = large ? 28 : 21
  return <div role="group" aria-label={label} className="flex shrink-0 select-none" onMouseLeave={() => setHover(0)} onBlur={() => setHover(0)}>
    <span id={hintId} className="sr-only">上下键调整半星，左右键调整整星。再次按回车可切换半星与整星。</span>
    {wholeStars.map(n => {
      const selected = Math.ceil(value) === n
      const score = selected ? value : n
      const half = preview === n - 0.5
      function atPointer(target: HTMLButtonElement, x: number) {
        const { left, width } = target.getBoundingClientRect()
        return x < Math.floor(left + width / 2) ? n - 0.5 : n
      }
      return <button type="button" key={n} aria-label={label + " " + score + " 星"} aria-pressed={selected}
        aria-describedby={hintId}
        tabIndex={n === Math.ceil(value || 1) ? 0 : -1}
        data-lit={n <= preview}
        className={styles.starButton + " relative grid scroll-my-24 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring " + (large ? "h-11 w-12 max-[360px]:w-11" : "size-11")}
        onMouseMove={event => setHover(atPointer(event.currentTarget, event.clientX))}
        onClick={event => {
          // Keyboard and assistive technology activations have no pointer location.
          change(event.detail === 0 ? value === n ? n - 0.5 : n : atPointer(event.currentTarget, event.clientX))
          setHover(0)
        }}
        onKeyDown={event => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return
          let next: number
          switch (event.key) {
            case "ArrowRight": next = Math.min(score + 1, 5); break
            case "ArrowLeft": next = Math.max(score - 1, 0.5); break
            case "ArrowUp": next = Math.min(score + 0.5, 5); break
            case "ArrowDown": next = Math.max(score - 0.5, 0.5); break
            case "Home": next = 0.5; break
            case "End": next = 5; break
            default:
              if (!/^[1-5]$/.test(event.key)) return
              next = Number(event.key)
          }
          event.preventDefault()
          const target = event.currentTarget.parentElement?.querySelectorAll("button")[Math.ceil(next) - 1]
          target?.focus()
          if (value !== next) change(next)
          setHover(0)
        }}>
        <Star aria-hidden strokeWidth={1.6} size={size} />
        {half && <Star aria-hidden className="absolute fill-current text-[#b97a09] dark:text-[#efbf63]" strokeWidth={1.6}
          size={size} style={{ clipPath: "inset(0 50% 0 0)" }} />}
      </button>
    })}
  </div>
}

const handoff = createDraftHandoff<{ input: Rating; viewer?: string }>("rating")

export function RatingForm({ id, companyName }: { id: string; companyName: string }) {
  const { user, loading, refresh, sessionUnavailable } = useAuth()
  const [switched, setSwitched] = useState(false)
  if (loading) return <p role="status" className="py-8">正在核验账号…</p>
  if (sessionUnavailable) return <p role="alert" className="py-6">
    暂时无法核验账号。<button className="min-h-11 px-2 underline" onClick={() => void refresh()}>重新核验</button>
  </p>
  return <>
    {switched && <p className="mb-3 text-sm" role="alert">登录账号已切换，旧账号的选择未提交。请重新确认打分。</p>}
    <RatingEditor key={id + (user?.id ?? "guest")} id={id} companyName={companyName} viewer={user?.id} onSwitch={setSwitched} />
  </>
}

function RatingEditor({ id, companyName, viewer, onSwitch }: { id: string; companyName: string; viewer?: string; onSwitch: (changed: boolean) => void }) {
  const path = "/company/" + id
  const client = useQueryClient()
  const { clearSession, refresh } = useAuth()
  const { query, key, endpoint } = useCompanyRating(id, viewer)
  const search = useSearchParams()
  const nonce = search.get("draft")
  const { fromWorkplace, preselected, returnPath } = ratingEntry(path + "/ratings", search)
  const [initial] = useState(() => {
    const value = handoff.read(client, id, viewer, nonce)
    return value && (!value.viewer || value.viewer === viewer) ? value : undefined
  })
  const [pendingDraft, setPendingDraft] = useState(Boolean(initial && viewer))
  const [input, setInput] = useState<Rating | null>(!viewer && initial ? initial.input : null)
  const [restored, setRestored] = useState(Boolean(input))
  useEffect(() => {
    // Older clients persisted choices here. Never import them into another session.
    try { sessionStorage.removeItem("rating-before-login:" + id) } catch { /* Storage disabled. */ }
    if (initial || (viewer && nonce)) handoff.discard(id)
  }, [id, initial, nonce, viewer])
  const editor = useRef<HTMLElement>(null)
  const [busy, setBusy] = useState(false)
  // Only a verified PUT receipt can show the result. A background GET may
  // update the public summary but must not replace this user's confirmation.
  const [saved, setSaved] = useState<CompanyRatingResult | null>(null)
  const wasSaved = useRef(false)
  const [error, setError] = useState("")
  const router = useRouter()
  useEffect(() => {
    if (saved || wasSaved.current) {
      editor.current?.scrollIntoView({ block: "start", behavior: "instant" })
      editor.current?.querySelector("h2")?.focus({ preventScroll: true })
    }
    wasSaved.current = Boolean(saved)
  }, [saved])
  // A failed background refetch can still contain the old viewer's cached data.
  if (query.error instanceof RatingSessionChanged) return <p role="alert" className="py-6">
    登录状态有变化，已隐藏个人打分。
    <button className="min-h-11 px-2 underline" onClick={() => {
      client.removeQueries({ queryKey: key, exact: true })
      void refresh()
    }}>重新核验账号</button>
  </p>
  if (query.isPending) return <p role="status" className="py-8">正在读取评分…</p>
  if (!query.data) return <button className="py-6 text-primary" onClick={() => void query.refetch()}>暂时无法读取评分，点击重试</button>
  const { mine, summary } = query.data
  const form: Rating = input ?? (mine ? { ...mine, role: preselected || mine.role, workStyle: mine.workStyle ?? undefined }
    : { stars: 0, role: preselected, dimensions: { pay_worth: 0, growth: 0, leader: 0, overtime_truth: 0, promise_delivery: 0 } })
  const answers = [form.stars, ...dimensions.map(k => form.dimensions[k]), ...workStyleQuestions.map(({ key }) => form.workStyle?.[key])]
  const partialStyle = form.workStyle && !isWorkStyle(form.workStyle)
  const missing = !form.role ? "你的身份" : !form.stars ? "总体评分" : dimensions.find(k => !form.dimensions[k]) ?? (partialStyle ? "workStyle" : undefined)
  function update(next: Rating) {
    onSwitch(false)
    setError("")
    setPendingDraft(false)
    setRestored(false)
    setInput(next)
  }
  const login = withNext("/login", returnPath)
  function loginWithDraft(rating: Rating) {
    return handoff.login(client, id, new URL(returnPath, location.origin), { input: rating, viewer })
  }
  async function submit() {
    if (busy) return
    if (missing) {
      setError(missing)
      requestAnimationFrame(() => {
        const target = editor.current?.querySelector<HTMLElement>(missing === "workStyle" ? "#work-style-prompt" : `[data-rating="${missing}"] button`)
        target?.focus({ preventScroll: true })
        target?.scrollIntoView({ block: "center" })
      })
      return
    }
    setError("")
    setBusy(true)
    const cache = client.getQueryCache()
    const request = cache.find({ queryKey: key, exact: true })
    const current = () => editor.current && request && cache.find({ queryKey: key, exact: true }) === request
    try {
      // Never send a partial style or the editor's skip flag. Omission keeps
      // an existing questionnaire. Only explicit removal sends null.
      const stars = { stars: form.stars, role: form.role, dimensions: form.dimensions }
      const payload = !form.skipStyle && (isWorkStyle(form.workStyle) || form.workStyle === null)
        ? { ...stars, workStyle: form.workStyle } : stars
      const response = await fetch(endpoint, { method: "PUT", headers: formHeaders(viewer), body: JSON.stringify(payload) })
      // A delayed response must not sign a newer session out or hijack navigation.
      if (!current()) return
      if (response.status === 401) {
        clearSession()
        router.replace(loginWithDraft(form))
        return
      }
      if (response.status === 409) {
        onSwitch(true)
        client.clear()
        void refresh()
        return
      }
      const result = await response.json()
      if (!current()) return
      if (!response.ok) return setError(response.status === 429 ? "操作频繁，请稍后再试" : result.error || "打分未保存，请重试")
      if (!confirmsRating(result, payload)) return setError("未能确认打分结果，请先核对我的打分。")
      client.setQueryData(key, result)
      for (const name of ["company-directory", "companies", "company-leaderboard"]) void client.invalidateQueries({ queryKey: [name] })
      setPendingDraft(false)
      setRestored(false)
      setSaved(result)
      setInput(null)
      router.refresh()
    } catch { setError("提交失败，请检查网络后重试") } finally { setBusy(false) }
  }
  return <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
    <section ref={editor} className="min-w-0 scroll-mt-16 rounded-xl border border-border bg-card p-4 max-[360px]:py-3 sm:scroll-mt-20 sm:p-6">
      {fromWorkplace && <Link href={path + "/colleagues"} prefetch={false} className="mb-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--orbit)] hover:underline">
        <ChevronLeft className="size-4" aria-hidden />返回同事圈
      </Link>}
      {saved ? <RatingResult data={saved} id={id} companyName={companyName} onEdit={() => {
        setInput(saved.mine && { ...saved.mine, workStyle: saved.mine.workStyle ?? undefined })
        setSaved(null)
      }} /> : <fieldset disabled={busy} className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <h2 tabIndex={-1} className="text-[17px] font-semibold outline-none sm:text-lg">{mine ? "修改我的打分" : "给我的公司打分"}</h2>
          <span className="text-[13px] font-semibold tabular-nums text-[var(--orbit)]" aria-live="polite">已答 {answers.filter(Boolean).length} / 10</span>
        </div>
        <div className="mt-3 flex gap-1" aria-hidden>
          {answers.map((value, i) => <span key={i} className={`h-[3px] flex-1 rounded-full ${i === 6 ? "ml-1.5" : ""} ${value ? "bg-[var(--orbit)]" : "bg-muted"}`} />)}
        </div>
        <p className="mt-2 text-[13px] leading-5 text-muted-foreground">6 项星评 · 4 道工作风格选答{fromWorkplace && "。打分不影响任职认证。"}</p>
        <p className="mt-1 flex items-start gap-1.5 text-[13px] leading-5 text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />仅公开汇总结果，账号和任职身份保密。
        </p>
        {pendingDraft && initial && <div className="mt-3 rounded-lg border border-border px-3 pt-3 text-sm">
          <p>{initial.viewer ? "上次登录已过期，是否恢复你刚才的打分？" : "此标签页有登录前的草稿，是否继续？"}</p>
          <div className="flex gap-5">
            <button type="button" className="min-h-11 font-semibold underline" onClick={() => {
              setPendingDraft(false)
              setInput(initial.input)
              setRestored(true)
              setError("")
            }}>恢复草稿</button>
            <button type="button" className="min-h-11 text-muted-foreground" onClick={() => setPendingDraft(false)}>舍弃草稿</button>
          </div>
        </div>}
        {restored && <p role="status" className="mt-3 text-sm">已恢复登录前的选择{viewer ? "，请确认后提交。" : "。"}</p>}
        <div className="mt-4 flex rounded-xl bg-muted p-[3px]" role="group" aria-label="你的身份" data-rating="你的身份">
          {roles.map(([role, label]) =>
            <button key={role} type="button" aria-pressed={form.role === role} onClick={() => update({ ...form, role })}
              className="min-h-11 flex-1 rounded-[9px] text-sm font-medium transition-colors hover:text-[var(--orbit)] aria-pressed:bg-[var(--orbit-soft)] aria-pressed:font-semibold aria-pressed:text-[var(--orbit)]">{label}</button>)}
        </div>
        {error === "你的身份" && <p role="alert" className="mt-2 text-sm text-destructive-bright">请选择你的任职身份。</p>}
        <div className={`${styles.ratingHero} mt-3 flex flex-col items-center gap-1 rounded-xl py-3`} data-rating="总体评分">
          <h3 className="text-[15px] font-semibold"><span className="mr-2 text-[13px] font-medium tabular-nums text-muted-foreground">01</span>总体评分</h3>
          <p className="text-xs text-muted-foreground">点左半颗选半星，点右半颗选整星</p>
          <Stars label="总体评分" large value={form.stars} change={stars => update({ ...form, stars })} />
          {error === "总体评分" ? <p role="alert" className="text-sm text-destructive-bright">请选择总体评分。</p>
            : <span className="text-[13px] leading-5 font-medium tabular-nums text-muted-foreground" aria-live="polite">{form.stars > 0 && <span className="text-foreground">{form.stars} 星 · </span>}{feelings[form.stars * 2]}</span>}
        </div>
        <h3 className="sr-only">分项评分</h3>
        <div className="divide-y divide-border">{dimensions.map((k, i) =>
          <div key={k} data-rating={k} className="flex flex-col gap-1.5 pt-3 pb-2 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:py-4">
            <div>
              <h4 className="text-[15px] font-semibold"><span className="mr-2 text-[13px] font-medium tabular-nums text-muted-foreground">0{i + 2}</span>{REVIEW_RATING_LABELS[k]}</h4>
              <p className="mt-1 text-sm leading-[21px] text-muted-foreground">{hints[k]}</p>
            </div>
            <div className="flex flex-wrap items-center justify-between sm:flex-nowrap sm:gap-3">
              <Stars label={REVIEW_RATING_LABELS[k]} value={form.dimensions[k] ?? 0}
                change={value => update({ ...form, dimensions: { ...form.dimensions, [k]: value } })} />
              <span aria-live="polite" className="min-w-7 text-right text-[13px] font-medium tabular-nums">
                {form.dimensions[k] ? `${form.dimensions[k]} 星` : null}
              </span>
            </div>
            {error === k && <p role="alert" className="text-sm text-destructive-bright">请给「{REVIEW_RATING_LABELS[k]}」打分。</p>}
          </div>)}</div>
        <WorkStyleSteps key={error === "workStyle" ? "incomplete" : "style"} form={form} previous={mine?.workStyle}
          update={update} error={error === "workStyle"} />
        {error && error !== missing && <p role="alert" className="py-2 text-sm text-destructive-bright">{error}</p>}
        {viewer
          ? <WebButton disabled={busy} className="mt-3 w-full" onClick={submit}>{busy ? <><Loader2 className="size-4 animate-spin" aria-hidden />提交中…</> : mine ? "更新打分" : "提交打分"}</WebButton>
          : <WebButton asChild className="mt-3 w-full"><Link href={login} onNavigate={event => {
              if (!input) return
              event.preventDefault()
              router.push(loginWithDraft(input))
            }}>登录后打分</Link></WebButton>}
        <p className="mt-3 text-center text-xs leading-5 text-muted-foreground">
          {!viewer && input ? "仅在当前标签页暂存 15 分钟，刷新后清除。" : "每家公司保留你最新的一份打分，提交后可修改。"}
        </p>
      </fieldset>}
    </section>
    <aside className="rounded-xl border border-border bg-card p-4 sm:p-6">
      {saved ? <>
        <h2 className="font-semibold">均分怎么算？</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">每个账号只计一份，优先采用独立打分，其次采用最近一篇公开评价。部分评价未填写全部分项，因此各项份数可能不同。</p>
      </> : <>
        <h2 className="mb-2 font-semibold">公司评分{summary.count > 0 && process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" ? " · 含示例" : ""}</h2>
        <CompanyRating score={summary.stars} />
        <p className="mt-2 text-sm text-muted-foreground">{summary.count ? summary.count + " 份评分" : "还没有评分，欢迎第一个打分。"}</p>
        {summary.count > 0 && <RatingBreakdown summary={summary} />}
        <p className="mt-4 text-xs leading-5 text-muted-foreground">汇总独立打分和已公开的评价。同一账号两者都有时，优先使用独立打分。</p>
      </>}
      <Link className="mt-4 flex min-h-11 items-center text-sm font-semibold text-primary-deep hover:underline" href={"/submit/review?companyId=" + id}>写下详细工作经历 →</Link>
    </aside>
  </div>
}
