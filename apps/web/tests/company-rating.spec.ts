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
