"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { CircleCheck, Star, ShieldCheck } from "lucide-react"
import { WebButton } from "@/components/ui/web-button"
import { useAuth } from "@/lib/auth-context"
import { withNext } from "@/lib/navigation"
import { REVIEW_RATING_LABELS, type ReviewRatingDimensions } from "@/lib/review-ratings"
import { CompanyPicker } from "./company-picker"
import { CompanyRating } from "./star-rating"

export function RatingPicker() {
  const router = useRouter()
  return <CompanyPicker onPick={item => router.push("/company/" + item.id + "/ratings")} />
}

const roles = [["current_employee", "在职员工"], ["former_employee", "前员工"], ["intern", "实习生"]]
const dimensions = Object.keys(REVIEW_RATING_LABELS) as (keyof ReviewRatingDimensions)[]
const hints = { pay_worth: "付出与回报是否匹配", growth: "学习、晋升和发展机会", leader: "沟通、反馈与支持", overtime_truth: "实际工时与入职沟通是否一致", promise_delivery: "入职时的承诺是否落实" }
type Rating = { role: string; stars: number; dimensions: ReviewRatingDimensions }
type Data = { summary: { count: number; stars: number | null } & Record<keyof ReviewRatingDimensions, number | null>; mine: Rating | null }

function Stars({ label, value, change, large }: { label: string; value: number; change: (n: number) => void; large?: boolean }) {
  const [hover, setHover] = useState(0)
  return <div role="group" aria-label={label} className="flex shrink-0 select-none" onMouseLeave={() => setHover(0)}>
    {[1,2,3,4,5].map(n => <button type="button" key={n} aria-label={label + " " + n + " 星"} aria-pressed={value === n}
      className={"grid place-items-center rounded-lg hover:bg-primary-tint " + (large ? "size-11 min-[370px]:size-12 sm:size-14" : "size-11")}
      onMouseEnter={() => setHover(n)} onClick={() => { change(n); setHover(0) }}>
      <Star strokeWidth={1.6} className={(large ? "size-9 sm:size-10" : "size-7") +
        (n <= (hover || value) ? " fill-primary text-primary" : " text-muted-foreground/50")} />
    </button>)}
  </div>
}

export function RatingForm({ id }: { id: string }) {
  const { user, loading } = useAuth()
  return <RatingEditor key={id + (user?.id ?? "guest")} id={id} viewer={user?.id} loading={loading} />
}

