"use client"

import { useEffect, useRef, useState } from "react"
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/lib/auth-context"
import { CheckCircle2, Flag, X } from "lucide-react"
import { toast } from "sonner"

import { WebButton } from "@/components/ui/web-button"
import { Textarea } from "@/components/ui/textarea"
import { REPORT_REASONS, ReportAccountChanged, removeLegacyReportCache, submitReport, type ReportReasonId, type ReportResult } from "@/lib/api/reports"

type Props = { reviewId: string; compact?: boolean }

export function ReportReviewButton({ reviewId, compact }: Props) {
  const { user, loading, loggingOut, sessionUnavailable, refresh } = useAuth()
  useEffect(removeLegacyReportCache, [])
  if (loading || loggingOut) return <span className="inline-block size-11" aria-busy="true" />
  if (sessionUnavailable) return <WebButton type="button" variant="quiet" size="sm"
    onClick={() => void refresh()}>重新确认身份</WebButton>
  return <ReportEditor key={JSON.stringify([user?.id, reviewId])} reviewId={reviewId} owner={user?.id} compact={compact} />
}

function ReportEditor({ reviewId, compact, owner }: Props & { owner?: string }) {
  const client = useQueryClient()
  const { refresh } = useAuth()
  const key = ["review-report", owner ?? null, reviewId]
  const { data: reported } = useQuery<ReportResult>({ queryKey: key, queryFn: skipToken })
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<ReportReasonId | "">("")
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => {
    request.current?.abort()
    request.current = null
  }, [])

  if (reported) {
    return (
      <span role="status"
        className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-muted-foreground"
        data-testid={`report-submitted-${reviewId}`}
      >
        <CheckCircle2 aria-hidden className="size-3.5 shrink-0" />
        {reported === "submitted" ? "已举报" : owner ? "已举报，无需重复提交" : "已收到举报"}
      </span>
    )
  }

  if (!open) {
    return (
      <WebButton
        type="button"
        variant={compact ? "quiet" : "danger"}
        size="sm"
        className={compact ? "size-11 p-0 hover:text-destructive" : "rounded-[9px]"}
        data-testid={`report-button-${reviewId}`}
        onClick={() => setOpen(true)}
      >
        <Flag className="size-4" />
        {compact ? <span className="sr-only">举报</span> : "举报"}
      </WebButton>
    )
  }

  async function handleSubmit() {
    if (!reason || request.current) return
    const cache = client.getQueryCache()
    // Account changes clear this query before React unmounts the editor.
    // Even switching away and back to the same account creates a new entry.
    const entry = cache.find({ queryKey: key })
    if (!entry) return
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setError("")
    const timeout = window.setTimeout(() => controller.abort(), 12_000)
    try {
      const result = await submitReport({ reviewId, owner, reason, note, signal: controller.signal })
      if (request.current !== controller || cache.find({ queryKey: key }) !== entry) return
      setReason("")
      setNote("")
      setOpen(false)
      // Keep only the acknowledgement, never the reason, note or report ID.
      client.setQueryData(key, result)
    } catch (cause) {
      if (request.current === controller && cache.find({ queryKey: key }) === entry) {
        if (cause instanceof ReportAccountChanged) {
          // The other tab's session event may have been missed. Never offer
          // a retry carrying the previous reader's explanation.
          setReason("")
          setNote("")
          setOpen(false)
          void client.cancelQueries()
          client.clear()
          void refresh()
          toast.error("登录状态已变化，举报未提交。请重新确认。")
          return
        }
        setError(controller.signal.aborted ? "提交超时，未能确认举报结果，请重试。" :
          cause instanceof Error ? cause.message : "举报暂时无法提交，请重试。")
      }
    } finally {
      window.clearTimeout(timeout)
      if (request.current === controller) {
        request.current = null
        setPending(false)
      }
    }
  }

  return (
    <div
      className="mt-3 min-w-0 w-full rounded-2xl border border-border bg-card p-3 sm:p-4"
      data-testid={`report-form-${reviewId}`}
    >
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold text-foreground">举报这条评价</p>
        <button
          type="button"
          disabled={pending} onClick={() => setOpen(false)}
          className="grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="关闭举报"
        >
          <X className="size-4" />
        </button>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        在场优先保护匿名与事实表达。明确违规的内容会被下架,公司方无法干预。
      </p>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="举报原因">
        {REPORT_REASONS.map((option) => {
          const selected = reason === option.id
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`report-reason-${option.id}`}
              disabled={pending}
              onClick={() => { setReason(option.id); setError("") }}
              className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                selected
                  ? "border-risk bg-risk-surface text-destructive"
                  : "border-border bg-card text-foreground hover:border-risk/40"
              }`}
            >
              <span
                className={`size-3 shrink-0 rounded-full border-2 ${
                  selected ? "border-risk bg-risk" : "border-border"
                }`}
              />
              {option.label}
            </button>
          )
        })}
      </div>
      <Textarea
        className="mt-3 scroll-my-24"
        aria-label="补充说明"
        disabled={pending}
        rows={3}
        maxLength={200}
        placeholder="补充说明(选填),不超过 200 字"
        value={note}
        onChange={(event) => { setNote(event.target.value); setError("") }}
      />
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <WebButton type="button" variant="quiet" size="sm" disabled={pending} onClick={() => setOpen(false)}>
          取消
        </WebButton>
        <WebButton
          type="button"
          variant="primary"
          size="sm"
          disabled={pending || !reason}
          onClick={handleSubmit}
          data-testid={`report-submit-${reviewId}`}
        >
          {pending ? "正在提交…" : "提交举报"}
        </WebButton>
      </div>
    </div>
  )
}
