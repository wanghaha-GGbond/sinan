import { isCompanyRatingResult, isMyRatingsPage, confirmsRating, ratingComparison } from "@sinan/shared"
import { starSchema, reviewRatingDimensionsSchema } from "../src/lib/review-ratings"
import { currentChinaMonth, currentChinaYear } from "../src/lib/server/company-leaders"
import { companyDisplayScore as employeeStars } from "../src/components/company/star-rating"
import { expect, test } from "@playwright/test"
import { companyDisplayScore } from "../src/components/company/company-rating"
import { companyRatingSampleCount } from "../src/lib/company-rating-samples"

test("V1 keeps scores on the API's ten-point scale", () => {
  expect(companyDisplayScore(8.6, 12)).toBe(8.6)
  expect(companyDisplayScore(0, 1)).toBe(0)
  expect(companyDisplayScore(10, 1)).toBe(10)
})

test("V1 never invents ratings for absent samples or invalid values", () => {
  expect(companyDisplayScore(8, 0)).toBeNull()
  expect(companyDisplayScore(8, -1)).toBeNull()
  for (const score of [undefined, null, NaN, Infinity, -1, 11]) {
    expect(companyDisplayScore(score, 1)).toBeNull()
  }
})

test("independent sample count overrides history while older API responses remain compatible", () => {
  expect(companyRatingSampleCount({ reviewCount: 8, ratingSampleCount: 0 })).toBe(0)
  expect(companyDisplayScore(0, companyRatingSampleCount({ reviewCount: 8, ratingSampleCount: 0 }))).toBeNull()
  expect(companyRatingSampleCount({ reviewCount: 8 })).toBe(8)
  expect(companyRatingSampleCount({})).toBe(0)
})

test("leaderboard periods switch at midnight in China, including the new year", () => {
  const now = new Date("2026-12-31T16:00:00Z")
  const previous = new Date(now.getTime() - 1)
  expect(currentChinaYear(previous).end).toEqual(now)
  expect(currentChinaMonth(previous).end).toEqual(now)
  expect(currentChinaYear(now).start).toEqual(now)
  expect(currentChinaMonth(now).label).toBe("2027年1月")
  expect(currentChinaMonth(now).end).toEqual(new Date("2027-01-31T16:00:00Z"))
})

test("directory converts legacy scores to stars only with independent samples", () => {
  expect(employeeStars(8.6, 4)).toBe(4.3)
  expect(employeeStars(10, 0)).toBeNull()
  expect(employeeStars(null, 5)).toBeNull()
  expect(employeeStars(12, 5)).toBeNull()
})

test("rating responses distinguish an empty sample from a real zero and reject incomplete or unrelated receipts", () => {
  const vote = { role: "intern", stars: 4, dimensions: { pay_worth: 1, growth: 2, leader: 3, overtime_truth: 4, promise_delivery: 5 } }
  const summary = { count: 3, stars: 3.5, growth: 3.3, leader: null }
  expect(isCompanyRatingResult({ summary: { count: 0, stars: null }, mine: null })).toBe(true)
  expect(isCompanyRatingResult({ summary: { count: 1, stars: 0 }, mine: null })).toBe(true)
  expect(isCompanyRatingResult({ summary: { count: 0, stars: 0 }, mine: null })).toBe(false)
  expect(confirmsRating({ summary, mine: vote }, vote)).toBe(true)
  for (const bad of [NaN, Infinity, "5", -1, 5.01]) {
    expect(isCompanyRatingResult({ summary: { ...summary, stars: bad }, mine: null })).toBe(false)
    expect(isCompanyRatingResult({ summary: { ...summary, growth: bad }, mine: null })).toBe(false)
  }
  for (const mine of [null, { ...vote, stars: 3 }, { ...vote, role: "former_employee" }, { ...vote, dimensions: {} },
    { ...vote, dimensions: { ...vote.dimensions, leader: 4 } }]) {
    expect(confirmsRating({ summary, mine }, vote)).toBe(false)
  }
})

