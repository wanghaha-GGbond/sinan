"use client"
import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import type { DirectoryCompany } from "@/lib/company-directory"

export type ForumCompany = Pick<DirectoryCompany, "id" | "name" | "shortName" | "city">

export function useForumCompanies(input: string, enabled: boolean, id?: string) {
  const [q, setQuery] = useState("")
  const term = input.trim()
  useEffect(() => {
    if (term === q) return
    const timer = setTimeout(() => setQuery(term), 220)
    return () => clearTimeout(timer)
  }, [term, q])
  const query = useQuery({
    queryKey: ["companies", "forum-picker", q, id],
    enabled: enabled && q === term, staleTime: 60_000, retry: false,
    queryFn: async ({ signal }): Promise<ForumCompany[]> => {
      const params = new URLSearchParams({ picker: "1" })
      if (id) params.set("id", id)
      if (q) params.set("q", q)
      const response = await fetch("/api/companies/search?" + params, { signal })
      if (!response.ok) throw new Error("公司暂时加载失败")
      const result = await response.json()
      if (!Array.isArray(result.companies)) throw new Error("未找到公司列表")
      return result.companies
    },
  })
  return { ...query, data: term === q ? query.data : undefined, waiting: term !== q || query.isFetching }
}
