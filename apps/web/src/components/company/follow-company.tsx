"use client"

import { Bookmark, RefreshCw } from "lucide-react"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { isFollowReceipt } from "@sinan/shared"
import { toast } from "sonner"
import { forumBody, forumFetch } from "@/components/forum/forum-client"
import { useAuth } from "@/lib/auth-context"
import { withNext } from "@/lib/navigation"
import { changedViewer, useCompanyFollows } from "./company-follows"

const button = "grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted aria-pressed:text-primary-deep disabled:opacity-60"

export function FollowCompany({ id, name }: { id: string; name: string }) {
  const { user, loading, sessionUnavailable, refresh } = useAuth()
  const client = useQueryClient()
  const router = useRouter()
  const follows = useCompanyFollows(!loading && !sessionUnavailable ? user?.id : undefined, false)
  if (sessionUnavailable || (user && follows.isError)) {
    const recheck = sessionUnavailable || changedViewer(follows.error)
    const label = recheck ? "重新核验账号" : "重试加载关注列表"
    return <button type="button" title={label} aria-label={label + "，" + name} className={button}
      disabled={loading || follows.isFetching} onClick={() => {
        if (recheck) { client.clear(); void refresh() }
        else void follows.refetch()
      }}><RefreshCw aria-hidden className="size-4" /></button>
  }
  if (loading || !user || !follows.isSuccess) {
    const label = "关注" + name
    return <button type="button" title={label} aria-label={label} disabled={loading || !!user} className={button}
      onClick={() => router.push(withNext("/login", (window.location.pathname.endsWith("/search") ? "/search" : "/companies") + window.location.search))}>
      <Bookmark aria-hidden className="size-5" />
    </button>
  }
  return <CompanyBookmark key={user.id} owner={user.id} id={id} name={name} following={follows.data.companyIds.includes(id)} />
}

export function CompanyBookmark({ owner, id, name, following }: { owner: string; id: string; name: string; following: boolean }) {
  const client = useQueryClient()
  const { refresh } = useAuth()
  const mutationKey = ["forum-follow", owner, id]
  const save = useMutation({
    mutationKey, retry: false, gcTime: 0, networkMode: "always",
    mutationFn: async (next: boolean) => {
      const receipt = await forumFetch<unknown>("/api/forum/follows", forumBody("PUT", { companyId: id, following: next }, owner))
      if (!isFollowReceipt(receipt, id, next)) throw Error("未能确认关注结果")
    },
    onSuccess: async () => {
      await Promise.all(["follows", "posts"].map(key => client.invalidateQueries({ queryKey: ["forum", key, owner] })))
    },
  })
  const label = (following ? "取消关注" : "关注") + name
  return <button type="button" title={label} aria-label={label} aria-pressed={following}
    disabled={save.isPending} className={button}
    onClick={() => {
      if (client.isMutating({ mutationKey })) return
      // Observer callbacks do not run once this account's control unmounts.
      save.mutate(!following, {
        onSuccess: (_, next) => toast.success(next ? "已关注，在社区查看公司动态" : "已取消关注"),
        onError: error => {
          if (changedViewer(error)) {
            client.clear()
            void refresh()
            toast.error("登录状态已变化，请重新确认关注")
          } else toast.error("关注未保存，请重试")
        },
      })
    }}>
    <Bookmark aria-hidden className={following ? "size-5 fill-current" : "size-5"} />
  </button>
}