function RatingEditor({ id, viewer, loading }: { id: string; viewer?: string; loading: boolean }) {
  const path = "/company/" + id
  const endpoint = "/api/companies/" + id + "/ratings"
  const client = useQueryClient()
  const key = ["company-rating", id, viewer]
  const query = useQuery<Data>({
    queryKey: key, enabled: !loading, staleTime: 0,
    queryFn: async () => {
      const response = await fetch(endpoint, { cache: "no-store" })
      if (!response.ok) throw new Error()
      return response.json()
    },
  })
  const draft = "rating-before-login:" + id
  const [input, setInput] = useState<Rating | null>(() => {
    if (!viewer || typeof window === "undefined") return null
    try {
      const value = JSON.parse(sessionStorage.getItem(draft) || "null")
      if (value?.expires > Date.now() && value.input?.dimensions) return value.input as Rating
    } catch { /* Storage may be disabled. */ }
    return null
  })
  useEffect(() => {
    if (viewer) try { sessionStorage.removeItem(draft) } catch { /* optional */ }
  }, [viewer, draft])
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState("")
  const router = useRouter()
  if (query.isPending) return <p role="status" className="py-8">正在读取评分…</p>
  if (!query.data) return <button className="py-6 text-primary" onClick={() => void query.refetch()}>暂时无法读取评分，点击重试</button>
  const { mine, summary } = query.data
  const form = input ?? mine ?? { stars: 0, role: "", dimensions: { pay_worth: 0, growth: 0, leader: 0, overtime_truth: 0, promise_delivery: 0 } }
  const completed = dimensions.filter(k => form.dimensions[k]).length
  const login = withNext("/login", path + "/ratings")
  function saveDraft() {
    if (!input) return
    try { sessionStorage.setItem(draft, JSON.stringify({ input, expires: Date.now() + 900_000 })) } catch { /* optional */ }
  }
  async function submit() {
    if (busy) return
    if (!form.stars || !form.role || completed < dimensions.length) return setError("请选择身份、总体评分和全部五项评分")
    setError("")
    setBusy(true)
    try {
      const response = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) })
      if (response.status === 401) {
        saveDraft()
        return router.push(login)
      }
      const result = await response.json()
      if (!response.ok) return setError(response.status === 429 ? "操作频繁，请稍后再试" : result.error)
      client.setQueryData(key, result)
      for (const name of ["company-directory", "companies", "company-leaderboard"]) void client.invalidateQueries({ queryKey: [name] })
      setSaved(true)
      setInput(null)
      router.refresh()
    } catch { setError("提交失败，请检查网络后重试") } finally { setBusy(false) }
  }
  return <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
    <section className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-8">
      {saved ? <div role="status" className="py-8 text-center">
        <CircleCheck className="mx-auto size-12 text-primary" />
        <h2 className="mt-4 text-2xl font-bold">你的打分已计入</h2>
        <p className="my-4 text-sm text-muted-foreground">你的总体评分为 {mine?.stars} 星，不会公开你的账号和任职身份。</p>
        <div className="flex flex-wrap justify-center gap-3">
          <WebButton asChild><Link href={path + "/community"}>去公司社区</Link></WebButton>
          <WebButton variant="secondary" onClick={() => setSaved(false)}>修改打分</WebButton>
        </div>
      </div> : <>
        <h2 className="text-xl font-bold">{mine ? "修改我的打分" : "给我的公司打分"}</h2>
        <div className="mt-4 flex gap-2" role="group" aria-label="你的身份">{roles.map(([role, label]) =>
          <button key={role} aria-pressed={form.role === role} onClick={() => setInput({ ...form, role })}
            className="min-h-11 flex-1 rounded-xl border border-border text-sm font-semibold aria-pressed:border-primary aria-pressed:bg-primary-tint aria-pressed:text-primary-deep">{label}</button>)}</div>
        <div className="mt-5 flex flex-col items-center rounded-xl bg-primary-tint py-5">
          <h3 className="font-semibold">总体评分</h3>
          <Stars label="总体评分" large value={form.stars} change={stars => setInput({ ...form, stars })} />
          <span className="mt-1 text-sm text-primary-deep">{["点亮星星，分享整体感受","很不满意","不太满意","一般","满意","非常满意"][form.stars]}</span>
        </div>
        <div className="mt-4 divide-y divide-border">{dimensions.map(k =>
          <div key={k} className="flex flex-wrap items-center justify-between gap-1 py-3">
            <div><h3 className="text-sm font-bold">{REVIEW_RATING_LABELS[k]}</h3>
              <p className="mt-1 text-xs text-muted-foreground">{hints[k]}</p></div>
            <Stars label={REVIEW_RATING_LABELS[k]} value={form.dimensions[k] ?? 0}
              change={value => setInput({ ...form, dimensions: { ...form.dimensions, [k]: value } })} />
          </div>)}</div>
        {error && <p role="alert" className="py-2 text-sm text-destructive-bright">{error}</p>}
        {viewer ? <WebButton disabled={busy} className="mt-3 w-full" onClick={submit}>{busy ? "提交中…" : mine ? "更新打分" : "提交打分"} · {completed}/5</WebButton> :
          <WebButton asChild className="mt-3 w-full"><Link href={login} onClick={saveDraft}>登录后打分</Link></WebButton>}
        <p className="mt-3 flex items-center gap-2 text-xs leading-5 text-muted-foreground"><ShieldCheck className="size-4 shrink-0" />仅展示汇总结果，每家公司保留你最新的一份打分。</p>
      </>}
    </section>
    <aside className="rounded-2xl border border-border bg-card p-6">
      <h2 className="mb-4 text-lg font-bold">公司评分{process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" ? " · 含示例" : ""}</h2>
      <CompanyRating prominent score={summary.stars} />
      <p className="mt-2 text-sm text-muted-foreground">{summary.count ? summary.count + " 份评分" : "还没有评分，欢迎第一个打分。"}</p>
      {summary.count > 0 && <div className="my-5 space-y-4">{dimensions.map(k => <div key={k}>
        <div className="mb-1.5 flex justify-between text-sm"><span>{REVIEW_RATING_LABELS[k]}</span><strong>{summary[k]?.toFixed(1) ?? "—"}</strong></div>
        <div className="h-2 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: (summary[k] ?? 0) * 20 + "%" }} /></div>
      </div>)}</div>}
      <p className="mt-4 text-xs leading-5 text-muted-foreground">汇总独立打分和已公开的评价。同一账号两者都有时，优先使用独立打分。</p>
      <Link className="mt-4 flex min-h-11 items-center text-sm font-semibold text-primary-deep hover:underline" href={"/submit/review?companyId=" + id}>写下详细工作经历 →</Link>
    </aside>
  </div>
}
