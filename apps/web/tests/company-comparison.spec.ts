import { expect, test } from "@playwright/test"
import { ratingDimensionKeys } from "@sinan/shared"
import { comparisonCaption, comparisonRows, comparisonScore, hasComparisonScore, isComparisonChoices, comparisonStarter, comparisonSelection, comparisonPath, isComparisonResponse, sameComparison } from "@sinan/shared/src/company-comparison"

test("company comparison accepts a lightweight picker response and rejects malformed or repeated IDs", () => {
  const choice = { id: "example", name: "示例公司", shortName: null, city: "杭州" }
  expect(isComparisonChoices({ companies: [] })).toBe(true)
  expect(isComparisonChoices({ companies: [choice] })).toBe(true)
  expect(isComparisonChoices({ companies: [choice, choice] })).toBe(false)
  for (const invalid of [null, { id: "../ratings" }, { name: " " }, { shortName: 0 }, { city: false }]) {
    expect(isComparisonChoices({ companies: [invalid && { ...choice, ...invalid }] })).toBe(false)
  }
})

test("company comparison pairs each overall score with the matching public sample", () => {
  const legacy = { directionScore: 7.2, ratingSampleCount: 4, reviewCount: 30 }
  expect(comparisonScore(legacy)).toEqual({ score: 3.6, count: 4 })
  expect(comparisonScore({ ...legacy, employeeStars: 0, ratingCount: 7 })).toEqual({ score: 0, count: 7 })
  expect(comparisonScore({ directionScore: 0, reviewCount: 3 })).toEqual({ score: 0, count: 3 })
  const missing = { score: null, count: null }
  expect(comparisonScore(undefined)).toEqual(missing)
  expect(comparisonScore({ ...legacy, ratingSampleCount: 0 })).toEqual(missing)
  expect(comparisonScore({ ...legacy, employeeStars: 4, ratingCount: 0 })).toEqual(missing)
  expect(comparisonScore({ ...legacy, employeeStars: 4 })).toEqual(missing)
  expect(comparisonScore({ ratingCount: 2.5, employeeStars: 4 })).toEqual(missing)
  for (const invalid of [Number.NaN, -1, 11, Infinity]) {
    expect(comparisonScore({ ...legacy, directionScore: invalid })).toEqual(missing)
    expect(comparisonScore({ ratingCount: 2, employeeStars: invalid })).toEqual(missing)
  }
})

test("company comparison highlights only visible differences and preserves dimension counts when swapped", () => {
  const a = {
    ratingCount: 18, ratingBreakdown: { pay_worth: 3.6, growth: 4.14, leader: 4.4 },
    ratingDimensionCounts: { pay_worth: 6, growth: 13, leader: 1 },
  }
  const b = {
    ratingCount: 8, ratingBreakdown: { pay_worth: 4.2, growth: 4.11, leader: 3.9 },
    ratingDimensionCounts: { pay_worth: 5, growth: 4, leader: 8 },
  }
  const rows = comparisonRows(a, b)
  expect(rows.map(row => row.key)).toEqual(ratingDimensionKeys)
  expect(new Set(rows.map(row => row.question)).size).toBe(5)
  expect(rows[0]).toMatchObject({ left: 3.6, leftCount: 6, right: 4.2, rightCount: 5, gap: 0.6, higher: "right" })
  expect(comparisonRows(b, a)[0]).toMatchObject({ left: 4.2, leftCount: 5, right: 3.6, rightCount: 6, gap: 0.6, higher: "left" })
  expect(rows[1]).toMatchObject({ left: 4.1, right: 4.1, gap: 0, higher: null })
  expect(rows[2]).toMatchObject({ leftCount: 1, rightCount: 8, higher: "left" })
})

test("company comparison never treats skipped or invalid answers as scores and never infers a denominator", () => {
  const old = { ratingCount: 10, ratingBreakdown: { pay_worth: 3.5 } }
  const missing = { left: 3.5, leftCount: null, right: null, rightCount: null, higher: null, gap: null }
  expect(comparisonRows(old, undefined)[0]).toMatchObject(missing)
  expect(comparisonRows(old, { ...old, ratingCount: 0 })[0]).toMatchObject(missing)
  for (const count of [0, -1, 11, 4.5]) {
    expect(comparisonRows(old, { ...old, ratingDimensionCounts: { pay_worth: count } })[0]).toMatchObject(missing)
  }
  for (const score of [null, undefined, Number.NaN, 0, 5.1]) {
    expect(comparisonRows(old, { ratingBreakdown: { pay_worth: score } })[0]).toMatchObject(missing)
  }
})

