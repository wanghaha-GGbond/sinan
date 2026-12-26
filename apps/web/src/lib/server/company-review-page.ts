import { and, asc, desc, eq, getTableColumns, inArray, isNull, notExists, or, sql } from "drizzle-orm"
import { z } from "zod"
import { reviews } from "@/db/schema/reviews"
import { reviewAuthorBlocks as blocks } from "@/db/schema/review-author-blocks"
import { publicReviewCompanyCondition } from "./review-visibility"
import { getPublicReviewMetadata } from "./public-review-query"
import { salaryWords, type ReviewSort, type ReviewFilter, type ReviewSelection } from "@/lib/review-filters"

type Cursor = { at: string; id: string; votes: number }

// Keep existing unfiltered links valid. Filtered page boundaries are only
// meaningful within the same company, category, tag and sort.
function prefix(companyId: string, { filter, tag }: ReviewFilter) {
  return filter === "all" && !tag ? "" : JSON.stringify([companyId, filter, tag]) + "|"
}

export function parseReviewCursor(sort: ReviewSort, raw: string, companyId: string, filters: ReviewFilter): Cursor | null {
  if (raw.length > 640 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null
  try {
    const value = Buffer.from(raw, "base64url").toString("utf8")
    const scope = prefix(companyId, filters)
    if (!value.startsWith(scope)) return null
    const parts = value.slice(scope.length).split("|")
    if (parts.length !== (sort === "useful" ? 3 : 2)) return null
    const count = sort === "useful" ? parts.shift()! : "0"
    const [stamp, id] = parts
    if (!/^\d+$/.test(count) || !Number.isSafeInteger(Number(count)) || Number(count) > 2147483647 || !z.uuid().safeParse(id).success) return null
    // Accept older millisecond timestamps on saved links as well.
    const at = /^\d{1,15}$/.test(stamp) ? new Date(Number(stamp)).toISOString() : stamp
    if (!z.iso.datetime().safeParse(at).success) return null
    return { at, id, votes: Number(count) }
  } catch {
    return null
  }
}

// Restrict matches to what the reader can actually see. In particular,
// searching must never reveal a word that was removed by moderation.
function publicMatch({ filter, tag }: ReviewFilter) {
  const visibleContent = sql`case when ${reviews.status} = 'limited_visible'
    then ${reviews.maskedContent} else ${reviews.content} end`
  const salary = sql`concat_ws(' ', ${reviews.title}, coalesce(${visibleContent}, ${reviews.summary}))
    ~ ${salaryWords.source}`
  // Match the first eight non-empty string tags exposed by the public view.
  // Legacy questionnaire data may not contain an array at all.
  const tags = sql`${reviews.questionnaire}->'tags'`
  const hasTag = tag ? sql`exists (
    select 1 from (
      select left(btrim(t.item #>> '{}', E' \\t\\r\\n　'), 40) as label
      from jsonb_array_elements(case when jsonb_typeof(${tags}) = 'array' then ${tags} else '[]'::jsonb end)
        with ordinality as t(item, position)
      where jsonb_typeof(t.item) = 'string' and btrim(t.item #>> '{}', E' \\t\\r\\n　') <> ''
      order by t.position limit 8
    ) visible_tags where label = ${tag}
  )` : undefined
  return and(filter === "low" ? sql`${reviews.directionScore} <= 6.5` : filter === "salary" ? salary : undefined, hasTag)
}

function pageScope(db: typeof import("@/db/client").db, companyId: string, filters: ReviewFilter, viewerId?: string) {
  // Exclude blocked authors before LIMIT so neither empty pages nor cursors
  // expose matches for their posts, even when an entire first batch is blocked.
  const allowed = viewerId ? notExists(db.select({ id: blocks.id }).from(blocks).where(and(
    eq(blocks.blockerUserId, viewerId), or(
      eq(blocks.blockedAuthorUserId, reviews.authorUserId),
      eq(blocks.blockedAnonymousProfileId, reviews.anonymousProfileId),
      eq(blocks.blockedAuthorFingerprintHash, reviews.authorFingerprintHash),
    ),
  ))) : undefined
  return and(
    eq(reviews.companyId, companyId),
    inArray(reviews.status, ["visible", "limited_visible"]),
    isNull(reviews.deletedAt),
    publicReviewCompanyCondition(), allowed, publicMatch(filters),
  )
}

// SSR and API pagination share the same ordering, visibility and cursor.
// Never serialize these rows directly. Public views apply masking and remove identifiers.
export async function companyReviewPage(companyId: string, sort: ReviewSort, limit: number,
  viewer: Promise<{ userId: string } | null>, cursor?: Cursor | null,
  filters: ReviewFilter = { filter: "all", tag: "" }) {
  const [{ db }, user] = await Promise.all([import("@/db/client"), viewer])
  const after = !cursor ? undefined : sort === "latest"
    ? sql`(${reviews.createdAt}, ${reviews.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
    : sql`(${reviews.usefulCount}, ${reviews.createdAt}, ${reviews.id}) < (${cursor.votes}::int, ${cursor.at}::timestamptz, ${cursor.id}::uuid)`
  const order = [desc(reviews.createdAt), desc(reviews.id)]
  if (sort === "useful") order.unshift(desc(reviews.usefulCount))
  const rows = await db.select({
    ...getTableColumns(reviews),
    // JavaScript Date truncates microseconds at a page boundary.
    cursorTime: sql<string>`to_char(${reviews.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
  }).from(reviews).where(and(
    pageScope(db, companyId, filters, user?.userId), after,
  )).orderBy(...order).limit(limit + 1)
  const visibleRows = rows.slice(0, limit), last = visibleRows.at(-1)
  const metadata = await getPublicReviewMetadata(visibleRows, user?.userId)
  const nextCursor = rows.length > limit && last
    ? Buffer.from(prefix(companyId, filters) + [...(sort === "useful" ? [last.usefulCount] : []), last.cursorTime, last.id].join("|")).toString("base64url")
    : null
  return { visibleRows, metadata, nextCursor }
}

export type ReviewLink = {
  id: string; shortComment: string; jobCategory: string; helpful: number; score: number
}

// Seek on either side of the actual row, even hundreds of reviews into a
// filtered list. Keep the database timestamp at its full precision and only
// read the five public fields used for links, never another batch of bodies.
export async function companyReviewNeighbors(companyId: string, reviewId: string, selection: ReviewSelection, viewerId?: string) {
  const { db } = await import("@/db/client")
  const scope = pageScope(db, companyId, selection, viewerId)
  const useful = selection.sort === "useful"
  const rank = useful
    ? sql`(${reviews.usefulCount}, ${reviews.createdAt}, ${reviews.id})`
    : sql`(${reviews.createdAt}, ${reviews.id})`
  const anchor = sql`(select ${useful ? sql`r.useful_count,` : sql``} r.created_at, r.id
    from reviews r where r.id = ${reviewId}::uuid and r.company_id = ${companyId}::uuid)`
  function nearby(previous: boolean) {
    const order = previous ? asc : desc
    const columns = [order(reviews.createdAt), order(reviews.id)]
    if (useful) columns.unshift(order(reviews.usefulCount))
    return db.select({
      id: reviews.id, shortComment: reviews.title, helpful: reviews.usefulCount,
      jobCategory: sql<string>`coalesce(${reviews.jobTitle}, '')`,
      score: sql<number>`${reviews.directionScore}::float`,
    }).from(reviews).where(and(scope, previous ? sql`${rank} > ${anchor}` : sql`${rank} < ${anchor}`))
      .orderBy(...columns).limit(4)
  }
  const [previous, next] = await Promise.all([nearby(true), nearby(false)])
  return neighborLinks(previous, next)
}

export function neighborLinks(previous: ReviewLink[], next: ReviewLink[]) {
  return { prevReview: previous[0], nextReview: next[0], related: [...next.slice(1), ...previous.slice(1)].slice(0, 3) }
}
