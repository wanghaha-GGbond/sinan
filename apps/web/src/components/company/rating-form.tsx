"use client"

import { confirmsRating, type CompanyRatingResult } from "@sinan/shared"
import { formHeaders } from "@/lib/form-owner"
import { useEffect, useId, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { createDraftHandoff } from "@/components/forum/draft-handoff"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2, Star, ShieldCheck } from "lucide-react"
import { WebButton } from "@/components/ui/web-button"
import { useAuth } from "@/lib/auth-context"
import { withNext } from "@/lib/navigation"
import { REVIEW_RATING_LABELS } from "@/lib/review-ratings"
import { CompanyPicker } from "./company-picker"
import { RatingResult } from "./rating-result"
import styles from "./company-experience.module.css"
import { CompanyRating } from "./star-rating"
import { dimensions, RatingBreakdown, RatingSessionChanged, useCompanyRating, type Rating } from "./rating-summary"

export function RatingPicker() {
  const router = useRouter()
  return <CompanyPicker onPick={item => router.push("/company/" + item.id + "/ratings")} />
}

const roles = [["current_employee", "在职员工"], ["former_employee", "前员工"], ["intern", "实习生"]]
const feelings = ["点亮星星，分享整体感受", "很不满意", "不太满意", "一般", "满意", "非常满意"]
const hints = { pay_worth: "付出与回报是否匹配", growth: "学习、晋升和发展机会", leader: "沟通、反馈与支持", overtime_truth: "实际工时与入职沟通是否一致", promise_delivery: "入职时的承诺是否落实" }

