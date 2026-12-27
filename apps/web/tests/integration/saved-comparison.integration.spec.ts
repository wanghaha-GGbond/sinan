import { randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { NextRequest } from "next/server"
import { expect, test } from "../database-fixture"
import { db } from "../../src/db/client"
import { companies } from "../../src/db/schema/companies"
import { users } from "../../src/db/schema/users"
import { savedComparisons } from "../../src/db/schema/saved-company-comparisons"
import { signToken } from "../../src/lib/server/auth"
import { formHeaders } from "../../src/lib/form-owner"
import { ACCOUNT_DELETION_CONFIRMATION } from "../../src/lib/server/account-deletion"
import { GET, PUT, DELETE } from "../../src/app/api/me/comparison/route"
import { DELETE as closeAccount } from "../../src/app/api/me/account/route"

test("saved comparisons are opt-in, owner-bound and resolved only against visible companies", async () => {
  const members = await db.insert(users).values([0, 1].map(() => ({ email: randomUUID() + "@example.test" }))).returning()
  const rows = await db.insert(companies).values(["甲", "乙", "丙"].map(prefix => ({
    name: prefix + randomUUID(), city: "北京", industry: "咨询", reviewStatus: "reviewable" as const,
  }))).returning()
  const [a, b, c] = rows
  const tokens = await Promise.all(members.map(m => signToken({ userId: m.id, role: "user" })))
  const url = "https://example.test/api/me/comparison"
  function request(method: string, body?: unknown, index = 0, expected = index, origin = "https://example.test") {
    return new NextRequest(url, {
      method, headers: { ...formHeaders(members[expected]?.id), origin, authorization: "Bearer " + (tokens[index] || "invalid") },
      body: JSON.stringify(body),
    })
  }
  const pair = { left: a.id, right: b.id, focus: "growth" }
  try {
    expect((await GET(request("GET", undefined, -1))).status).toBe(401)
    for (const expected of [-1, 1]) {
      expect((await GET(request("GET", undefined, 0, expected))).status).toBe(409)
      expect((await PUT(request("PUT", pair, 0, expected))).status).toBe(409)
      expect((await DELETE(request("DELETE", undefined, 0, expected))).status).toBe(409)
    }
    expect((await PUT(request("PUT", pair, 0, 0, "https://other.test"))).status).toBe(403)
    for (const patch of [{ left: b.id.toUpperCase() }, { focus: "extra" }, { userId: members[1].id }, { right: "invalid" }]) {
      expect((await PUT(request("PUT", { ...pair, ...patch }))).status).toBe(400)
    }
    expect(await (await GET(request("GET"))).json()).toEqual({ comparison: null })
    const first = await PUT(request("PUT", pair))
    expect(first.status).toBe(200)
    expect(first.headers.get("cache-control")).toBe("private, no-store")
    expect(await first.json()).toEqual({ comparison: { ...pair, leftName: a.name, rightName: b.name } })
    expect(await (await GET(request("GET", undefined, 1))).json()).toEqual({ comparison: null })
    await DELETE(request("DELETE", undefined, 1))
    expect((await (await GET(request("GET"))).json()).comparison).toMatchObject(pair)
    const next = { left: c.id, right: a.id, focus: "leader" }
    expect((await PUT(request("PUT", next))).status).toBe(200)
    await db.update(companies).set({ name: c.name + "改名" }).where(eq(companies.id, c.id))
    expect(await (await GET(request("GET"))).json()).toEqual({
      comparison: { ...next, leftName: c.name + "改名", rightName: a.name },
    })
    await db.update(companies).set({ reviewStatus: "rejected" }).where(eq(companies.id, c.id))
    expect((await PUT(request("PUT", next))).status).toBe(404)
    expect(await (await GET(request("GET"))).json()).toEqual({ comparison: null })
    expect(await (await DELETE(request("DELETE"))).json()).toEqual({ comparison: null })
    expect((await PUT(request("PUT", pair))).status).toBe(200)
    expect((await closeAccount(request("DELETE", { confirmation: ACCOUNT_DELETION_CONFIRMATION }))).status).toBe(200)
    expect(await db.select().from(savedComparisons).where(eq(savedComparisons.userId, members[0].id))).toHaveLength(0)
  } finally {
    await db.delete(users).where(inArray(users.id, members.map(m => m.id)))
    await db.delete(companies).where(inArray(companies.id, rows.map(row => row.id)))
  }
})
