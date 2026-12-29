"use client"

import { useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { WebButton } from "@/components/ui/web-button"
import { formHeaders } from "@/lib/form-owner"

const endpoint = "/api/moderation/review-discussions"
const reasons: Record<string, string> = { privacy: "泄露隐私", attack: "人身攻击", spam: "垃圾信息", other: "其他" }
const decisions = { privacy: "泄露隐私", personal_attack: "人身攻击", spam: "垃圾信息", off_topic: "偏离主题", duplicate: "重复内容" }

type Comment = {
  id: string
  companyName: string
  type: "question" | "supplement"
  status: "pending_review" | "visible" | "limited_visible"
  content: string | null
  reportId: string | null
  reasons: string[] | null
}

export function DiscussionQueue({ owner }: { owner: string }) {
  const [pending, setPending] = useState("")
  const [error, setError] = useState<{ id: string; message: string }>()
  const [notice, setNotice] = useState("")
  const lock = useRef(false)
  const { data, isFetching, isError, refetch } = useQuery<Comment[]>({
    queryKey: ["moderation", "review-discussions", owner],
    queryFn: async ({ signal }) => {
      const response = await fetch(endpoint, { headers: formHeaders(owner), signal, cache: "no-store" })
      const result = await response.json()
      if (!response.ok || !Array.isArray(result?.discussions)) throw new Error("队列读取失败")
      return result.discussions
    },
    retry: false, gcTime: 0, refetchOnWindowFocus: false,
  })

  async function decide(row: Comment, keep: boolean, reason: string) {
    if (lock.current || isFetching) return
    if (!keep && !reason) {
      setError({ id: row.id, message: "请先选择处理原因" })
      return
    }
    lock.current = true
    setPending(row.id)
    setNotice("")
    setError(undefined)
    const status = row.reportId ? (keep ? row.status : "hidden") : (keep ? "visible" : "rejected")
    try {
      const response = await fetch(endpoint + "/" + row.id, {
        method: "PATCH", headers: formHeaders(owner),
        body: JSON.stringify({ status, reason: keep ? "none" : reason, expectedStatus: row.status, reportId: row.reportId ?? undefined }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || result?.discussion?.id !== row.id || result.discussion.status !== status || result.error) {
        throw new Error("未能确认处理结果，请刷新核对")
      }
      setNotice(row.companyName + "的评论已处理")
      await refetch()
    } catch {
      setError({ id: row.id, message: "未能确认处理结果，请刷新核对" })
    } finally {
      setPending("")
      lock.current = false
    }
  }

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <header className="flex items-center justify-between gap-3 border-b pb-5">
        <h1 className="text-2xl font-semibold">长评评论审核</h1>
        <WebButton type="button" variant="secondary" disabled={!!pending || isFetching}
          onClick={() => { setError(undefined); setNotice(""); void refetch() }}>刷新队列</WebButton>
      </header>
      {notice && <p role="status" className="mt-3 text-sm text-primary">{notice}</p>}
      {isError ? <p role="alert" className="py-6 text-destructive">队列读取失败，请刷新页面再试。</p>
        : !data ? <p role="status" className="py-6">正在读取评论…</p>
        : !data.length ? <p className="py-6 text-muted-foreground">暂无待审评论或举报</p>
        : data.map(row => (
          <article key={row.reportId ?? row.id} className="border-b py-5" aria-busy={pending === row.id}>
            <h2 className="break-words font-semibold">{row.companyName} · {row.type === "question" ? "提问" : "补充"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {row.reportId ? "被举报 · " + row.reasons?.map(r => reasons[r] ?? "其他").join("、") : "待审核"}
            </p>
            <p className="my-3 whitespace-pre-wrap break-words">{row.content || "无可显示内容"}</p>
            <form className="flex flex-wrap items-center gap-2" onSubmit={event => {
              event.preventDefault()
              const keep = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value")
              if (keep !== "keep" && keep !== "remove") return
              void decide(row, keep === "keep", String(new FormData(event.currentTarget).get("reason") ?? ""))
            }}>
              <select aria-label="处理原因" name="reason" defaultValue="" className="h-11 rounded-lg border bg-background px-3 text-sm">
                <option value="">选择处理原因</option>
                {Object.entries(decisions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
              <WebButton type="submit" value="remove" variant="danger" disabled={!!pending || isFetching}>
                {row.reportId ? "隐藏评论" : "拒绝发布"}
              </WebButton>
              <WebButton type="submit" value="keep" disabled={!!pending || isFetching || !row.content}>
                {row.reportId ? "保留评论" : "通过发布"}
              </WebButton>
            </form>
            {error?.id === row.id && <p className="mt-2 text-sm text-destructive" role="alert">{error.message}</p>}
          </article>
        ))}
    </section>
  )
}