test("company comparison only labels examples when a displayed score exists", () => {
  expect(hasComparisonScore(undefined)).toBe(false)
  expect(hasComparisonScore({ ratingBreakdown: {} })).toBe(false)
  const empty = { ratingCount: 0, ratingBreakdown: { leader: null }, ratingDimensionCounts: { leader: 0 } }
  expect(hasComparisonScore(empty)).toBe(false)
  expect(hasComparisonScore({ ratingBreakdown: { pay_worth: 3.6 } })).toBe(true)
  expect(hasComparisonScore({ employeeStars: 0, ratingCount: 4 })).toBe(true)
})

test("comparison prompts can only be addressed by the five dimensions and contain no record data", () => {
  for (const key of ratingDimensionKeys) {
    const starter = comparisonStarter(key)
    expect(starter?.category).toBe("question")
    expect(starter?.title.length).toBeGreaterThan(3)
    expect(starter?.content).toEqual(comparisonRows(null, null).find(row => row.key === key)?.question)
    expect(Object.keys(starter ?? {}).sort()).toEqual(["category", "content", "title"])
  }
  for (const value of ["", undefined, ["growth"], "leader?custom", "toString", "__proto__", "薪酬"]) {
    expect(comparisonStarter(value)).toBeUndefined()
  }
})

test("saved comparisons require a distinct public pair and an exact dimension receipt", () => {
  const left = { id: "aaaaaaaa-0000-4000-8000-000000000001", ratingBreakdown: { growth: 3 } }
  const right = { id: "bbbbbbbb-0000-4000-8000-000000000002", ratingBreakdown: { growth: 4 } }
  const pair = { left, right, onOpen() {} }
  const selected = comparisonSelection(pair)
  expect(selected).toEqual({ left: left.id, right: right.id, focus: "growth" })
  expect(comparisonSelection({ ...pair, right: { ...left, id: left.id.toUpperCase() } })).toBeNull()
  expect(comparisonSelection({ ...pair, right: { id: "invalid" } })).toBeNull()
  const saved = { left: left.id, right: right.id, focus: "growth", leftName: "青禾", rightName: "山海" } as const
  expect(comparisonCaption(saved, { ...saved, focus: "leader" })).toBe("成长空间")
  expect(comparisonCaption(saved, { ...saved, left: right.id, right: left.id })).toBe("青禾 和 山海 · 成长空间")
  expect(comparisonCaption(saved)).toBe("青禾 和 山海 · 成长空间")
  expect(comparisonPath(saved)).toBe("/compare?left=" + left.id + "&right=" + right.id + "&focus=growth")
  expect(isComparisonResponse({ comparison: saved })).toBe(true)
  expect(isComparisonResponse({ comparison: null })).toBe(true)
  expect(isComparisonResponse({ comparison: null, error: "failed" })).toBe(false)
  expect(isComparisonResponse({})).toBe(false)
  for (const patch of [{ leftName: " " }, { focus: "topic" }, { right: "broken" }, { right: left.id }]) {
    expect(isComparisonResponse({ comparison: { ...saved, ...patch } })).toBe(false)
  }
  expect(sameComparison(saved, selected)).toBe(true)
  expect(sameComparison(saved, { ...saved, focus: "leader" })).toBe(false)
  expect(sameComparison(saved, { ...saved, right: left.id, left: right.id })).toBe(false)
})

test("a half star and a mean below one remain comparable", () => {
  const low = { ratingCount: 2, ratingBreakdown: { growth: 0.5 }, ratingDimensionCounts: { growth: 2 } }
  expect(comparisonRows(low, { ...low, ratingBreakdown: { growth: 0.8 } })[1]).toMatchObject({
    left: 0.5, leftCount: 2, right: 0.8, rightCount: 2, gap: 0.3, higher: "right",
  })
  expect(hasComparisonScore(low)).toBe(true)
  expect(hasComparisonScore({ ...low, ratingBreakdown: { growth: 0.4 } })).toBe(false)
})
