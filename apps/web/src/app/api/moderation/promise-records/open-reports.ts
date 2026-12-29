import { and, eq, sql } from "drizzle-orm"
import { moderationEvents as events } from "@/db/schema/moderation-events"

// Reports and decisions serialize on the same promise row. The latest decision
// closes older reports only, so a later report can put the record back in review.
export const pendingReports = and(
  eq(events.entityType, "promise_report"), eq(events.actorRole, "user"),
  eq(events.fromStatus, "visible"), eq(events.toStatus, "reported"),
  sql`not exists (select 1 from moderation_events decision
    where decision.entity_type = 'promise_report' and decision.entity_id = ${events.entityId}
      and decision.actor_role in ('moderator','admin') and decision.from_status = 'reported'
      and decision.to_status in ('dismissed','hidden') and decision.created_at >= ${events.createdAt})`,
)