function Stars({ label, value, change, large }: { label: string; value: number; change: (n: number) => void; large?: boolean }) {
  const [hover, setHover] = useState(0)
  const paint = useId()
  return <div role="group" aria-label={label} className="flex shrink-0 select-none" onMouseLeave={() => setHover(0)} onBlur={() => setHover(0)}>
    {large && <svg width="0" height="0" className="absolute" aria-hidden>
      <defs>
        <linearGradient id={paint + "-gold"} x1="0%" y1="0%" x2="40%" y2="100%">
          <stop offset="0%" stopColor="#fff7c1" />
          <stop offset="40%" stopColor="#ffe17a" />
          <stop offset="46%" stopColor="#ffcf43" />
          <stop offset="100%" stopColor="#e89d18" />
        </linearGradient>
        <linearGradient id={paint + "-silver"} x1="0%" y1="0%" x2="40%" y2="100%">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".1" />
          <stop offset="56%" stopColor="currentColor" stopOpacity=".23" />
          <stop offset="63%" stopColor="currentColor" stopOpacity=".35" />
          <stop offset="100%" stopColor="currentColor" stopOpacity=".28" />
        </linearGradient>
      </defs>
    </svg>}
    {[1,2,3,4,5].map(n => <button type="button" key={n} aria-label={label + " " + n + " 星"} aria-pressed={value === n}
      tabIndex={n === (value || 1) ? 0 : -1}
      data-lit={n <= (hover || value)}
      className={styles.starButton + " grid scroll-my-24 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring " + (large ? "size-11 min-[370px]:size-12 sm:size-14" : "size-11")}
      onMouseEnter={() => setHover(n)} onClick={() => { change(n); setHover(0) }}
      onKeyDown={event => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return
        let next: number
        switch (event.key) {
          case "ArrowRight": case "ArrowUp": next = Math.min(n + 1, 5); break
          case "ArrowLeft": case "ArrowDown": next = Math.max(n - 1, 1); break
          case "Home": next = 1; break
          case "End": next = 5; break
          default:
            if (!/^[1-5]$/.test(event.key)) return
            next = Number(event.key)
        }
        event.preventDefault()
        const target = event.currentTarget.parentElement?.querySelectorAll("button")[next - 1]
        if (target instanceof HTMLButtonElement) target.focus()
        if (value !== next) change(next)
        setHover(0)
      }}>
      <Star aria-hidden strokeWidth={large ? 1.2 : 1.6}
        style={large ? { fill: `url(#${paint}${n <= (hover || value) ? "-gold" : "-silver"})` } : undefined}
        className={(large ? "size-10 sm:size-12" : "size-7") +
        (n <= (hover || value) ? " fill-primary text-primary" : " text-muted-foreground")} />
    </button>)}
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
  const nonce = useSearchParams().get("draft")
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
  const form = input ?? mine ?? { stars: 0, role: "", dimensions: { pay_worth: 0, growth: 0, leader: 0, overtime_truth: 0, promise_delivery: 0 } }
  const completed = dimensions.filter(k => form.dimensions[k]).length
  const missing = !form.role ? "你的身份" : !form.stars ? "总体评分" : dimensions.find(k => !form.dimensions[k])
  function update(next: Rating) {
    onSwitch(false)
    setError("")
    setPendingDraft(false)
    setRestored(false)
    setInput(next)
  }
  const login = withNext("/login", path + "/ratings")
  function loginWithDraft(rating: Rating) {
    return handoff.login(client, id, new URL(path + "/ratings", location.origin), { input: rating, viewer })
  }
  async function submit() {
    if (busy) return
    if (missing) {
      setError(missing)
      const target = editor.current?.querySelector<HTMLButtonElement>(`[data-rating="${missing}"] button`)
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: "center" })
      return
    }
    setError("")
    setBusy(true)
    const cache = client.getQueryCache()
    const request = cache.find({ queryKey: key, exact: true })
    const current = () => editor.current && request && cache.find({ queryKey: key, exact: true }) === request
    try {
      const response = await fetch(endpoint, { method: "PUT", headers: formHeaders(viewer), body: JSON.stringify(form) })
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
      if (!confirmsRating(result, form)) return setError("未能确认打分结果，请先核对我的打分。")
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
      {saved ? <RatingResult data={saved} id={id} companyName={companyName} onEdit={() => {
        setInput(saved.mine)
        setSaved(null)
      }} /> : <fieldset disabled={busy} className="min-w-0">
        <h2 tabIndex={-1} className="text-lg font-bold outline-none sm:text-xl">{mine ? "修改我的打分" : "给我的公司打分"}</h2>
        <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />只公开汇总分数，账号和任职身份不公开。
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
        <div className="mt-3 flex gap-2" role="group" aria-label="你的身份" data-rating="你的身份">
          {roles.map(([role, label]) =>
            <button key={role} type="button" aria-pressed={form.role === role} onClick={() => update({ ...form, role })}
              className="min-h-11 flex-1 rounded-lg border border-input text-sm font-semibold transition-colors hover:bg-muted aria-pressed:border-foreground aria-pressed:bg-muted aria-pressed:text-foreground">{label}</button>)}
        </div>
        {error === "你的身份" && <p role="alert" className="mt-2 text-sm text-destructive-bright">请选择你的任职身份。</p>}
        <div className={`${styles.ratingHero} mt-4 flex flex-col items-center rounded-2xl py-3`} data-rating="总体评分">
          <h3 className="text-sm font-semibold">总体评分</h3>
          <Stars label="总体评分" large value={form.stars} change={stars => update({ ...form, stars })} />
          {error === "总体评分" ? <p role="alert" className="text-sm text-destructive-bright">请选择总体评分。</p>
            : <span className="mt-1 text-sm" aria-live="polite">{form.stars > 0 && <><strong className="text-xl tabular-nums">{form.stars}</strong> 星 · </>}{feelings[form.stars]}</span>}
        </div>
        <div className="mt-4 mb-1 flex items-center justify-between gap-2">
          <h3 className="font-bold">分项评分</h3>
          <span className="text-xs tabular-nums text-muted-foreground" aria-live="polite">已评 {completed} / {dimensions.length} 项</span>
        </div>
        <div className="mb-1 grid grid-cols-5 gap-1" aria-hidden>
          {dimensions.map(k => <span key={k} className={`h-1 rounded-full ${form.dimensions[k] ? "bg-[var(--orbit)]" : "bg-muted"}`} />)}
        </div>
        <div className="divide-y divide-border">{dimensions.map(k =>
          <div key={k} data-rating={k} className="flex flex-col gap-1 pt-3 pb-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:py-3">
            <div className="flex flex-wrap items-baseline gap-x-2 sm:block">
              <h4 className="text-sm font-semibold">{REVIEW_RATING_LABELS[k]}</h4>
              <p className="text-xs leading-5 text-muted-foreground [word-break:normal] sm:mt-0.5">{hints[k]}</p>
            </div>
            <div className="flex items-center justify-between sm:gap-4">
              <Stars label={REVIEW_RATING_LABELS[k]} value={form.dimensions[k] ?? 0}
                change={value => update({ ...form, dimensions: { ...form.dimensions, [k]: value } })} />
              <span aria-live="polite" className="min-w-8 text-right text-sm font-medium tabular-nums">
                {form.dimensions[k] ? `${form.dimensions[k]} 星` : null}
              </span>
            </div>
            {error === k && <p role="alert" className="text-sm text-destructive-bright">请给「{REVIEW_RATING_LABELS[k]}」打分。</p>}
          </div>)}</div>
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
        <h2 className="text-lg font-bold">均分怎么算？</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">每个账号只计一份，优先采用独立打分，其次采用最近一篇公开评价。部分评价未填写全部分项，因此各项份数可能不同。</p>
      </> : <>
        <h2 className="mb-4 text-lg font-bold">公司评分{summary.count > 0 && process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" ? " · 含示例" : ""}</h2>
        <CompanyRating prominent score={summary.stars} />
        <p className="mt-2 text-sm text-muted-foreground">{summary.count ? summary.count + " 份评分" : "还没有评分，欢迎第一个打分。"}</p>
        {summary.count > 0 && <RatingBreakdown summary={summary} />}
        <p className="mt-4 text-xs leading-5 text-muted-foreground">汇总独立打分和已公开的评价。同一账号两者都有时，优先使用独立打分。</p>
      </>}
      <Link className="mt-4 flex min-h-11 items-center text-sm font-semibold text-primary-deep hover:underline" href={"/submit/review?companyId=" + id}>写下详细工作经历 →</Link>
    </aside>
  </div>
}
