"use client"

import { useQuery } from "@tanstack/react-query"
import { isForumFollows } from "@sinan/shared"
import { forumFetch } from "@/components/forum/forum-client"
import { formHeaders } from "@/lib/form-owner"
import { ForumError } from "@/lib/forum"

export function changedViewer(error: unknown) {
  return error instanceof ForumError && (error.status === 401 || error.status === 409)
}

// Share membership with the forum. Public search never needs a list of follows.
export function useCompanyFollows(owner: string | undefined, names: boolean) {
  return useQuery({
    queryKey: ["forum", "follows", owner, names ? "companies" : "ids"],
    enabled: !!owner, staleTime: 30_000, gcTime: 0, retry: false, networkMode: "always",
    queryFn: async ({ signal }) => {
      const path = names ? "/api/forum/follows?include=companies" : "/api/forum/follows"
      const data = await forumFetch<unknown>(path, { signal, headers: formHeaders(owner) })
      if (!isForumFollows(data)) throw Error("关注列表格式不正确")
      if (names && data.companyIds.length && !data.companies) throw Error("暂无关注公司名称")
      return data
    },
  })
}

export function matchesCompany(company: { name: string; shortName: string | null }, term: string) {
  const normalize = (text: string) => text.trim().normalize("NFKC").toLowerCase()
  return [company.name, company.shortName ?? ""].some(value => normalize(value).includes(normalize(term)))
}
