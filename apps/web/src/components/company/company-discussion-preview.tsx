"use client"

import Link from "next/link"
import { z } from "zod"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { forumFetch } from "@/components/forum/forum-client"
import { useAuth } from "@/lib/auth-context"
import { forumCategories, forumCategorySchema } from "@/lib/forum"
import { rememberPost, useReadingReturn } from "@/components/forum/forum-reading"
import { threadHref } from "@/components/forum/forum-path"

const previewSchema = z.object({
  posts: z.array(z.object({
    id: z.uuid(), category: forumCategorySchema, title: z.string().trim().min(1).max(100),
  })).max(3),
}).refine(({ posts }) => new Set(posts.map(post => post.id)).size === posts.length)

export function CompanyDiscussionPreview({ companyId }: { companyId: string }) {
  const { user, loading } = useAuth()
  const client = useQueryClient()
  const company = `/company/${encodeURIComponent(companyId)}`
  const forum = `${company}/community`
  const query = useQuery({
    queryKey: ["forum", "company-preview", companyId, user?.id ?? null],
    enabled: !loading,
    staleTime: 0, gcTime: 0, retry: false,
    queryFn: async ({ signal }) => {
      const data = await forumFetch<unknown>(`/api/forum/posts?preview=company&companyId=${encodeURIComponent(companyId)}`, { signal })
      return previewSchema.parse(data)
    },
  })
  useReadingReturn(company, user?.id, !loading, query)
  return <section className="border-b border-border pb-4" aria-labelledby="company-talk-heading">
    <div className="flex flex-wrap items-center justify-between gap-x-4">
      <h2 className="text-lg font-bold" id="company-talk-heading">公司讨论</h2>
      <Link prefetch={false} className="inline-flex min-h-11 items-center text-sm font-medium text-primary-deep hover:underline" href={forum}>全部讨论 →</Link>
    </div>
    {loading || query.isPending ? <p role="status" className="py-3 text-sm text-muted-foreground">正在加载讨论…</p>
      : query.isError ? <div className="text-sm text-muted-foreground" role="status">讨论暂时无法加载。<button type="button" className="min-h-11 px-2 underline" onClick={() => void query.refetch()}>重试</button></div>
      : query.data.posts.length ? <ul className="divide-y divide-border">{query.data.posts.map(post => <li key={post.id}>
        <Link prefetch={false} id={`forum-post-${post.id}`} className="group block min-h-12 py-2" href={threadHref(post.id, company)}
          onNavigate={() => rememberPost(client, user?.id, post.id, threadHref(post.id, company), 1, false)}>
          <span className="block text-xs text-muted-foreground">{forumCategories[post.category]}</span>
          <span className="mt-1 block text-base font-medium leading-6 [word-break:normal] [overflow-wrap:anywhere] [text-wrap:pretty] group-hover:underline">{post.title}</span>
        </Link>
      </li>)}</ul> : <p className="py-3 text-sm text-muted-foreground">还没有公开讨论</p>}
    <Link prefetch={false} className="mt-2 inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm font-medium hover:bg-muted" href={`${forum}?compose=1#forum-composer`}>发起讨论</Link>
  </section>
}
