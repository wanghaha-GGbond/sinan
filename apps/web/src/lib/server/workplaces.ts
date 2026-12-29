import { and, desc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"
import { maxPhotoChars, validPosition, type ColleagueRoom, type WorkPass } from "@sinan/shared"
import { companies } from "@/db/schema/companies"
import { users } from "@/db/schema/users"
import { workplaceMessages as messages, workplacePasses as passes } from "@/db/schema/workplace"
import { reviewAuthorBlocks as blocks } from "@/db/schema/review-author-blocks"
import { hasSensitive, hasAttackWord } from "@/lib/content-guard"
import { ForumError } from "@/lib/forum"
import { unblocked } from "./forum-inbox"

export const workplaceInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("apply"), relationship: z.enum(["current", "former"]), proof: z.string().min(1).max(maxPhotoChars),
    position: z.string().trim().refine(text => validPosition(text) && !hasSensitive(text) && !hasAttackWord(text),
      "请填写 2 至 40 个字符的职位名称，勿含个人信息").optional() }).strict(),
  z.object({ action: z.enum(["join", "leave", "withdraw"]), passId: z.uuid() }).strict(),
  z.object({ action: z.literal("write"), content: z.string().trim().min(2, "至少写两个字").max(1500), parentId: z.uuid().optional(), requestId: z.uuid() }).strict(),
  z.object({ action: z.enum(["delete", "report"]), id: z.uuid() }).strict(),
  z.object({ action: z.literal("block"), id: z.uuid(), blocked: z.boolean() }).strict(),
])
export const decisionInput = z.object({ id: z.uuid(), decision: z.enum(["verify", "reject", "revoke", "restore", "hide"]),
  positionChecked: z.literal(true).optional() }).strict()

type Tx = Parameters<Parameters<typeof import("@/db/client").db.transaction>[0]>[0]
const publicCompany = and(eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt))
const passFields = {
  id: passes.id, companyId: passes.companyId, name: companies.name, relationship: passes.relationship,
  status: sql<WorkPass["status"]>`case when ${passes.status} = 'verified' and ${passes.reviewedAt} <= now() - interval '365 days' then 'expired' else ${passes.status} end`,
  joined: sql<boolean>`${passes.joinedAt} is not null and ${passes.status} = 'verified' and ${passes.reviewedAt} > now() - interval '365 days'`,
  submitted: sql<string>`${passes.submittedAt}::text`,
}

// Grant membership only through a reviewed record for this exact company.
// A global trust score, a public review or following a company gives no access.
async function access(tx: Tx, companyId: string, userId: string, write = false) {
  const user = tx.select({ id: users.id }).from(users)
    .where(and(eq(users.id, userId), eq(users.status, "active"), isNull(users.deletedAt)))
  if (!(await user.for(write ? "update" : "share")).length) throw new ForumError(401, "请重新登录")
  if (!(await tx.select({ id: companies.id }).from(companies).where(and(eq(companies.id, companyId), publicCompany)).for("share")).length) {
    throw new ForumError(404, "该公司暂未开放同事圈")
  }
  const [row] = await tx.select({ ...passFields, position: passes.position }).from(passes).innerJoin(companies, eq(companies.id, passes.companyId))
    .where(and(eq(passes.companyId, companyId), eq(passes.userId, userId))).for(write ? "update" : "share", { of: passes })
  return row ?? null
}

export async function workHistory(userId: string): Promise<WorkPass[]> {
  const { db } = await import("@/db/client")
  return db.select({ ...passFields, position: passes.position }).from(passes).innerJoin(companies, eq(companies.id, passes.companyId))
    .where(and(eq(passes.userId, userId), publicCompany)).orderBy(desc(passes.submittedAt))
}

