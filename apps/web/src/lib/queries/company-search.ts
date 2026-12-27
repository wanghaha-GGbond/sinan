"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"

import { searchCompanies } from "@/lib/api/companies"
import type { DirectoryCompany } from "@/lib/company-directory"
import type { CompanyListItem } from "@/lib/types"
import { directoryQuery } from "./directory-query"

export type CompanySearchParams = {
  q?: string
  city?: string
  industry?: string
}

function normalizeParams(params: CompanySearchParams = {}) {
  return {
    q: params.q?.trim() ?? "",
    city: params.city?.trim() ?? "",
    industry: params.industry?.trim() ?? "",
  }
}

export function companySearchQueryKey(params: CompanySearchParams = {}) {
  const normalized = normalizeParams(params)
  return ["companies", "search", normalized.q, normalized.city, normalized.industry] as const
}

async function fetchCompanySearch(params: CompanySearchParams): Promise<CompanyListItem[]> {
  const result = await searchCompanies(params)
  if (result.error) throw new Error(result.error)
  return result.data?.companies ?? []
}

export const companySearchOptions = (params: CompanySearchParams = {}) => ({
  queryKey: companySearchQueryKey(params),
  queryFn: () => fetchCompanySearch(normalizeParams(params)),
  staleTime: 60_000,
  gcTime: 10 * 60_000,
  // Keep the previous result visible while a new search is in flight.
  placeholderData: (previousData: CompanyListItem[] | undefined) => previousData,
})

export function useCompanySearch(params: CompanySearchParams = {}, enabled = true) {
  return useQuery({
    ...companySearchOptions(params),
    enabled,
  })
}

const catalogKey = ["companies", "catalog"] as const
const catalogFreshMs = 60_000

export function useCompanySuggestions() {
  const client = useQueryClient()
  return useQuery({
    queryKey: ["companies", "suggestions"],
    queryFn: async () => {
      const first = client.getQueryState(directoryQuery({ sort: "reviews" }).queryKey)
      const catalog = client.getQueryState<DirectoryCompany[]>(catalogKey)
      // Only unfiltered, recently loaded rows are suitable for suggestions.
      const fresh = <T,>(state?: { data?: T; isInvalidated: boolean; dataUpdatedAt: number }) =>
        state && !state.isInvalidated && Date.now() - state.dataUpdatedAt < catalogFreshMs ? state.data : undefined
      const rows = fresh(first)?.companies ?? fresh(catalog) ?? (await client.fetchQuery(companySearchOptions())) ?? []
      return [...new Set(rows.slice(0, 50).map(row => row.shortName || row.name).filter(Boolean))].slice(0, 6)
    },
    staleTime: catalogFreshMs,
  })
}

export function useCompanyCatalog(enabled = true) {
  return useQuery({
    queryKey: catalogKey,
    enabled,
    queryFn: async ({ signal }): Promise<DirectoryCompany[]> => {
      const response = await fetch("/api/companies/search?catalog=1", { signal })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return (await response.json()).companies
    },
    staleTime: catalogFreshMs,
    gcTime: 10 * 60_000,
  })
}
