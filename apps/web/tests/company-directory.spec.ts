import { expect, test } from "@playwright/test"
import { directoryPageSize, directorySort, filterAndSortCompanies } from "../src/lib/company-directory"
import companyDetails from "../src/lib/server/directory/existing.json"
import directory from "../src/data/directory-logos.json"
import sources from "../src/data/company-logo-sources.json"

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

const featured = { ...filters, sort: "featured" as const }
const employers = [
  ...sources,
  ...Object.entries(directory).map(([id, { name }]) => ({ id, name })),
].map(({ id, name }) => ({ ...company(id, 0, 0), name }))

test("featured is opt-in and mixes reviewed employers before pagination without promoting every logo", () => {
  expect(directorySort(null)).toBe("reviews")
  expect(directorySort("other")).toBe("reviews")
  expect(directorySort("featured")).toBe("featured")
  const rows = filterAndSortCompanies([...employers].reverse(), featured)
  const first = rows.slice(0, directoryPageSize).map(row => row.name)
  expect(first).toEqual(expect.arrayContaining(["腾讯", "华为", "格力电器", "理想汽车", "招商银行", "苹果", "瑞幸咖啡"]))
  expect(rows.slice(0, directoryPageSize * 2).some(row => /^(中铁|中建|中国铁路)/.test(row.name))).toBe(false)
  expect(rows).toHaveLength(employers.length)
  expect(rows).toEqual(filterAndSortCompanies(employers, featured))
})

test("only the exact reviewed identity is featured, and exact searches beat popularity", () => {
  const verified = employers.find(row => row.name === "华为")!
  const wrongId = { ...company("copy", 1, 9), name: "腾讯" }
  const wrongName = { ...company("10000000-0000-4000-8000-000000000002", 2, 9), name: "其他公司", shortName: "腾讯" }
  const companies = [wrongId, wrongName, verified]
  expect(filterAndSortCompanies(companies, featured)).toEqual([verified, wrongName, wrongId])
  expect(filterAndSortCompanies(companies, filters)).toEqual([wrongName, wrongId, verified])
  const target = { ...company("target", 0, 0), name: "海星", shortName: "星辰", registeredName: "海星股份",
    englishName: "Star", aliases: ["北辰", "002352"] }
  for (const query of ["海星", "星辰", "海星股份", " star ", "北辰", "002352"]) {
    const partial = { ...verified, reviewCount: 50, aliases: [query.trim() + "集团"] }
    expect(filterAndSortCompanies([partial, target], { ...featured, query })).toEqual([target, partial])
  }
})

test("active employers can overtake empty featured entries without inflating any public count", () => {
  const active = new Set(["字节跳动", "腾讯", "阿里巴巴", "京东", "拼多多", "华为", "大疆创新", "小米", "小红书", "美团", "哔哩哔哩", "网易"])
  const challenger = company("challenger", 3, 6)
  const rows = employers.map(row => ({ ...row, ratingCount: active.has(row.name) ? 1 : 0 }))
  const results = filterAndSortCompanies([challenger, ...rows], featured)
  expect(new Set(results.slice(0, 12).map(row => row.name))).toEqual(active)
  expect(results[12]).toBe(challenger)
  expect(results[13]).toMatchObject({ ratingCount: 0, reviewCount: 0 })
})

test("featured filters by region and activity, then uses review and rating volume without double-counting", () => {
  const vote = { ...company("quick", 0, 0), ratingCount: 3 }
  const reviews = { ...company("long", 2, 10), ratingSampleCount: 2 }
  const both = { ...company("both", 1, 2), ratingCount: 3 }
  const other = { ...company("elsewhere", 200, 10), city: "北京" }
  const empty = company("empty", 0, 0)
  const rows = [empty, other, reviews, vote, both]
  expect(filterAndSortCompanies(rows, { ...featured, city: "杭州", ratedOnly: true })).toEqual([both, vote, reviews])
  expect(filterAndSortCompanies(rows, { ...featured, city: "" })).toEqual([other, both, vote, reviews, empty])
})

test("featured breaks sequential stock-code ties consistently across pages without relying on names", () => {
  const imported = Array.from({ length: 96 }, (_, index) => {
    const id = "20000000-0000-4000-8000-" + String(1000000 + index).padStart(12, "0")
    return { ...company(id, 0, 0), name: index < 48 ? "*ST" + index : "中铁" + index }
  })
  const sorted = filterAndSortCompanies(imported, featured)
  const renamed = imported.map(row => ({ ...row, name: "改名" })).reverse()
  expect(sorted.map(row => row.id)).toEqual(filterAndSortCompanies(renamed, featured).map(row => row.id))
  for (let offset = 0; offset < imported.length; offset += directoryPageSize) {
    const page = sorted.slice(offset, offset + directoryPageSize)
    expect(page.some(row => row.name.startsWith("*ST"))).toBe(true)
    expect(page.some(row => row.name.startsWith("中铁"))).toBe(true)
  }
})

test("group headcounts keep their date and published source separate from rating samples", () => {
  const entries = Object.values(companyDetails).filter(row => "countAsOf" in row && "countQualifier" in row && row.countQualifier.startsWith("集团 · "))
  expect(entries.length).toBeGreaterThanOrEqual(18)
  for (const row of entries) {
    if (!("countAsOf" in row)) throw Error("missing headcount date")
    expect(row.countSource).toMatch(/^https:\/\//)
    expect(row.countAsOf).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(row.countQualifier).toContain(row.countAsOf.slice(0, 7).replace("-", "."))
    expect(Number.isSafeInteger(row.employeeCount)).toBe(true)
  }
})
