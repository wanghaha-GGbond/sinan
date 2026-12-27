-- Deliberately separate work history, confidential proof and conversations from public profiles.
CREATE TABLE workplace_passes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  relationship text NOT NULL CHECK (relationship IN ('current','former')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected','revoked')),
  proof text,
  joined_at timestamptz,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (user_id,company_id),
  CHECK ((status = 'pending') = (proof IS NOT NULL)),
  CHECK (joined_at IS NULL OR status = 'verified')
);
--> statement-breakpoint
CREATE INDEX workplace_passes_review ON workplace_passes(status,submitted_at);
--> statement-breakpoint
CREATE TABLE workplace_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  parent_id uuid REFERENCES workplace_messages(id) ON DELETE SET NULL,
  content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 2 AND 1500),
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','reported','hidden')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (author_id,request_id)
);
--> statement-breakpoint
CREATE INDEX workplace_messages_feed ON workplace_messages(company_id,status,created_at DESC,id DESC);
--> statement-breakpoint
CREATE TABLE forum_photos (
  post_id uuid PRIMARY KEY REFERENCES forum_posts(id) ON DELETE CASCADE,
  image text NOT NULL
);
