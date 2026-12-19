import { expect, test } from "@playwright/test"
import { readFileSync } from "node:fs"
import { createHash } from "node:crypto"
import sources from "../src/data/company-logo-sources.json"
import { companyLogo } from "../src/lib/company-logo"
import { curatedCompanyFacts } from "../src/lib/curated-companies"

test("every company in the initial twenty-company catalog has a reviewed logo", () => {
  // Additional curated suggestions are not yet published production companies.
  const catalog = curatedCompanyFacts.filter(company => Number(company.id.slice(-12)) <= 20)
  expect(catalog).toHaveLength(20)
  for (const company of catalog) expect(companyLogo(company), company.name).not.toBeNull()
})

test("bundled logos match reviewed identities and source checksums", () => {
  expect(sources.length).toBeGreaterThanOrEqual(20)
  expect(new Set(sources.map(source => source.id)).size).toBe(sources.length)
  for (const source of sources) {
    expect(source.source).toMatch(/^https:\/\//)
    expect(source.asset).toMatch(/^\/company-logos\/\d+-[a-f0-9]{12}\.(png|ico|svg)$/)
    const bytes = readFileSync(`public${source.asset}`)
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(source.sha256)
    expect(bytes.length).toBe(source.bytes)
    expect(bytes.length).toBeLessThan(100_000)
    if (source.asset.endsWith(".svg")) expect(bytes.toString()).not.toMatch(/<script|<foreignObject|\bon\w+\s*=|(?:href|src)\s*=\s*["'](?:https?:|\/\/|data:)|<!ENTITY/i)
    expect(companyLogo(source)).toBe(source.asset)
    expect(companyLogo({ ...source, name: "不同公司" })).toBeNull()
  }
  expect(companyLogo({ id: "unknown", name: sources[0].name })).toBeNull()
})

test("imported logos require an exact local identity", () => {
  const local = JSON.parse(readFileSync("src/data/directory-logos.json", "utf8"))
  for (const id of Object.keys(local)) {
    expect(companyLogo({ id, name: local[id].name })).toBe(local[id].asset)
    expect(companyLogo({ id, name: "其他公司" })).toBeNull()
    expect(local[id].asset).toMatch(/^\/company-logos\/[a-z0-9-]+\.(png|ico|svg|jpg)$/)
  }
})
