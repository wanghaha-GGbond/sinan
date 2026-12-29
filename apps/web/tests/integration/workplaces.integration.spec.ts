import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"
import { eq, inArray } from "drizzle-orm"
import sharp from "sharp"
import { test, expect } from "../database-fixture"
import { db } from "../../src/db/client"
import { companies, users, forumPosts, forumPhotos, workplacePasses, workplaceMessages } from "../../src/db/schema"
import { signToken } from "../../src/lib/server/auth"
import { actInRoom, decideWorkplace, readProof, readRoom, workHistory, workplaceInput, workplaceQueue } from "../../src/lib/server/workplaces"
import { createForumPost, deleteForumContent, getForumFeed, getForumQueue, moderateForum, readPostPhoto } from "../../src/lib/server/forum-service"
import { GET, POST } from "../../src/app/api/workplaces/[id]/route"
import { GET as review } from "../../src/app/api/moderation/workplaces/route"

const cids: string[] = [], uids: string[] = []
test.afterEach(async () => {
  if (cids.length) {
    await db.delete(forumPosts).where(inArray(forumPosts.companyId, cids))
    await db.delete(companies).where(inArray(companies.id, cids))
  }
  if (uids.length) await db.delete(users).where(inArray(users.id, uids))
  cids.length = uids.length = 0
})
async function setup() {
  const [a, b] = await db.insert(companies).values(["甲", "乙"].map(name =>
    ({ name: name + randomUUID(), industry: "软件", city: "上海", reviewStatus: "reviewable" as const }))).returning()
  cids.push(a.id, b.id)
  const people = await db.insert(users).values(["在职", "离职", "审核"].map((name, i) => ({
    displayName: name, email: randomUUID() + "@work.test", role: i === 2 ? "moderator" as const : "user" as const,
  }))).returning()
  uids.push(...people.map(p => p.id))
  const [one, two, mod] = people.map(u => u.id)
  const src = await sharp({ create: { width: 9, height: 12, channels: 3, background: "#246ace" } })
    .withMetadata({ density: 120 }).png().toBuffer()
  const proof = "data:image/png;base64," + src.toString("base64")
  async function apply(user: string, former = false, id = a.id) {
    await actInRoom(id, user, { action: "apply", proof, relationship: former ? "former" : "current" })
    const pass = (await readRoom(id, user)).pass!
    expect(pass).toMatchObject({ joined: false, status: "pending", relationship: former ? "former" : "current" })
    expect(JSON.stringify(pass)).not.toContain("base64")
    return pass.id
  }
  return { a: a.id, b: b.id, one, two, mod, proof, apply }
}

test("work history is private, review is scoped, and proofs are purged on decision or withdrawal", async () => {
  const { a, b, one, two, mod, apply } = await setup()
  const id = await apply(one), prior = await apply(one, true, b)
  expect(await workHistory(one)).toHaveLength(2)
  expect(await workHistory(two)).toEqual([])
  expect((await workplaceQueue(mod)).applications.some(r => r.id === id)).toBe(true)
  expect(JSON.stringify(await workplaceQueue(mod))).not.toContain("base64")
  expect((await readProof(mod, id)).image).toMatch(/^data:image\/jpeg;base64,/)
  await expect(readProof(two, id)).rejects.toMatchObject({ status: 403 })
  await expect(decideWorkplace(two, { id, decision: "verify" })).rejects.toMatchObject({ status: 403 })
  await expect(actInRoom(a, one, { action: "join", passId: id })).rejects.toMatchObject({ status: 403 })
  const own = await apply(mod)
  await expect(decideWorkplace(mod, { id: own, decision: "verify" })).rejects.toMatchObject({ status: 409 })
  await expect(readProof(mod, own)).rejects.toMatchObject({ status: 404 })
  await decideWorkplace(mod, { id, decision: "verify" })
  await expect(readProof(mod, id)).rejects.toMatchObject({ status: 404 })
  expect((await db.select().from(workplacePasses).where(eq(workplacePasses.id, id)))[0].proof).toBeNull()
  await actInRoom(b, one, { action: "withdraw", passId: prior })
  await expect(readProof(mod, prior)).rejects.toMatchObject({ status: 404 })
  expect((await readRoom(b, one)).pass).toBeNull()
  expect((await readRoom(a, one)).pass?.joined).toBe(false)
})

