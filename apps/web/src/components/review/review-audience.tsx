"use client"

import { Fragment, useEffect, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth-context"

// The first page, related links and usefulness flags are rendered on the
// server for one reader. Clearing the client query cache cannot update them.
export function ReviewAudience({ viewerId, children }: {
  viewerId?: string | null
  children: ReactNode
}) {
  const { user, loading, sessionUnavailable } = useAuth()
  const router = useRouter()
  const current = user?.id ?? null
  // Only the offline fixtures have no server-side viewer.
  const changed = viewerId !== undefined && viewerId !== current
  useEffect(() => {
    if (changed && !loading && !sessionUnavailable) router.refresh()
  }, [changed, loading, sessionUnavailable, current, router])

  if (changed || (viewerId && (loading || sessionUnavailable))) {
    return (
      <div role="status" className="mx-auto max-w-page px-4 py-8 text-sm text-muted-foreground">
        {sessionUnavailable ? "暂时无法确认登录状态。" : "正在更新可查看的评价…"}
        {!loading && (
          <button type="button" className="ml-2 min-h-11 underline" onClick={() => window.location.reload()}>
            重新加载
          </button>
        )}
      </div>
    )
  }
  return <Fragment key={current ?? "guest"}>{children}</Fragment>
}