test("personal comparisons distinguish the overall audience from each dimension and omit single-person averages", () => {
  const mine = { role: "intern" as const, stars: 4, dimensions: { pay_worth: 1, growth: 2, leader: 3, overtime_truth: 4, promise_delivery: 5 } }
  const summary = { count: 3, stars: 3.5, growth: 3.3, leader: 3, dimensionCounts: { growth: 2, leader: 1 } }
  expect(isCompanyRatingResult({ summary, mine })).toBe(true)
  expect(ratingComparison({ summary, mine })).toEqual([
    { key: "pay_worth", mine: 1, count: null, average: null },
    { key: "growth", mine: 2, count: 2, average: 3.3 },
    { key: "leader", mine: 3, count: 1, average: null },
    { key: "overtime_truth", mine: 4, count: null, average: null },
    { key: "promise_delivery", mine: 5, count: null, average: null },
  ])
  expect(ratingComparison({ summary, mine: null })).toEqual([])
  expect(ratingComparison({ summary: { count: 3, stars: 4, growth: 4.5 }, mine })[1]).toMatchObject({ count: null, average: 4.5 })
  expect(ratingComparison({ summary: { count: 1, stars: 4, growth: 2 }, mine }).every(row => row.average === null)).toBe(true)
  for (const growth of ["2", 0, -1, 1.2, 4, Infinity]) {
    expect(isCompanyRatingResult({ summary: { ...summary, dimensionCounts: { growth } }, mine })).toBe(false)
  }
})

test("the work-style receipt must echo all four choices or an explicit removal", () => {
  const vote = { role: "intern", stars: 4, dimensions: { pay_worth: 1, growth: 2, leader: 3, overtime_truth: 4, promise_delivery: 5 } }
  const workStyle = { pace: "R", management: "P", growth: "G", collaboration: "C" } as const
  const summary = { count: 1, stars: 4 }
  const response = (style: unknown) => ({ summary, mine: { ...vote, workStyle: style } })
  for (const bad of [{}, { ...workStyle, growth: "I" }, { ...workStyle, displayName: "private" }, [workStyle]]) {
    expect(isCompanyRatingResult(response(bad))).toBe(false)
  }
  expect(confirmsRating(response(workStyle), vote)).toBe(true)
  expect(confirmsRating(response(workStyle), { ...vote, workStyle })).toBe(true)
  expect(confirmsRating(response({ ...workStyle, management: "F" }), { ...vote, workStyle })).toBe(false)
  expect(confirmsRating(response(undefined), { ...vote, workStyle })).toBe(false)
  expect(confirmsRating(response(undefined), { ...vote, workStyle: null })).toBe(false)
  expect(confirmsRating(response(null), { ...vote, workStyle: null })).toBe(true)
})

test("half-star answers and history stay exact while averages keep arbitrary tenths", () => {
  const summary = { count: 3, stars: 0.4, growth: 0.7, leader: 0.5 }
  const response = (stars: unknown) => ({
    summary, mine: { role: "intern", stars, dimensions: {
      pay_worth: stars, growth: stars, leader: stars, overtime_truth: stars, promise_delivery: stars,
    } },
  })
  const history = (stars: unknown) => ({
    ratings: [{ companyId: "one", companyName: "示例", stars, updatedAt: "2026-01-01T00:00:00Z" }], nextCursor: null,
  })
  for (let n = 1; n <= 10; n++) {
    const stars = n / 2
    const result = response(stars)
    expect(isCompanyRatingResult(result)).toBe(true)
    expect(starSchema.safeParse(stars).success).toBe(true)
    expect(reviewRatingDimensionsSchema.required().safeParse(result.mine.dimensions).success).toBe(true)
    expect(isMyRatingsPage(history(stars))).toBe(true)
  }
  const vote = { role: "intern", stars: 4.5, dimensions: { pay_worth: 0.5, growth: 1.5, leader: 2.5, overtime_truth: 3.5, promise_delivery: 4.5 } }
  expect(confirmsRating({ summary, mine: vote }, vote)).toBe(true)
  expect(confirmsRating({ summary, mine: { ...vote, stars: 5 } }, vote)).toBe(false)
  expect(confirmsRating({ summary, mine: { ...vote, dimensions: { ...vote.dimensions, leader: 3 } } }, vote)).toBe(false)
  for (const bad of [0, 0.25, 1.2, 2.25, 4.49, 4.500000000000001, 5.5, "2.5", NaN, Infinity, null]) {
    expect(starSchema.safeParse(bad).success).toBe(false)
    expect(reviewRatingDimensionsSchema.safeParse({ growth: bad }).success).toBe(false)
    expect(isCompanyRatingResult({ summary, mine: { ...vote, stars: bad } })).toBe(false)
    expect(isCompanyRatingResult({ summary, mine: { ...vote, dimensions: { ...vote.dimensions, leader: bad } } })).toBe(false)
    expect(isMyRatingsPage(history(bad))).toBe(false)
  }
  expect(reviewRatingDimensionsSchema.safeParse({ growth: 0.5 }).success).toBe(true)
  expect(reviewRatingDimensionsSchema.required().safeParse({ growth: 0.5 }).success).toBe(false)
  expect(isCompanyRatingResult({ ...response(1), summary: { ...summary, growth: 0.4 } })).toBe(false)
})
