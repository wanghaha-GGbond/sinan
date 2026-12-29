import { and, desc, eq, isNull } from "drizzle-orm"
import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"

import { promiseRecords } from "@/db/schema/promise-records"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { getAuthUserFromRequest } from "@/lib/server/auth"

const headers = { "Cache-Control": "private, no-store" }

// Only return a receipt. Neither private evidence nor staff notes belong
// in a user's receipt, even if the original public text has been withdrawn.
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUserFromRequest(request, { reportUnavailable: true })
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401, headers })
    if (!matchesFormOwner(request, user.userId, true)) return NextResponse.json({ error: ownerChanged }, { status: 409, headers })
    const companyId = request.nextUrl.searchParams.get("companyId")
    if (!companyId || !z.uuid().safeParse(companyId).success) return NextResponse.json({ error: "公司编号无效" }, { status: 400, headers })
    const { db } = await import("@/db/client")
    const records = await db.select({
      id: promiseRecords.id, status: promiseRecords.status, category: promiseRecords.promiseCategory,
      date: promiseRecords.promiseDate, submittedAt: promiseRecords.createdAt,
    }).from(promiseRecords).where(and(
      eq(promiseRecords.companyId, companyId), eq(promiseRecords.authorUserId, user.userId), isNull(promiseRecords.deletedAt),
    )).orderBy(desc(promiseRecords.createdAt), desc(promiseRecords.id)).limit(10)
    return NextResponse.json({ companyId, records }, { headers })
  } catch {
    return NextResponse.json({ error: "暂时无法读取提交记录" }, { status: 503, headers })
  }
}
