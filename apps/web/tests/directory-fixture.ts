import type { Route } from "@playwright/test"
import { directoryPageSize, directorySort, filterAndSortCompanies, type DirectoryCompany } from "../src/lib/company-directory"

/** Browser fixtures implement both response contracts; SQL is tested separately. */
export function fulfillCompanySearch(route: Route, response: NonNullable<Parameters<Route["fulfill"]>[0]>) {
  const params = new URL(route.request().url()).searchParams
  if (!params.has("page") || !Array.isArray(response.json?.companies)) return route.fulfill(response)
  const companies = response.json.companies as DirectoryCompany[]
  const rows = filterAndSortCompanies(companies, { query: params.get("q") || "", city: params.get("city") || "全部",
    sort: directorySort(params.get("sort")), ratedOnly: params.get("rated") === "1" })
  const page = Number(params.get("page")), start = (page - 1) * directoryPageSize
  return route.fulfill({ json: { companies: rows.slice(start, start + directoryPageSize), total: rows.length,
    ratedCount: rows.filter(c => (c.reviewCount ?? 0) > 0).length, cities: [...new Set(companies.map(c => c.city))],
    nextPage: start + directoryPageSize < rows.length ? page + 1 : null } })
}
