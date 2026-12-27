import { queryOptions } from "@tanstack/react-query"
import { filterAndSortCompanies, type DirectoryPage, type DirectorySort } from "@/lib/company-directory"

export function directoryQuery({ sort, term = "", city = "全部", ratedOnly = false, page = 1 }: {
  sort: DirectorySort; term?: string; city?: string; ratedOnly?: boolean; page?: number
}) {
  return queryOptions({
    queryKey: ["companies", "directory-page", term, city, sort, ratedOnly, page],
    queryFn: async ({ signal }): Promise<DirectoryPage> => {
      const search = new URLSearchParams({ page: String(page), sort })
      if (city !== "全部") search.set("city", city)
      if (term) search.set("q", term)
      if (ratedOnly) search.set("rated", "1")
      const response = await fetch(`/api/companies/search?${search}`, { signal })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = await response.json() as DirectoryPage
      if (!Array.isArray(data?.companies)) throw new Error("公司目录数据格式有误")
      // Legacy community search can supply the full array with no page metadata.
      if (data.total === undefined && data.cities === undefined && data.nextPage === undefined) {
        const companies = filterAndSortCompanies(data.companies, { query: term, city, sort, ratedOnly })
        const cities = [...new Set(data.companies.map(company => company.city).filter(Boolean))]
        const ratedCount = companies.filter(company => company.ratingCount || company.reviewCount).length
        return { companies, total: companies.length, ratedCount, cities, nextPage: null }
      }
      if (!Array.isArray(data.cities) || !Number.isInteger(data.total)) throw new Error("公司目录数据格式有误")
      return data
    },
    staleTime: 60_000,
    retry: false,
  })
}
