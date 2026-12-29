import { sql, type SQL } from "drizzle-orm"
import journal from "@/db/migrations/meta/_journal.json"

const latest = journal.entries[journal.entries.length - 1]
export const readinessContract = { migration: latest.tag, authContract: 2 } as const

/** No user data is read. Missing migrations or columns must fail closed. */
export async function verifyReadinessSchema(execute: (query: SQL) => Promise<{ rows: unknown[] }>) {
  // One round trip. Postgres resolves every table and column before planning
  // away the empty subqueries. Only the migration journal can return a row.
  const result = await execute(sql`
    select id from drizzle.__drizzle_migrations
    where created_at = ${latest.when}
    and exists (
      select 1 from pg_attribute a join pg_constraint c
        on c.conrelid = a.attrelid and a.attnum = any(c.conkey)
      where a.attrelid = 'company_ratings'::regclass and a.attname = 'stars'
        and a.atttypid = 'numeric'::regtype and a.atttypmod = -1 and a.attnotnull
        and c.conname = 'company_ratings_half_stars' and c.contype = 'c' and c.convalidated
    )
    and not exists (
      select u.session_version, u.email_verified_at, t.token_hash, t.session_version, t.expires_at,
      r.count, r.reset_at, c.code_hash, c.attempts, c.delivered_at, c.expires_at,
      p.day, p.energy, p.pressure, p.work_minutes, p.company_id, p.end_minute
      from users u, password_reset_tokens t, security_rate_limits r, registration_codes c, pulse_checkins p where false
    )
    and not exists (
      select r.user_id, r.stars, r.dimensions, r.work_style, s.score, s.dimensions, s.submitted_at, c.user_id, c.left_id, c.right_id, c.focus
      from company_ratings r, company_rating_samples s, saved_company_comparisons c where false
    )
    and not exists (
      select p.user_id, p.company_id, p.proof, p.position, p.joined_at, p.status, m.author_id, m.request_id, m.parent_id, m.status, i.post_id, i.image
      from workplace_passes p, workplace_messages m, forum_photos i where false
    )
    and not exists (
      select c.visible_to_public, c.visible_to_author, c.author_user_id, e.actor_role, e.reason, e.note, b.blocker_user_id
      from review_discussions c, discussion_moderation_events e, review_author_blocks b where false
    )
    and not exists (
      select d.status, r.department_id, r.rating_dimensions, p.status, p.evidence_fingerprint,
        p.moderation_reason, s.sample_count, e.event_date
      from departments d, reviews r, promise_records p, company_sentiment_daily s, company_events e where false
    )
    and not exists (
      select f.status, f.company_id, f.request_id, r.post_id, r.request_id, r.parent_reply_id, v.user_id, s.company_id, p.reason, e.to_status, n.recipient_id, n.read_at, n.feedback
      from forum_posts f, forum_replies r, forum_votes v, forum_follows s, forum_reports p, forum_moderation_events e, forum_notifications n where false
    )
    and not exists (
      select s.status, s.request_id, s.guest_consent_confirmed, s.recap_consent_confirmed, s.private_instructions,
        s.selection_mode, s.min_bid_points, s.points_settled_at, a.user_id, a.request_id, a.question, a.status, a.bid_points, a.points_state, e.actor_user_id
      from dialogue_sessions s, dialogue_applications a, dialogue_audit_events e where false
    )
    and not exists (
      select a.available, a.frozen, e.operation_key, e.available_delta, e.frozen_delta, e.available_after, e.frozen_after
      from point_accounts a, point_entries e where false
    )
    limit 1
  `)
  if (result.rows.length !== 1) throw new Error("Required migration is missing")
}
