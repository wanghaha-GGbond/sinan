import crypto from "node:crypto"

import { NextRequest, NextResponse } from "next/server"
import { and, desc, eq, isNull } from "drizzle-orm"
import { z } from "zod"

import { companies } from "@/db/schema/companies"
import { departments } from "@/db/schema/departments"
import { promiseRecords } from "@/db/schema/promise-records"
import { users } from "@/db/schema/users"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { hasAttackWord, hasSensitive } from "@/lib/content-guard"
import { checkPersistentRateLimit } from "@/lib/server/persistent-rate-limit"
import { getAuthUserFromRequest, requireAuthUser } from "@/lib/server/auth"
import { unblocked } from "@/lib/server/forum-inbox"
import { getOrCreateAnonymousProfile } from "@/lib/server/anonymous-profile"
import { toPublicPromiseRecord } from "@/lib/server/promise-record-view"

const submissionSchema = z.object({
  companyId: z.uuid(),
  departmentId: z.uuid().nullable().optional(),
  promiseCategory: z.enum(["薪酬", "晋升", "工作地点", "岗位职责", "奖金", "其他"]),
  promiseText: z.string().trim().min(5).max(160),
  promiseDate: z.iso.date(),
  outcomeText: z.string().trim().min(5).max(160),
  outcomeStatus: z.enum(["kept", "partial", "broken"]),
  evidenceType: z.enum(["offer", "email", "chat", "policy", "other"]),
  evidenceReference: z.string().trim().min(3).max(300),
})

export async function POST(request: NextRequest) {
  let authUser
  try {
    authUser = await requireAuthUser(request)
  } catch (error) {
    if (error instanceof Response) return error
    throw error
  }
  if (!matchesFormOwner(request, authUser.userId, request.headers.get("x-sinan-client") === "ios")) {
    return NextResponse.json({ error: ownerChanged }, { status: 409, headers: { "Cache-Control": "no-store" } })
  }
  if (Number(request.headers.get("content-length")) > 16_384) {
    return NextResponse.json({ error: "提交内容过长" }, { status: 413 })
  }
  const parsed = submissionSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "提交内容不完整" },
      { status: 400 }
    )
  }

  try {
    const { db } = await import("@/db/client")
    const [user] = await db
      .select({ trustLevel: users.trustLevel })
      .from(users)
      .where(eq(users.id, authUser.userId))
      .limit(1)
    if (!user || user.trustLevel < 2) {
      return NextResponse.json({ error: "当前账号需达到 L2 才能提交承诺记录" }, { status: 403 })
    }

    const data = parsed.data
    if (data.promiseDate > new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)) {
      return NextResponse.json({ error: "承诺日期不能晚于今天" }, { status: 400 })
    }
    if ([data.promiseText, data.outcomeText, data.evidenceReference].some(s => hasSensitive(s) || hasAttackWord(s))) {
      return NextResponse.json({ error: "请移除个人信息及攻击性内容" }, { status: 400 })
    }
    const limit = await checkPersistentRateLimit("promise-submit:" + authUser.userId, { maxRequests: 5, windowSeconds: 86_400 })
    if (!limit.allowed) return NextResponse.json({ error: "请稍后再提交" }, { status: 429 })
    const [company] = await db
      .select({ id: companies.id })
      .from(companies)
      .where(and(eq(companies.id, data.companyId), eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt)))
      .limit(1)
    if (!company) return NextResponse.json({ error: "公司不存在" }, { status: 404 })

    if (data.departmentId) {
      const [department] = await db
        .select({ id: departments.id })
        .from(departments)
        .where(
          and(
            eq(departments.id, data.departmentId),
            eq(departments.companyId, data.companyId), eq(departments.status, "active")
          )
        )
        .limit(1)
      if (!department) return NextResponse.json({ error: "部门不属于该公司" }, { status: 400 })
    }

    const anonymousProfile = await getOrCreateAnonymousProfile({
      userId: authUser.userId,
      scope: { scopeType: "company", scopeId: data.companyId },
      role: "anonymous",
    })
    const fingerprint = crypto
      .createHash("sha256")
      .update(`${data.evidenceType}:${data.evidenceReference}`)
      .digest("hex")

    const [record] = await db
      .insert(promiseRecords)
      .values({
        companyId: data.companyId,
        departmentId: data.departmentId ?? null,
        authorUserId: authUser.userId,
        anonymousProfileId: anonymousProfile.id,
        promiseCategory: data.promiseCategory,
        promiseText: data.promiseText,
        promiseDate: data.promiseDate,
        outcomeText: data.outcomeText,
        outcomeStatus: data.outcomeStatus,
        evidenceType: data.evidenceType,
        evidenceFingerprint: fingerprint,
        status: "pending_review",
      })
      .returning({ id: promiseRecords.id, status: promiseRecords.status })

    return NextResponse.json({ record }, { status: 201, headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("POST /api/promise-records failed", error instanceof Error ? error.name : "error")
    return NextResponse.json({ error: "提交暂时不可用" }, { status: 503 })
  }
}

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" }
  const companyId = new URL(request.url).searchParams.get("companyId")
  if (!companyId || !z.uuid().safeParse(companyId).success) return NextResponse.json({ error: "公司编号无效" }, { status: 400, headers })

  try {
    const signed = request.headers.has("authorization") || request.headers.has("x-sinan-form-owner")
    const viewer = signed || request.headers.has("cookie")
      ? await getAuthUserFromRequest(request instanceof NextRequest ? request : new NextRequest(request), { reportUnavailable: true })
      : null
    if (!viewer && signed) return NextResponse.json({ error: "请重新登录" }, { status: 401, headers })
    if (viewer && !matchesFormOwner(request, viewer.userId, request.headers.get("x-sinan-client") === "ios")) {
      return NextResponse.json({ error: ownerChanged }, { status: 409, headers })
    }
    const { db } = await import("@/db/client")
    const [company] = await db.select({ id: companies.id }).from(companies).where(and(
      eq(companies.id, companyId), eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt),
    )).limit(1)
    if (!company) return NextResponse.json({ error: "公司暂不可用" }, { status: 404, headers })
    const rows = await db
      .select()
      .from(promiseRecords)
      .where(
        and(
          eq(promiseRecords.companyId, companyId),
          eq(promiseRecords.status, "visible"),
          isNull(promiseRecords.deletedAt),
          unblocked(viewer?.userId, promiseRecords.authorUserId),
        )
      )
      .orderBy(desc(promiseRecords.promiseDate), desc(promiseRecords.id))
      .limit(50)
    return NextResponse.json(
      { records: rows.map(toPublicPromiseRecord), ...(viewer ? {
        myIds: rows.filter(row => row.authorUserId === viewer.userId).map(row => row.id),
      } : {}) },
      { headers },
    )
  } catch {
    return NextResponse.json({ error: "承诺记录暂时无法加载" }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
