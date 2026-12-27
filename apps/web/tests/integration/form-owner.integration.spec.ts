import { randomUUID } from "node:crypto"
import { eq } from "drizzle-orm"
import { NextRequest } from "next/server"

import { expect, test } from "../database-fixture"
import { db } from "../../src/db/client"
import { users } from "../../src/db/schema/users"
import { signToken } from "../../src/lib/server/auth"
import { formHeaders, ownerChanged } from "../../src/lib/form-owner"
import { PUT as rate } from "../../src/app/api/companies/[id]/ratings/route"
import { POST as post } from "../../src/app/api/forum/posts/route"
import { POST as reply } from "../../src/app/api/forum/posts/[postId]/replies/route"
import { POST as review } from "../../src/app/api/reviews/route"
import { DELETE as closeAccount } from "../../src/app/api/me/account/route"

test("changed editor is rejected before any write, including account deletion", async () => {
  const [viewer] = await db.insert(users).values({
    displayName: "隔离测试", role: "user", email: randomUUID() + "@example.test",
  }).returning()
  try {
    const token = await signToken({ userId: viewer.id, role: viewer.role, sessionVersion: viewer.sessionVersion })
    const original = randomUUID()
    // The empty body is never sufficient to write, even if the guard regresses.
    const req = (method: string, owner?: string) => new NextRequest("http://localhost/api/test", {
      method, headers: { ...formHeaders(owner), Authorization: "Bearer " + token }, body: "{}",
    })
    const results = await Promise.all([
      rate(req("PUT", original), { params: Promise.resolve({ id: randomUUID() }) }),
      post(req("POST", original)),
      reply(req("POST", original), { params: Promise.resolve({ postId: randomUUID() }) }),
      review(req("POST", original)),
      closeAccount(req("DELETE", original)),
    ])
    for (const response of results) {
      expect(response.status).toBe(409)
      expect(response.headers.get("Cache-Control")).toContain("no-store")
      expect(await response.json()).toEqual({ error: ownerChanged })
    }
    // Same-owner and legacy clients both reach the mandatory confirmation check.
    expect((await closeAccount(req("DELETE", viewer.id))).status).toBe(400)
    expect((await closeAccount(req("DELETE"))).status).toBe(400)
  } finally {
    await db.delete(users).where(eq(users.id, viewer.id))
  }
})
