import { createHash } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { and, desc, eq, getTableColumns, inArray, isNull, notExists, or, sql } from "drizzle-orm"
import { z } from "zod"
import { reviews } from "@/db/schema/reviews"
import { reviewAuthorBlocks as blocks } from "@/db/schema/review-author-blocks"
import { reviewDiscussions as replies } from "@/db/schema/review-discussions"
import { toPublicReviewDiscussionView } from "@/lib/server/review-discussion-view"
import { getAuthUserFromRequest } from "@/lib/server/auth"
import { getOrCreateAnonymousProfile } from "@/lib/server/anonymous-profile"
import { hasSensitive, hasAttackWord } from "@/lib/content-guard"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { getRateLimitKey } from "@/lib/server/rate-limit"
import { checkPersistentRateLimit } from "@/lib/server/persistent-rate-limit"
import { readableReviewCondition } from "@/lib/server/review-visibility"
import { parseReviewCursor } from "@/lib/server/company-review-page"

type Context = { params: Promise<{ reviewId: string }> }
type Database = typeof import("@/db/client").db
const discussionSubmissionSchema = z.object({
  companyId: z.uuid(),
  type: z.enum(["question", "supplement"]),
  content: z.string().trim().min(5).max(300),
  tags: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
}).strict()

function json(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } })
}

// A signed-out reader can browse. Never silently turn an expired private
// read into a guest response, or carry pending comments between accounts.
async function viewer(request: NextRequest) {
  const user = await getAuthUserFromRequest(request, { reportUnavailable: true })
  if (!user && (request.headers.has("authorization") || request.headers.has("x-sinan-form-owner"))) {
    return json({ error: "登录已过期，请重新登录。" }, 401)
  }
  if (user && !matchesFormOwner(request, user.userId, request.headers.get("x-sinan-client") === "ios")) {
    return json({ error: ownerChanged }, 409)
  }
  return user
}

async function readableReview(db: Database, reviewId: string, viewerId?: string) {
  const [review] = await db.select({ companyId: reviews.companyId }).from(reviews)
    .where(and(eq(reviews.id, reviewId), readableReviewCondition(db, viewerId))).limit(1)
  return review
}

function view(row: typeof replies.$inferSelect, viewerId?: string) {
  const isMine = !!viewerId && row.authorUserId === viewerId
  return { ...toPublicReviewDiscussionView(row), isMine, blockable: !!row.authorUserId && !isMine && row.visibleToPublic }
}

export async function GET(request: NextRequest, { params }: Context) {
  const { reviewId } = await params
  if (!z.uuid().safeParse(reviewId).success) return json({ error: "评价编号无效" }, 400)
  const { searchParams } = new URL(request.url)
  const sort = searchParams.get("sort") ?? "useful"
  const limit = Number(searchParams.get("limit") ?? "20")
  if (sort !== "useful" && sort !== "latest") return json({ error: "无效的评论排序" }, 400)
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) return json({ error: "每页需读取 1 至 50 条评论" }, 400)

  // Discussions use the same useful/time/UUID tuple as public reviews.
  // Also accept millisecond timestamps from older clients.
  const raw = searchParams.get("cursor")
  const cursor = raw ? parseReviewCursor(sort, raw, reviewId, { filter: "all", tag: "" }) : null
  if (raw && !cursor) return json({ error: "无效的评论分页位置" }, 400)

  try {
    const user = await viewer(request)
    const { db } = await import("@/db/client")
    // Match the public review endpoint for a withdrawn company or review.
    // A stale token may never read the thread, even when its parent is public.
    const review = await readableReview(db, reviewId, user instanceof Response ? undefined : user?.userId)
    if (!review) return json({ error: "评价暂不可用" }, 404)
    if (user instanceof Response) return user

    // Apply every visibility condition before LIMIT, including legacy blocks
    // that target a profile or fingerprint instead of a registered user.
    const scope = and(
      eq(replies.reviewId, reviewId), eq(replies.companyId, review.companyId), isNull(replies.deletedAt),
      user ? notExists(db.select({ id: blocks.id }).from(blocks).where(and(
        eq(blocks.blockerUserId, user.userId), or(
          eq(blocks.blockedAuthorUserId, replies.authorUserId),
          eq(blocks.blockedAnonymousProfileId, replies.anonymousProfileId),
          eq(blocks.blockedAuthorFingerprintHash, replies.authorFingerprintHash),
        ),
      ))) : undefined,
    )
    const after = !cursor ? undefined : sort === "latest"
      ? sql`(${replies.createdAt}, ${replies.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
      : sql`(${replies.usefulCount}, ${replies.createdAt}, ${replies.id}) < (${cursor.votes}::int, ${cursor.at}::timestamptz, ${cursor.id}::uuid)`
    const order = [desc(replies.createdAt), desc(replies.id)]
    if (sort === "useful") order.unshift(desc(replies.usefulCount))
    const [rows, mine] = await Promise.all([
      db.select({
        ...getTableColumns(replies),
        cursorTime: sql<string>`to_char(${replies.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      }).from(replies).where(and(
        scope, eq(replies.visibleToPublic, true), after,
        or(eq(replies.status, "visible"), and(eq(replies.status, "limited_visible"), sql`btrim(${replies.maskedContent}) <> ''`)),
      )).orderBy(...order).limit(limit + 1),
      user ? db.select().from(replies).where(and(
        scope, eq(replies.authorUserId, user.userId), eq(replies.visibleToAuthor, true),
        inArray(replies.status, ["pending_review", "rejected"]),
      )).orderBy(desc(replies.createdAt), desc(replies.id)).limit(20) : [],
    ])
    const last = rows[limit - 1]
    const nextCursor = rows.length > limit && last
      ? Buffer.from([...(sort === "useful" ? [last.usefulCount] : []), last.cursorTime, last.id].join("|")).toString("base64url")
      : null
    return json({
      publicDiscussions: rows.slice(0, limit).map(row => view(row, user?.userId)),
      myDiscussions: mine.map(row => view(row, user?.userId)),
      nextCursor,
    })
  } catch {
    return json({ error: "评论暂时无法读取，请稍后重试。" }, 503)
  }
}

