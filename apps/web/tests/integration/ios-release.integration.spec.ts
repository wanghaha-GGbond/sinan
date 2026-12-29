import { randomBytes, randomUUID } from "node:crypto"
import { eq, inArray, or } from "drizzle-orm"
import { NextRequest } from "next/server"
import { expect, test } from "../database-fixture"
import { db } from "../../src/db/client"
import { companies } from "../../src/db/schema/companies"
import { users } from "../../src/db/schema/users"
import { forumPosts } from "../../src/db/schema/forum"
import { registrationCodes } from "../../src/db/schema/registration-codes"
import { registrationEmailHash } from "../../src/lib/server/registration-code-policy"
import { issueRegistrationCode } from "../../src/lib/server/registration-codes"
import { moderateForum } from "../../src/lib/server/forum-service"
import { POST as register } from "../../src/app/api/auth/register/route"
import { POST as login } from "../../src/app/api/auth/login/route"
import { GET as me } from "../../src/app/api/auth/me/route"
import { DELETE as removeAccount } from "../../src/app/api/me/account/route"
import { POST as post } from "../../src/app/api/forum/posts/route"
import { GET as thread, DELETE as remove } from "../../src/app/api/forum/posts/[postId]/route"
import { POST as reply } from "../../src/app/api/forum/posts/[postId]/replies/route"
import { POST as report } from "../../src/app/api/forum/posts/[postId]/report/route"
import { POST as block, DELETE as undo } from "../../src/app/api/forum/posts/[postId]/block-author/route"

type Member = { token: string; user: { id: string } }
const prefix = "https://app.example.test/api/"
const ip = "2001:db8::" + randomBytes(2).toString("hex")
function request(route: string, body?: object, member?: Member, method = body ? "POST" : "GET") {
  return new NextRequest(prefix + route, {
    method,
    headers: {
      "X-Sinan-Client": "ios", "Content-Type": "application/json", "X-Real-IP": ip,
      ...(member && { Authorization: "Bearer " + member.token, "X-Sinan-Form-Owner": member.user.id }),
    },
    body: body && JSON.stringify(body),
  })
}

