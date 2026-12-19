"use client"

import { Bookmark } from "lucide-react"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { forumBody, forumFetch } from "@/components/forum/forum-client"
import { useAuth } from "@/lib/auth-context"
import { withNext } from "@/lib/navigation"

export function FollowCompany({ id, name }: { id: string; name: string }) {
  const { user, loading } = useAuth()
  const client = useQueryClient()
  const router = useRouter()
  const key = ["forum", "follows", user?.id]
  const follows = useQuery({
    queryKey: key, enabled: !!user, staleTime: 30_000,
    queryFn: () => forumFetch<{ companyIds: string[] }>("/api/forum/follows"),
  })
  const following = follows.data?.companyIds.includes(id) ?? false
  const save = useMutation({
    mutationFn: () => forumFetch("/api/forum/follows", forumBody("PUT", { companyId: id, following: !following })),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: key })
      void client.invalidateQueries({ queryKey: ["forum", "posts"] })
      toast.success(following ? "已取消关注" : "已关注，在社区查看公司动态")
    },
    onError: () => toast.error("关注未保存，请重试"),
  })
  const label = (following ? "取消关注" : "关注") + name
  return <button type="button" title={label} aria-label={label} aria-pressed={following}
    disabled={loading || (!!user && follows.isPending) || save.isPending}
    className="grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-muted aria-pressed:text-primary-deep"
    onClick={() => {
      if (!user) router.push(withNext("/login", "/companies" + window.location.search))
      else if (!follows.data) void follows.refetch()
      else save.mutate()
    }}>
    <Bookmark className={following ? "size-5 fill-current" : "size-5"} />
  </button>
}
