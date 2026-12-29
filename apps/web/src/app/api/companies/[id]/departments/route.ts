import { NextResponse } from "next/server"
import { and, asc, eq, isNull } from "drizzle-orm"
import { z } from "zod"
import { companies } from "@/db/schema/companies"
import { departments } from "@/db/schema/departments"
import { getDepartmentInsights } from "@/lib/server/department-insights"

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "公司编号无效" }, { status: 400 })
  try {
    const { db } = await import("@/db/client")
    const [company] = await db.select({ id: companies.id }).from(companies).where(and(
      eq(companies.id, id), eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt),
    )).limit(1)
    if (!company) return NextResponse.json({ error: "公司暂不可用" }, { status: 404 })
    // The editor needs only the directory. Public aggregates always go through
    // the same independent-author threshold as the web company page.
    const result = new URL(request.url).searchParams.get("insights") === "1"
      ? { insights: await getDepartmentInsights(id, { strict: true }) }
      : { departments: await db.select({ id: departments.id, name: departments.name }).from(departments)
        .where(and(eq(departments.companyId, id), eq(departments.status, "active"))).orderBy(asc(departments.name)) }
    return NextResponse.json({ companyId: id, ...result }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ error: "部门数据暂时无法读取" }, { status: 503 })
  }
}
