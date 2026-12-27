"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { forumFetch } from "@/components/forum/forum-client"
import { useAuth } from "@/lib/auth-context"
import { forumCategories, type ForumPost } from "@/lib/forum"

type Preview = { posts: Pick<ForumPost, "id" | "title" | "category">[] }

export function CompanyDiscussionPreview({ companyId }: { companyId: string }) {
  const { user, loading } = useAuth()
  const forum = `/company/${encodeURIComponent(companyId)}/community`
  const query = useQuery({
    queryKey: ["forum", "company-preview", companyId, user?.id ?? null],
    enabled: !loading,
    staleTime: 0, gcTime: 0, retry: false,
    queryFn: async ({ signal }) => {
      const data = await forumFetch<Preview>(`/api/forum/posts?preview=company&companyId=${encodeURIComponent(companyId)}`, { signal })
      if (!Array.isArray(data.posts)) throw new Error("讨论数据格式有误")
      return data
    },
  })
  return <section className="border-b border-border pb-5" aria-labelledby="company-talk-heading">
    <div className="flex flex-wrap items-center justify-between gap-x-4">
      <h2 className="text-xl font-semibold" id="company-talk-heading">公司讨论</h2>
      <Link prefetch={false} className="inline-flex min-h-11 items-center text-sm font-medium text-primary-deep hover:underline" href={forum}>全部讨论 →</Link>
    </div>
    {loading || query.isPending ? <p role="status" className="py-3 text-sm text-muted-foreground">正在加载讨论…</p>
      : query.isError ? <div className="text-sm text-muted-foreground" role="status">讨论暂时无法加载。<button type="button" className="min-h-11 px-2 underline" onClick={() => void query.refetch()}>重试</button></div>
      : query.data.posts.length ? <ul className="divide-y divide-border">{query.data.posts.map(post => <li key={post.id}>
        <Link prefetch={false} className="flex min-h-12 items-center gap-3 py-2 hover:underline" href={`/community/${post.id}`}>
          <span className="shrink-0 text-xs text-muted-foreground">{forumCategories[post.category]}</span>
          <span className="min-w-0 break-words font-medium">{post.title}</span>
        </Link>
      </li>)}</ul> : <p className="py-3 text-sm text-muted-foreground">还没有公开讨论</p>}
    <Link prefetch={false} className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm font-medium hover:bg-muted" href={`${forum}?compose=1#forum-composer`}>发起讨论</Link>
  </section>
}
