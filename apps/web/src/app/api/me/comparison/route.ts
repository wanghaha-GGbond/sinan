import { and, eq, inArray, isNull } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import type { NextRequest } from "next/server"
import { z } from "zod"
import { ratingDimensionKeys } from "@sinan/shared"
import { companies } from "@/db/schema/companies"
import { savedComparisons } from "@/db/schema/saved-company-comparisons"
import { users } from "@/db/schema/users"
import { matchesFormOwner, ownerChanged } from "@/lib/form-owner"
import { ForumError } from "@/lib/forum"
import { forumJson, forumRoute, forumUser, limitForumWrite, readForumJson } from "@/lib/server/forum-http"

const selection = z.object({
  left: z.guid().toLowerCase(),
  right: z.guid().toLowerCase(),
  focus: z.enum(ratingDimensionKeys),
}).strict().refine(pair => pair.left !== pair.right, "请选择两家不同的公司")

async function owner(request: NextRequest) {
  const user = await forumUser(request)
  if (!matchesFormOwner(request, user.userId, true)) throw new ForumError(409, ownerChanged)
  return user
}

export function GET(request: NextRequest) {
  return forumRoute(async () => {
    const { userId } = await owner(request)
    const { db } = await import("@/db/client")
    const a = alias(companies, "a"), b = alias(companies, "b")
    // Resolve names on read so a renamed or delisted company never leaves a stale profile.
    const [comparison] = await db.select({
      left: a.id, leftName: a.name, right: b.id, rightName: b.name, focus: savedComparisons.focus,
    }).from(savedComparisons)
      .innerJoin(a, eq(savedComparisons.left, a.id))
      .innerJoin(b, eq(savedComparisons.right, b.id))
      .where(and(eq(savedComparisons.userId, userId),
        eq(a.reviewStatus, "reviewable"), isNull(a.deletedAt),
        eq(b.reviewStatus, "reviewable"), isNull(b.deletedAt)))
    return forumJson({ comparison: comparison ?? null })
  })
}

export function PUT(request: NextRequest) {
  return forumRoute(async () => {
    const user = await owner(request)
    const pair = await readForumJson(request, selection, 1024)
    await limitForumWrite(request, user.userId, "save-comparison", 120)
    const { db } = await import("@/db/client")
    const comparison = await db.transaction(async tx => {
      // Account deletion takes the same row first. A pending save must not
      // recreate a private selection after the account has been erased.
      const [active] = await tx.select({ id: users.id }).from(users).where(and(
        eq(users.id, user.userId), eq(users.status, "active"), isNull(users.deletedAt),
        eq(users.sessionVersion, user.sessionVersion ?? 0),
      )).for("update")
      if (!active) throw new ForumError(409, ownerChanged)
      const visible = await tx.select({ id: companies.id, name: companies.name }).from(companies)
        .where(and(inArray(companies.id, [pair.left, pair.right]), eq(companies.reviewStatus, "reviewable"), isNull(companies.deletedAt)))
        .for("share")
      const left = visible.find(row => row.id === pair.left)
      const right = visible.find(row => row.id === pair.right)
      if (!left || !right) throw new ForumError(404, "有公司已不可用，请重新选择")
      await tx.insert(savedComparisons).values({ userId: user.userId, ...pair })
        .onConflictDoUpdate({ target: savedComparisons.userId, set: pair })
      return { ...pair, leftName: left.name, rightName: right.name }
    })
    return forumJson({ comparison })
  })
}

export function DELETE(request: NextRequest) {
  return forumRoute(async () => {
    const { userId } = await owner(request)
    await limitForumWrite(request, userId, "save-comparison", 120)
    const { db } = await import("@/db/client")
    await db.delete(savedComparisons).where(eq(savedComparisons.userId, userId))
    return forumJson({ comparison: null })
  })
}
