ALTER TABLE forum_replies ADD COLUMN IF NOT EXISTS parent_reply_id uuid REFERENCES forum_replies(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS forum_reply_parent_idx ON forum_replies(parent_reply_id) WHERE parent_reply_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS forum_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CONSTRAINT forum_notification_kind CHECK (kind IN ('moderation','reply')),
  post_id uuid NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  reply_id uuid REFERENCES forum_replies(id) ON DELETE CASCADE,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  read_at timestamptz,
  feedback text CONSTRAINT forum_notification_feedback CHECK (feedback IN ('privacy','conduct','context','promotion')),
  CONSTRAINT forum_notification_reply CHECK (kind <> 'reply' OR reply_id IS NOT NULL),
  CONSTRAINT forum_notification_target_idx UNIQUE NULLS NOT DISTINCT (recipient_id, kind, post_id, reply_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS forum_inbox_idx ON forum_notifications(recipient_id, created_at DESC, id DESC);
