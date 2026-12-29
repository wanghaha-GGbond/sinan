"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Loader2, RefreshCw, X } from "lucide-react"

import { WebButton } from "@/components/ui/web-button"
import { Textarea } from "@/components/ui/textarea"
import { formHeaders } from "@/lib/form-owner"

const reports: Record<string, string> = { privacy: "涉及隐私", attack: "人身攻击", spam: "垃圾信息", other: "其他" }
const outcomes = { kept: "已兑现", partial: "部分兑现", broken: "未兑现" }
const evidence: Record<string, string> = {
  offer: "录用通知", email: "邮件", chat: "聊天记录", policy: "制度文件", other: "其他",
}

type RecordItem = {
  id: string
  reportId: string | null
  reportReasons: string[] | null
  companyName: string
  promiseCategory: string
  promiseText: string
  promiseDate: string
  outcomeText: string
  outcomeStatus: keyof typeof outcomes
  evidenceType: string
}

export function PromiseRecordQueue({ owner }: { owner: string }) {
  const [rows, setRows] = useState<RecordItem[]>([])
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [reasonById, setReasonById] = useState<Record<string, string>>({})
  const [loadError, setLoadError] = useState("")
  const [error, setError] = useState<{ id: string; message: string }>()
  const [notice, setNotice] = useState("")
  const [pending, setPending] = useState<{ id: string; action: string }>()
  const locked = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fetch("/api/moderation/promise-records", { headers: formHeaders(owner), signal, cache: "no-store" })
      .then(async (response) => {
        const result = await response.json().catch(() => null)
        if (!response.ok || !Array.isArray(result?.records)) {
          throw new Error(result?.error ?? "审核队列加载失败，请重试")
        }
        if (signal.aborted) return
        const records: RecordItem[] = result.records
        setRows(records)
        // Keep unsent notes only for records that remain in this queue.
        setReasonById(current => Object.fromEntries(records.map(r => [r.id, current[r.id] ?? ""])))
      })
      .catch((loadError: unknown) => {
        if (!signal.aborted) setLoadError(loadError instanceof Error ? loadError.message : "加载失败")
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [owner, refresh])

  function reload() {
    if (locked.current || loading) return
    setLoading(true)
    setLoadError("")
    setError(undefined)
    setNotice("")
    setRefresh(value => value + 1)
  }

  async function act(record: RecordItem, action: "approve" | "reject") {
    if (locked.current || loading) return
    setNotice("")
    const operation = record.reportId ? (action === "approve" ? "dismiss" : "hide") : action
    const reportId = record.reportId ?? undefined
    const reason = action === "reject" ? reasonById[record.id]?.trim() : undefined
    if (action === "reject" && !reason) {
      setError({ id: record.id, message: "请填写处理原因" })
      return
    }
    locked.current = true
    setPending({ id: record.id, action })
    setError(undefined)
    try {
      const response = await fetch(`/api/moderation/promise-records/${record.id}`, {
        method: "PATCH", headers: formHeaders(owner), body: JSON.stringify({ action: operation, reason, reportId }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error ?? "操作失败，请刷新队列确认")
      const expected = action === "approve" ? "visible" : record.reportId ? "hidden" : "rejected"
      if (result?.id !== record.id || result.status !== expected || result.reportId !== reportId || result.error) {
        throw new Error("未能确认审核结果，请刷新队列核对")
      }
      setRows(current => current.filter(item => item.id !== record.id))
      setReasonById(current => {
        const next = { ...current }
        delete next[record.id]
        return next
      })
      const message = { approve: "已通过", reject: "已拒绝", dismiss: "维持公开", hide: "已隐藏" }
      setNotice(`${record.companyName}的${record.promiseCategory}记录${message[operation]}`)
    } catch (err) {
      setError({ id: record.id, message: err instanceof TypeError ? "网络异常，请刷新队列确认结果" : err instanceof Error ? err.message : "操作失败" })
    } finally {
      locked.current = false
      setPending(undefined)
    }
  }

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <header className="border-b border-border pb-5">
        <p className="text-sm font-semibold text-primary">高风险内容审核</p>
        <div className="mt-2 flex items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">承诺记录队列</h1>
          <WebButton type="button" size="sm" variant="secondary" disabled={loading || !!pending} onClick={reload}>
            <RefreshCw className="size-4" aria-hidden />刷新队列
          </WebButton>
        </div>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          兑现情况由提交人自述。凭证说明仅保留摘要，无法查看说明原文或凭证原件。请核对公开内容是否包含个人信息，审核通过不代表已核验凭证。
        </p>
      </header>
      {notice ? <p role="status" className="mt-4 text-sm text-primary">{notice}</p> : null}
      {loading ? (
        <div role="status" className="flex min-h-48 items-center justify-center gap-2 text-sm">
          <Loader2 className="size-5 animate-spin" aria-hidden />正在加载审核队列
        </div>
      ) : loadError ? (
        <p role="alert" className="mt-4 text-sm text-destructive">{loadError}</p>
      ) : rows.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted-foreground">当前批次已处理完，刷新队列查看新记录。</p>
      ) : (
        <div className="divide-y divide-border">
          {rows.map(record => (
            <article key={record.id} aria-busy={pending?.id === record.id} className="grid gap-5 py-6 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="min-w-0 break-words">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold">{record.companyName}</h2>
                  <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium">{outcomes[record.outcomeStatus]}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {record.reportId ? "被举报 · " + record.reportReasons?.map(key => reports[key] ?? "其他").join("、") : "待审核"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {record.promiseCategory} · {record.promiseDate} · {evidence[record.evidenceType] ?? "其他"}
                </p>
                <p className="mt-3 text-sm leading-6"><strong>承诺：</strong>{record.promiseText}</p>
                <p className="mt-2 text-sm leading-6"><strong>结果：</strong>{record.outcomeText}</p>
              </div>
              <div className="space-y-3">
                <Textarea
                  aria-label={`${record.companyName}的处理原因`}
                  value={reasonById[record.id] ?? ""}
                  onChange={(event) => {
                    const value = event.target.value
                    setReasonById(current => ({ ...current, [record.id]: value }))
                  }}
                  disabled={pending?.id === record.id}
                  maxLength={500}
                  placeholder="拒绝或隐藏的原因，限 500 字，请勿填写个人信息"
                  className="min-h-20"
                />
                {error?.id === record.id ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : null}
                <div className="grid grid-cols-2 gap-2">
                  <WebButton type="button" variant="secondary" disabled={!!pending} onClick={() => void act(record, "reject")}>
                    {pending?.id === record.id && pending.action === "reject" ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />}{record.reportId ? "隐藏记录" : "拒绝"}
                  </WebButton>
                  <WebButton type="button" disabled={!!pending} onClick={() => void act(record, "approve")}>
                    {pending?.id === record.id && pending.action === "approve" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}{record.reportId ? "维持公开" : "通过"}
                  </WebButton>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