// RFC 9562 UUIDv8. Same author and key use the same primary key even if
// requests race. The client key and the author's id are never public fields.
function submissionId(userId: string, key: string) {
  const bytes = createHash("sha256").update("sinan:review-discussion:v1:" + userId + ":" + key.toLowerCase()).digest()
  bytes[6] = (bytes[6] & 0x0f) | 0x80
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.subarray(0, 16).toString("hex")
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-")
}

export async function POST(request: NextRequest, { params }: Context) {
  const { reviewId } = await params
  if (!z.uuid().safeParse(reviewId).success) return json({ error: "评价编号无效" }, 400)
  try {
    const user = await viewer(request)
    if (user instanceof Response) return user
    if (!user) return json({ error: "请先登录。" }, 401)

    const key = request.headers.get("idempotency-key")
    if (key !== null && !z.uuid().safeParse(key).success) return json({ error: "评论提交编号无效" }, 400)
    const id = key ? submissionId(user.userId, key) : undefined
    if (Number(request.headers.get("content-length")) > 32 * 1024) return json({ error: "补充内容请求过大" }, 413)
    const parsed = discussionSubmissionSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return json({ error: "请检查评论类型和内容，正文需为 5 至 300 字。" }, 400)
    const { companyId, type, content, tags } = parsed.data
    if ([content, ...(tags ?? [])].some(text => hasSensitive(text) || hasAttackWord(text))) {
      return json({ error: "请移除个人信息和攻击性内容。" }, 400)
    }

    const { db } = await import("@/db/client")
    const review = await readableReview(db, reviewId, user.userId)
    if (!review) return json({ error: "评价暂不可用" }, 404)
    if (review.companyId !== companyId) return json({ error: "公司与评价不匹配" }, 400)

    // A conflict may mean an edited request or a removed/hidden comment.
    // Never resurrect such a row or expose why that private receipt is unavailable.
    const conflict = () => json({ error: "原提交已变化，请刷新评论核对。" }, 422)
    const replay = async (target: string) => {
      const [row] = await db.select().from(replies).where(eq(replies.id, target)).limit(1)
      if (!row) return
      const readable = row.visibleToPublic
        ? row.status === "visible" || (row.status === "limited_visible" && !!row.maskedContent?.trim())
        : row.status === "pending_review" || row.status === "rejected"
      if (row.authorUserId !== user.userId || row.deletedAt || !row.visibleToAuthor || !readable ||
          row.reviewId !== reviewId || row.companyId !== companyId || row.type !== type || row.content !== content ||
          row.source !== "api" || JSON.stringify(row.tags ?? []) !== JSON.stringify(tags ?? [])) return conflict()
      return json({ discussion: view(row, user.userId), replayed: true })
    }
    if (id) {
      const existing = await replay(id)
      if (existing) return existing
    }

    const rateLimit = await checkPersistentRateLimit(
      `review-discussion-submit:user:${user.userId}:${getRateLimitKey(request, "/api/reviews/:reviewId/discussions")}`,
      { maxRequests: 10, windowSeconds: 60 * 60 },
    )
    if (!rateLimit.allowed) return json({ error: "补充内容提交过于频繁，请稍后再试", retryAfter: rateLimit.retryAfter }, 429)

    const profile = await getOrCreateAnonymousProfile({
      userId: user.userId, scope: { scopeType: "company", scopeId: companyId },
    }).catch(() => null)
    const [row] = await db.insert(replies).values({
      id, reviewId, companyId, type, authorUserId: user.userId,
      anonymousProfileId: profile?.id ?? null, authorRole: "anonymous", authorLabel: "匿名评价者",
      content, tags, status: "pending_review", source: "api",
      visibleToAuthor: true, visibleToPublic: false, participatesInRanking: false,
    }).onConflictDoNothing({ target: replies.id }).returning()
    // The concurrent winner may only have committed while INSERT waited.
    if (!row) return (id && await replay(id)) || conflict()

    return json({ discussion: view(row, user.userId), message: "内容已提交，等待审核" }, 201)
  } catch {
    return json({ error: "暂时无法确认提交结果，请先刷新评论。" }, 503)
  }
}