export async function readRoom(companyId: string, userId: string, before?: string): Promise<ColleagueRoom> {
  const { db } = await import("@/db/client")
  return db.transaction(async tx => {
    const pass = await access(tx, companyId, userId)
    if (!pass?.joined) return { pass, messages: [], nextCursor: null }
    const parent = alias(messages, "quoted_message")
    const earlier = before ? sql`(${messages.createdAt}, ${messages.id}) < (
      select created_at, id from workplace_messages where id = ${before}::uuid and company_id = ${companyId}::uuid)` : undefined
    const rows = await tx.select({
      id: messages.id, mine: sql<boolean>`coalesce(${messages.authorId} = ${userId}::uuid, false)`,
      blockable: sql<boolean>`coalesce(${messages.authorId} <> ${userId}::uuid, false)`,
      content: messages.content, createdAt: messages.createdAt, quote: sql<string | null>`left(${parent.content}, 90)`,
    }).from(messages).leftJoin(parent, and(eq(parent.id, messages.parentId), eq(parent.status, "visible"),
      eq(parent.companyId, companyId), unblocked(userId, parent.authorId)))
      .where(and(eq(messages.companyId, companyId), eq(messages.status, "visible"), earlier, unblocked(userId, messages.authorId)))
      .orderBy(desc(messages.createdAt), desc(messages.id)).limit(21)
    return { pass, messages: rows.slice(0, 20).map(row => ({ ...row, createdAt: row.createdAt.toISOString() })),
      nextCursor: rows.length > 20 ? rows[19].id : null }
  })
}

export async function actInRoom(companyId: string, userId: string, data: z.infer<typeof workplaceInput>) {
  const { db } = await import("@/db/client")
  const proof = data.action === "apply" ? await (await import("./work-photo")).cleanPhoto(data.proof) : null
  return db.transaction(async tx => {
    const pass = await access(tx, companyId, userId, true)
    if (data.action === "apply") {
      if (pass?.status === "verified" || pass?.status === "pending") throw new ForumError(409, "请先查看已有的认证")
      if (pass) await tx.delete(passes).where(eq(passes.id, pass.id))
      await tx.insert(passes).values({ userId, companyId, relationship: data.relationship, position: data.position, proof })
    } else if ("passId" in data) {
      if (!pass || pass.id !== data.passId) throw new ForumError(409, "认证已更新，请重新查看")
      if (data.action === "withdraw") {
        await tx.delete(passes).where(eq(passes.id, pass.id))
      } else {
        if (pass.status !== "verified") throw new ForumError(403, "请先完成这家公司的任职认证")
        await tx.update(passes).set({ joinedAt: data.action === "join" ? new Date() : null }).where(eq(passes.id, pass.id))
      }
    } else {
      if (!pass?.joined) throw new ForumError(403, "需要认证并加入该公司同事圈")
      if (data.action === "block") {
        // Resolve the author only inside this transaction. A block cannot
        // hide the target from this lookup or immediate undo would fail.
        const [target] = await tx.select({ author: messages.authorId }).from(messages)
          .where(and(eq(messages.id, data.id), eq(messages.companyId, companyId), eq(messages.status, "visible")))
          .for("share").limit(1)
        if (!target?.author) throw new ForumError(404, "讨论不存在或当前不可操作")
        if (target.author === userId) throw new ForumError(403, "不能屏蔽自己")
        if (data.blocked) {
          await tx.insert(blocks).values({ blockerUserId: userId, blockedAuthorUserId: target.author }).onConflictDoNothing()
        } else {
          await tx.delete(blocks).where(and(eq(blocks.blockerUserId, userId), eq(blocks.blockedAuthorUserId, target.author)))
        }
        return { done: "block", id: data.id, blocked: data.blocked }
      }
      if (data.action === "write") {
        if (hasSensitive(data.content) || hasAttackWord(data.content)) throw new ForumError(400, "请移除隐私信息或攻击性表达")
        if (data.parentId) {
          const [parent] = await tx.select({ id: messages.id }).from(messages).where(and(eq(messages.id, data.parentId),
            eq(messages.companyId, companyId), eq(messages.status, "visible"), unblocked(userId, messages.authorId))).for("share")
          if (!parent) throw new ForumError(404, "原讨论已不可见")
        }
        const [created] = await tx.insert(messages).values({ authorId: userId, companyId, requestId: data.requestId,
          parentId: data.parentId, content: data.content }).onConflictDoNothing().returning({ id: messages.id })
        if (!created) {
          const [previous] = await tx.select().from(messages).where(and(eq(messages.requestId, data.requestId), eq(messages.authorId, userId)))
          if (!previous || previous.companyId !== companyId || previous.content !== data.content ||
            previous.parentId !== (data.parentId ?? null)) throw new ForumError(409, "提交已变更，请刷新后重试")
        }
      } else {
        const same = and(eq(messages.id, data.id), eq(messages.companyId, companyId))
        const changed = data.action === "delete"
          ? await tx.delete(messages).where(and(same, eq(messages.authorId, userId))).returning({ id: messages.id })
          : await tx.update(messages).set({ status: "reported" }).where(and(same, eq(messages.status, "visible"),
              ne(messages.authorId, userId), unblocked(userId, messages.authorId))).returning({ id: messages.id })
        if (!changed.length) throw new ForumError(404, "讨论不存在或当前不可操作")
      }
    }
    return { done: data.action }
  })
}

