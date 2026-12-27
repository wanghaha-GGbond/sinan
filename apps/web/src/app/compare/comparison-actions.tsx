"use client"

import Link from "next/link"
import { Bookmark, BookmarkCheck, ChevronRight } from "lucide-react"
import {
  comparisonCaption, comparisonPath, comparisonSelection, hasComparisonScore,
  type ComparisonActionsProps, type ComparisonSelection,
} from "@sinan/shared/src/company-comparison"
import { useSavedComparison } from "@sinan/shared/src/use-saved-comparison"
import { forumFetch } from "@/components/forum/forum-client"
import { useAuth } from "@/lib/auth-context"
import { formHeaders } from "@/lib/form-owner"
import { withNext } from "@/lib/navigation"

const action = "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 text-[13px] font-medium text-[var(--orbit)] hover:underline"
const subdued = "min-h-11 shrink-0 text-[13px] text-muted-foreground hover:underline"

async function request(owner: string, desired?: ComparisonSelection | null) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15000)
  try {
    return await forumFetch<unknown>("/api/me/comparison", {
      method: desired === undefined ? "GET" : desired === null ? "DELETE" : "PUT",
      headers: formHeaders(owner), signal: controller.signal,
      body: desired ? JSON.stringify(desired) : undefined,
    })
  } finally {
    clearTimeout(timeout)
  }
}

type MemberProps = Pick<ComparisonActionsProps, "onOpen"> & { owner: string; current: ComparisonSelection | null }

function MemberActions({ owner, current, onOpen }: MemberProps) {
  const state = useSavedComparison(owner, current, request)
  const { saved, matches, status } = state
  if (status === "failed") return <button className={action} onClick={state.retry}>未能确认已保存的对比，重试</button>
  if (status !== "ready") return <span role="status" className="py-3">{status === "saving" ? "正在保存更改…" : "正在读取已存对比…"}</span>
  if (state.pending && saved) return <div className="flex w-full flex-wrap items-center gap-x-4" role="group" aria-label={state.confirm}>
    <p className="min-w-0 flex-auto pt-2 text-sm text-foreground [overflow-wrap:anywhere]">
      {state.confirm === "确认移除" ? "从账号中移除这组对比？" : "每个账号保留一组，替换已保存的对比？"}
      <span className="block text-xs leading-5 text-muted-foreground">{comparisonCaption(saved)}</span>
    </p>
    <button className={subdued} onClick={state.cancel}>取消</button>
    <button className={action} onClick={state.accept}>{state.confirm}</button>
  </div>

  const Mark = matches ? BookmarkCheck : Bookmark
  return <>
    {saved && !matches && <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-1 text-left hover:underline"
      aria-label={"继续对比，" + comparisonCaption(saved)}
      onClick={() => onOpen({ left: saved.left, right: saved.right, focus: saved.focus })}>
      <span className="shrink-0 text-[13px] font-medium text-foreground">继续对比</span>
      <span className="min-w-0 line-clamp-2 [overflow-wrap:anywhere]" title={comparisonCaption(saved)}>{comparisonCaption(saved, current)}</span>
      <ChevronRight aria-hidden className="hidden size-3.5 shrink-0 min-[355px]:block" />
    </button>}
    {current ? <button type="button" className={action} aria-pressed={matches} onClick={state.save}
      aria-label={matches ? "已保存，移除这组对比" : "保存对比"}>
      <Mark aria-hidden className="size-4" />{state.action}
    </button> : saved && <button type="button" className={subdued} onClick={state.remove}>移除</button>}
  </>
}

export function ComparisonActions(props: ComparisonActionsProps) {
  const { user, loading, sessionUnavailable, loggingOut, refresh } = useAuth()
  const current = comparisonSelection(props)
  const demo = process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" && (hasComparisonScore(props.left) || hasComparisonScore(props.right))
  return <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
    {demo && <span className="py-2">含示例评分</span>}
    <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-x-3 empty:hidden">
      {!loading && !loggingOut && (sessionUnavailable
        ? <button onClick={() => void refresh()} className={action}>重新核验账号</button>
        : user ? <MemberActions key={user.id} owner={user.id} current={current} onOpen={props.onOpen} />
        : current && <Link href={withNext("/login", comparisonPath(current))} className={action} prefetch={false}>
          <Bookmark aria-hidden className="size-4" />登录后保存对比
        </Link>)}
    </div>
  </div>
}