test("private job titles require a separate check, never enter the queue or peer views, and clear on rejection or revocation", async () => {
  const { a, b, one, two, mod, proof, apply } = await setup()
  const payload = { action: "apply", relationship: "former", position: "测试工程师", proof } as const
  for (const position of ["", "姓名@example.org", "工程师 13812345678", "a".repeat(41)]) {
    expect(workplaceInput.safeParse({ ...payload, position }).success).toBe(false)
  }
  await actInRoom(a, one, payload)
  const id = (await readRoom(a, one)).pass!.id
  expect(await readProof(mod, id)).toMatchObject({ position: payload.position })
  expect(JSON.stringify(await workplaceQueue(mod))).not.toContain(payload.position)
  await expect(decideWorkplace(mod, { id, decision: "verify" })).rejects.toMatchObject({ status: 409 })
  await decideWorkplace(mod, { id, decision: "verify", positionChecked: true })
  expect((await workHistory(one))[0]).toMatchObject({ status: "verified", position: payload.position, relationship: "former" })
  await expect(readProof(mod, id)).rejects.toMatchObject({ status: 404 })
  const peer = await apply(two)
  await decideWorkplace(mod, { id: peer, decision: "verify" })
  for (const [owner, passId] of [[one, id], [two, peer]]) await actInRoom(a, owner, { action: "join", passId })
  await actInRoom(a, one, { action: "write", requestId: randomUUID(), content: "大家好呀" })
  const room = await readRoom(a, two)
  expect(room.messages).toHaveLength(1)
  expect(JSON.stringify(room)).not.toContain(payload.position)
  await decideWorkplace(mod, { id, decision: "revoke" })
  expect((await readRoom(a, one)).pass).toMatchObject({ status: "revoked", position: null, joined: false })
  await actInRoom(b, one, payload)
  await decideWorkplace(mod, { id: (await readRoom(b, one)).pass!.id, decision: "reject" })
  expect((await readRoom(b, one)).pass).toMatchObject({ status: "rejected", position: null })
})

test("only joined colleagues can post and quote, scope is company specific and rechecked after revocation", async () => {
  const { a, b, one, two, mod, apply } = await setup()
  const first = await apply(one), second = await apply(two, true)
  for (const id of [first, second]) await decideWorkplace(mod, { id, decision: "verify" })
  const msg = { action: "write" as const, content: "周五的会可以早一点吗", requestId: randomUUID() }
  await expect(actInRoom(a, two, msg)).rejects.toMatchObject({ status: 403 })
  await actInRoom(a, one, { action: "join", passId: first })
  await actInRoom(a, one, msg)
  await actInRoom(a, one, msg)
  expect((await readRoom(a, two)).messages).toEqual([])
  expect((await readRoom(b, one)).messages).toEqual([])
  await actInRoom(a, two, { action: "join", passId: second })
  const messages = (await readRoom(a, two)).messages
  expect(messages).toHaveLength(1)
  expect(messages[0]).toMatchObject({ mine: false, content: msg.content })
  expect(JSON.stringify(messages)).not.toContain(one)
  const id = messages[0].id
  await actInRoom(a, two, { ...msg, requestId: randomUUID(), parentId: id, content: "我也想早点结束" })
  expect((await readRoom(a, one)).messages[0].quote).toBe(msg.content)
  await actInRoom(a, two, { action: "report", id })
  expect((await readRoom(a, one)).messages[0].quote).toBeNull()
  expect((await workplaceQueue(mod)).reports.some(r => r.id === id)).toBe(true)
  await decideWorkplace(mod, { decision: "restore", id })
  await actInRoom(a, one, { action: "delete", id })
  expect((await readRoom(a, two)).messages[0].quote).toBeNull()
  await decideWorkplace(mod, { id: first, decision: "revoke" })
  expect((await readRoom(a, one)).messages).toEqual([])
  await expect(actInRoom(a, one, msg)).rejects.toMatchObject({ status: 403 })
  await actInRoom(a, two, { action: "leave", passId: second })
  expect((await readRoom(a, two)).messages).toEqual([])
})

