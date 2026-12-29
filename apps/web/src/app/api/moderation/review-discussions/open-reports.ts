import { and, eq, sql } from "drizzle-orm"
import { discussionModerationEvents as events } from "@/db/schema/discussion-moderation-events"

// A moderator decision closes every report up to the time of that decision.
// Reviewers and reporters lock the same discussion and use the database clock.
export const openReports = and(
  eq(events.actorRole, "system"), eq(events.reason, "user_report"),
  sql`not exists (select 1 from discussion_moderation_events decision
    where decision.discussion_id = ${events.discussionId}
      and decision.actor_role = 'moderator'
      and decision.created_at >= ${events.createdAt})`,
)