test("iOS bearer accounts register once, moderate and reply anonymously, block, undo, delete and sign out", async () => {
  const env = { AUTH_SECRET: randomBytes(32).toString("hex"), AUTH_TRUSTED_IP_HEADER: "x-real-ip", INVITE_REQUIRED: "false" }
  const previous = Object.keys(env).map(key => [key, process.env[key]] as const)
  Object.assign(process.env, env)
  const ids: string[] = [], emails: string[] = []
  const companyId = randomUUID()
  try {
    async function member(): Promise<Member> {
      const email = randomUUID() + "@ios.example.test", password = randomBytes(16).toString("hex")
      emails.push(email)
      let verificationCode = ""
      // Use the real issuance and delivery transaction, with no external email.
      await issueRegistrationCode(email, async message => { verificationCode = message.text.match(/\d{6}/)![0] })
      const created = await register(request("auth/register", { email, password, verificationCode }))
      expect(created.status).toBe(201)
      expect(created.headers.has("set-cookie")).toBe(false)
      expect(created.headers.get("cache-control")).toContain("no-store")
      const result: Member = await created.json()
      ids.push(result.user.id)
      expect(result.token).toBeTruthy()
      const cookieOnly = request("auth/me")
      cookieOnly.headers.set("cookie", "auth_token=" + result.token)
      expect((await (await me(cookieOnly)).json()).user).toBeNull()
      expect((await login(request("auth/login", { email, password: password + "x" }))).status).toBe(401)
      const signedIn = await login(request("auth/login", { email, password }))
      expect(signedIn.status).toBe(200)
      expect(signedIn.headers.has("set-cookie")).toBe(false)
      const session: Member = await signedIn.json()
      expect((await (await me(request("auth/me", undefined, session))).json()).user.id).toBe(result.user.id)
      return session
    }
    const a = await member(), b = await member()
    const [mod] = await db.insert(users).values({ displayName: "审核测试", role: "moderator" }).returning()
    ids.push(mod.id)
    await db.insert(companies).values({ id: companyId, name: "iOS 测试 " + companyId, city: "上海", industry: "软件", reviewStatus: "reviewable" })
    const draft = { companyId, requestId: randomUUID(), title: "团队如何同步日常进展？", content: "想了解团队日常协作中遇到的问题和解决方式。", category: "question" }
    const create = () => post(request("forum/posts", draft, a))
    const created = await create()
    expect(created.status).toBe(201)
    const { post: { id: postId, status } } = await created.json()
    expect(status).toBe("pending_review")
    expect((await (await create()).json()).post.id).toBe(postId)
    const path = "forum/posts/" + postId
    const ctx = { params: Promise.resolve({ postId }) }
    const read = (member?: Member) => thread(request(path, undefined, member), ctx)
    const approve = (id: string) => moderateForum(mod.id, { id, postId, kind: id === postId ? "post" : "reply", status: "visible", expectedStatus: "pending_review", reason: "测试审核通过" })
    expect((await read(b)).status).toBe(404)
    await approve(postId)
    const text = await (await read(b)).text()
    expect(text).toContain(draft.title)
    expect(text).not.toContain(a.user.id)
    const body = { content: "我们习惯把问题和后续行动写在周报里。", requestId: randomUUID() }
    const response = await reply(request(path + "/replies", body, b), ctx)
    expect(response.status).toBe(201)
    const { reply: { id: replyId } } = await response.json()
    const blockPath = path + "/block-author"
    expect((await block(request(blockPath, { replyId }, a), ctx)).status).toBe(404)
    await approve(replyId)
    expect((await (await read(a)).json()).replies[0].content).toBe(body.content)
    expect((await report(request(path + "/report", { replyId, reason: "other" }, a), ctx)).status).toBe(201)
    expect((await block(request(blockPath, {}), ctx)).status).toBe(401)
    expect((await block(request(blockPath, {}, a), ctx)).status).toBe(409)
    expect((await block(request(blockPath, { replyId: randomUUID() }, a), ctx)).status).toBe(404)
    const stale = request(blockPath, { replyId }, a)
    stale.headers.set("X-Sinan-Form-Owner", b.user.id)
    expect((await block(stale, ctx)).status).toBe(409)
    for (let repeat = 0; repeat < 2; repeat++) {
      expect(await (await block(request(blockPath, { replyId }, a), ctx)).json()).toEqual({ blocked: true })
    }
    const filtered = await (await read(a)).json()
    expect(filtered.replies).toEqual([])
    expect(filtered.post.replyCount).toBe(0)
    expect(filtered.post.latestReply).toBeUndefined()
    expect((await (await read()).json()).replies).toHaveLength(1)
    expect(await (await undo(request(blockPath, { replyId }, a, "DELETE"), ctx)).json()).toEqual({ blocked: false })
    expect((await (await read(a)).json()).replies).toHaveLength(1)
    expect((await block(request(blockPath, {}, b), ctx)).status).toBe(200)
    expect((await read(b)).status).toBe(404)
    expect((await undo(request(blockPath, {}, b, "DELETE"), ctx)).status).toBe(200)
    expect((await remove(request(path, { replyId }, a, "DELETE"), ctx)).status).toBe(403)
    expect((await remove(request(path, { replyId }, b, "DELETE"), ctx)).status).toBe(200)
    expect((await (await read(a)).json()).replies).toHaveLength(0)
    const close = () => request("me/account", { confirmation: "DELETE" }, a, "DELETE")
    const mismatch = close()
    mismatch.headers.set("X-Sinan-Form-Owner", b.user.id)
    expect((await removeAccount(mismatch)).status).toBe(409)
    expect((await removeAccount(close())).status).toBe(200)
    expect((await (await me(request("auth/me", undefined, a))).json()).user).toBeNull()
    expect((await create()).status).toBe(401)
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    await db.delete(forumPosts).where(eq(forumPosts.companyId, companyId))
    await db.delete(companies).where(eq(companies.id, companyId))
    await db.delete(registrationCodes).where(inArray(registrationCodes.emailHash, emails.map(registrationEmailHash)))
    await db.delete(users).where(or(inArray(users.id, ids), inArray(users.email, emails)))
  }
})
