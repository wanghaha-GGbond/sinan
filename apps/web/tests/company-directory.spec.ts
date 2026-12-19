import { expect, test } from "@playwright/test"
import { filterAndSortCompanies } from "../src/lib/company-directory"

const company = (id: string, reviewCount: number, score: number, createdAt = "2026-10-01") => ({
  id, name: id, shortName: null, englishName: "North Star", aliases: ["北星"], city: "杭州", industry: "科技", createdAt,
  reviewCount, directionScore: score, recommendationRate: score * 10,
})
const filters = { query: "", city: "全部", sort: "reviews" as const, ratedOnly: false }

test("directory never ranks nonexistent scores over real zero scores or mutates cached data", () => {
  const companies = [company("empty", 0, 10), company("rated", 1, 0)]
  for (const sort of ["score", "recommendation"] as const) expect(filterAndSortCompanies(companies, { ...filters, sort }).map(c => c.id)).toEqual(["rated", "empty"])
  expect(companies.map(c => c.id)).toEqual(["empty", "rated"])
  expect(filterAndSortCompanies(companies, { ...filters, ratedOnly: true }).map(c => c.id)).toEqual(["rated"])
})

test("directory absorbs PR5 recency and filters while preserving deterministic ties", () => {
  const companies = [company("b", 0, 0, "invalid"), company("a", 0, 0, "2026-10-31")]
  expect(filterAndSortCompanies(companies, { ...filters, sort: "recent" }).map(c => c.id)).toEqual(["a", "b"])
  expect(filterAndSortCompanies(companies, filters).map(c => c.id)).toEqual(["a", "b"])
  for (const query of [" north STAR ", "北星"]) expect(filterAndSortCompanies(companies, { ...filters, query })).toHaveLength(2)
  expect(filterAndSortCompanies(companies, { ...filters, city: "北京" })).toEqual([])
})

test("unattributed review history is not mistaken for a zero-valued independent rating", () => {
  const companies = [{ ...company("history", 8, 10), ratingSampleCount: 0 }, { ...company("rated", 1, 0), ratingSampleCount: 1 }]
  for (const sort of ["score", "recommendation"] as const) expect(filterAndSortCompanies(companies, { ...filters, sort }).map(c => c.id)).toEqual(["rated", "history"])
  expect(filterAndSortCompanies(companies, filters).map(c => c.id)).toEqual(["history", "rated"])
})

test("company search reaches the full directory by legal name, code or brand", () => {
  const target = { ...company("顺丰控股", 0, 0), registeredName: "顺丰控股股份有限公司", aliases: ["顺丰速运", "002352", "SF Express"] }
  const catalog = [...Array.from({ length: 70 }, (_, i) => company(String(i), 1, 6)), target]
  for (const query of ["顺丰控股股份有限公司", "顺丰速运", "002352", "sf express"]) {
    expect(filterAndSortCompanies(catalog, { ...filters, query })).toEqual([target])
  }
})

test("independent stars participate in filters and compare on the same scale as long reviews", () => {
  const vote = { ...company("quick", 0, 0), employeeStars: 4.5, ratingCount: 1 }
  const review = company("long", 1, 8)
  const rows = filterAndSortCompanies([review, vote], { ...filters, ratedOnly: true, sort: "score" })
  expect(rows).toEqual([vote, review])
})

test("renaming a company never changes the order of tied directory entries", () => {
  const entries = ["b", "a", "c", "d"].map((id, i) => ({ ...company(id, 0, 0), name: ["*ST南", "智造", "*ST北", "安信"][i] }))
  const renamed = entries.map((row, i) => ({ ...row, name: String(i) })).reverse()
  for (const sort of ["reviews", "score", "recommendation", "recent"] as const) {
    const ids = (rows: typeof entries) => filterAndSortCompanies(rows, { ...filters, sort }).map(row => row.id)
    expect(ids(entries)).toEqual(ids(renamed))
    expect(ids(entries)).toEqual(["a", "b", "c", "d"])
  }
})