async function asModerator<T>(moderator: string, read: (tx: Tx) => Promise<T>) {
  const { db } = await import("@/db/client")
  return db.transaction(async tx => {
    const [user] = await tx.select({ role: users.role }).from(users)
      .where(and(eq(users.id, moderator), eq(users.status, "active"), isNull(users.deletedAt))).for("share")
    if (!user || !["admin", "moderator"].includes(user.role)) throw new ForumError(403, "没有审核权限")
    return read(tx)
  })
}

export async function workplaceQueue(moderator: string) {
  return asModerator(moderator, async db => {
    const applications = await db.select(passFields).from(passes).innerJoin(companies, eq(companies.id, passes.companyId))
        .where(and(eq(passes.status, "pending"), ne(passes.userId, moderator))).orderBy(passes.submittedAt).limit(50)
    const verified = await db.select(passFields).from(passes).innerJoin(companies, eq(companies.id, passes.companyId))
        .where(and(eq(passes.status, "verified"), ne(passes.userId, moderator))).orderBy(desc(passes.reviewedAt)).limit(100)
    const reports = await db.select({ id: messages.id, name: companies.name, content: messages.content }).from(messages)
        .innerJoin(companies, eq(companies.id, messages.companyId)).where(and(eq(messages.status, "reported"), ne(messages.authorId, moderator))).orderBy(messages.createdAt).limit(50)
    return { applications, verified, reports }
  })
}

export async function readProof(moderator: string, id: string) {
  return asModerator(moderator, async db => {
    const [row] = await db.select({ image: passes.proof, position: passes.position }).from(passes)
      .where(and(eq(passes.id, id), eq(passes.status, "pending"), ne(passes.userId, moderator), isNotNull(passes.proof)))
    if (!row) throw new ForumError(404, "材料已清除或无权查看")
    return row
  })
}

export async function decideWorkplace(moderator: string, { id, decision, positionChecked }: z.infer<typeof decisionInput>) {
  return asModerator(moderator, async db => {
    const changed = decision === "restore" || decision === "hide"
      ? await db.update(messages).set({ status: decision === "hide" ? "hidden" : "visible" })
          .where(and(eq(messages.id, id), eq(messages.status, "reported"), ne(messages.authorId, moderator))).returning({ id: messages.id })
      : await db.update(passes).set({ proof: null, joinedAt: null, reviewedAt: new Date(), reviewedBy: moderator,
          position: decision === "verify" ? undefined : null,
          status: decision === "verify" ? "verified" : decision === "revoke" ? "revoked" : "rejected" })
        .where(and(eq(passes.id, id), ne(passes.userId, moderator), eq(passes.status, decision === "revoke" ? "verified" : "pending"),
          decision === "verify" && !positionChecked ? isNull(passes.position) : undefined))
        .returning({ id: passes.id })
    if (!changed.length) throw new ForumError(409, "记录已变更、本人申请或尚未核对职位，请重新查看")
    return changed[0]
  })
}