test("room history paginates without repeats and expires at 365 days", async () => {
  const { a, one, mod, apply } = await setup()
  const id = await apply(one)
  await decideWorkplace(mod, { id, decision: "verify" })
  await actInRoom(a, one, { action: "join", passId: id })
  await db.insert(workplaceMessages).values(Array.from({ length: 24 }, (_, i) =>
    ({ authorId: one, companyId: a, requestId: randomUUID(), content: "讨论" + i })))
  const first = await readRoom(a, one)
  const second = await readRoom(a, one, first.nextCursor!)
  expect(first.messages).toHaveLength(20)
  expect(second.nextCursor).toBeNull()
  expect(new Set([...first.messages, ...second.messages].map(m => m.id)).size).toBe(24)
  await db.update(workplacePasses).set({ reviewedAt: new Date(Date.now() - 366 * 86400000) }).where(eq(workplacePasses.id, id))
  expect(await readRoom(a, one)).toMatchObject({ pass: { joined: false, status: "expired" }, messages: [] })
})

test("route rejects invalid bearer, wrong form owner, forged approval and non-moderator proof access", async () => {
  const { a, one, two, apply } = await setup()
  const id = await apply(one)
  const token = await signToken({ userId: one, role: "user" })
  const headers = { authorization: "Bearer " + token }
  const url = "http://localhost/api/workplaces/" + a
  const context = { params: Promise.resolve({ id: a }) }
  expect((await GET(new NextRequest(url, { headers: { authorization: "Bearer invalid" } }), context)).status).toBe(401)
  expect((await GET(new NextRequest(url, { headers: { ...headers, "X-Sinan-Form-Owner": two } }), context)).status).toBe(409)
  const request = new NextRequest(url, { method: "POST", headers, body: JSON.stringify({ action: "join", passId: id, verified: true }) })
  expect((await POST(request, context)).status).toBe(400)
  const denied = await review(new NextRequest("http://localhost/api/moderation/workplaces?proof=" + id, { headers }))
  expect(denied.status).toBe(403)
  expect(denied.headers.get("cache-control")).toContain("no-store")
})

test("photos are sanitized, moderated with the post, omitted from the feed payload and deleted", async () => {
  const { a, one, two, mod, proof } = await setup()
  const input = { companyId: a, category: "question" as const, title: "今天的午餐怎么样", content: "想听听大家对新套餐的意见。", requestId: randomUUID(), photo: proof }
  await expect(createForumPost(one, { ...input, photo: proof.replace("png", "jpeg") })).rejects.toMatchObject({ status: 400 })
  const { id } = await createForumPost(one, input)
  expect((await createForumPost(one, input)).id).toBe(id)
  await expect(createForumPost(one, { ...input, photo: undefined })).rejects.toMatchObject({ status: 409 })
  await expect(readPostPhoto(id, two)).rejects.toMatchObject({ status: 404 })
  await expect(readPostPhoto(id, two, true)).rejects.toMatchObject({ status: 403 })
  expect((await getForumQueue()).pending.find(p => p.id === id)?.hasPhoto).toBe(true)
  const image = (await readPostPhoto(id, mod, true)).image
  const meta = await sharp(Buffer.from(image.split(",")[1], "base64")).metadata()
  expect(meta.format).toBe("jpeg")
  expect(meta.exif).toBeUndefined()
  await moderateForum(mod, { kind: "post", id, postId: id, status: "visible", expectedStatus: "pending_review", reason: "测试" })
  const feed = await getForumFeed({ feed: "all", sort: "latest", companyId: a })
  expect(feed.posts[0].hasPhoto).toBe(true)
  expect(JSON.stringify(feed)).not.toContain("base64")
  expect((await readPostPhoto(id)).image).toBe(image)
  await deleteForumContent(one, id)
  expect(await db.select().from(forumPhotos).where(eq(forumPhotos.postId, id))).toEqual([])
})
