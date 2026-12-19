import type { CompanyListItem } from "./types"
import { companyRatingSampleCount } from "./company-rating-samples"

export type DirectorySort = "reviews" | "score" | "recommendation" | "recent"
export const directoryPageSize = 24
export type DirectoryPage = { companies: DirectoryCompany[]; total: number; ratedCount: number; cities: string[]; nextPage: number | null }
export function directorySort(value: string | null): DirectorySort {
  return value === "score" || value === "recommendation" || value === "recent" ? value : "reviews"
}
export type DirectoryCompany = Pick<CompanyListItem, "id" | "name" | "shortName" | "englishName" | "aliases" | "industry" | "city" | "createdAt" | "directionScore" | "recommendationRate" | "reviewCount" | "ratingSampleCount" | "employeeStars" | "ratingCount">
  & Partial<Pick<CompanyListItem, "registeredName" | "size" | "description" | "highlights">>

export function matchesCompany(company: DirectoryCompany, keyword: string) {
  return !keyword || [company.name, company.shortName, company.registeredName, company.englishName,
    company.industry, company.city, ...(company.aliases ?? [])]
    .some(value => value?.toLowerCase().includes(keyword))
}

function publicMetric(value: number | undefined, count: number | undefined, maximum: number) {
  return (count ?? 0) > 0 && typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= maximum ? value : -1
}

function comparableScore(company: DirectoryCompany) {
  if (company.employeeStars != null) return publicMetric(company.employeeStars, company.ratingCount, 5)
  const legacy = publicMetric(company.directionScore, companyRatingSampleCount(company), 10)
  return legacy < 0 ? -1 : legacy / 2
}

function dateValue(value: string) {
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export function filterAndSortCompanies<T extends DirectoryCompany>(
  companies: readonly T[],
  { query, city, sort, ratedOnly }: { query: string; city: string; sort: DirectorySort; ratedOnly: boolean },
): T[] {
  const keyword = query.trim().toLowerCase()
  const collator = new Intl.Collator("zh-CN")
  return companies.filter((company) =>
    (city === "全部" || company.city === city)
    && (!ratedOnly || (company.reviewCount ?? 0) > 0 || (company.ratingCount ?? 0) > 0)
    && matchesCompany(company, keyword)
  ).sort((a, b) => {
    const metric = sort === "score" ? comparableScore(b) - comparableScore(a)
      : sort === "recommendation" ? publicMetric(b.recommendationRate, companyRatingSampleCount(b), 100) - publicMetric(a.recommendationRate, companyRatingSampleCount(a), 100)
      : sort === "recent" ? dateValue(b.createdAt) - dateValue(a.createdAt)
      : (b.reviewCount ?? 0) - (a.reviewCount ?? 0)
    return metric || (b.ratingCount ?? 0) - (a.ratingCount ?? 0) || collator.compare(a.name, b.name) || a.id.localeCompare(b.id)
  })
}
