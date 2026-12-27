import { expect, test } from "@playwright/test"

import { getSafeNextPath, withNext } from "../src/lib/navigation"
import { isPersonalArea, mainNavigation } from "../src/lib/app-navigation"
import { isResearchPath, researchIsInternal } from "../src/lib/research-visibility"

test("community, companies and profile have independent navigation", () => {
  for (const path of ["/me", "/me/workplaces", "/me/skills", "/settings/account", "/pulse"]) {
    expect(isPersonalArea(path)).toBe(true)
    const links = mainNavigation(path)
    expect(links.map(link => link.href)).toEqual(["/community", "/companies", "/me"])
    expect(links.filter(link => link.active).map(link => link.href)).toEqual(["/me"])
  }
  for (const path of ["/companies", "/compare", "/rate", "/company/abc", "/company/abc/community", "/company/abc/ratings", "/search", "/submit/review"]) {
    expect(mainNavigation(path).filter(link => link.active).map(link => link.href)).toEqual(["/companies"])
  }
  expect(isPersonalArea("/researcher")).toBe(false)
  expect(isPersonalArea("/research")).toBe(false)
  for (const path of ["/", "/community", "/community/dialogues", "/company/abc/colleagues"]) {
    expect(mainNavigation(path).filter(link => link.active).map(link => link.href)).toEqual(["/community"])
  }
})

test("research routes are internal and do not match unrelated paths", () => {
  expect(researchIsInternal()).toBe(true)
  for (const path of ["/research", "/research/bytedance", "/api/research", "/api/research/bytedance"]) expect(isResearchPath(path)).toBe(true)
  for (const path of ["/researcher", "/api/researcher", "/company/research"]) expect(isResearchPath(path)).toBe(false)
})

test("post-auth navigation accepts only same-origin app paths", () => {
  expect(getSafeNextPath("/submit/review?companyId=abc#score")).toBe(
    "/submit/review?companyId=abc#score",
  )
  expect(getSafeNextPath("https://evil.example/phish")).toBe("/")
  expect(getSafeNextPath("//evil.example/phish")).toBe("/")
  expect(getSafeNextPath("javascript:alert(1)")).toBe("/")
})

test("auth links preserve a safe destination", () => {
  expect(withNext("/login", "/me")).toBe("/login?next=%2Fme")
  expect(withNext("/register", "//evil.example")).toBe("/register?next=%2F")
})
