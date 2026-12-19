CREATE TABLE "company_ratings" (
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "role" text NOT NULL CHECK ("role" IN ('current_employee','former_employee','intern')),
  "stars" integer NOT NULL CHECK ("stars" BETWEEN 1 AND 5),
  "dimensions" jsonb NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("company_id","user_id")
);
--> statement-breakpoint
CREATE INDEX "company_ratings_mine" ON "company_ratings" ("user_id","updated_at" DESC);
--> statement-breakpoint
-- One score per employer and account. A standalone vote takes precedence
-- over that author's latest visible, attributed review. No author IDs are exposed.
CREATE VIEW company_rating_samples AS
  SELECT company_id, stars::numeric AS score, dimensions, updated_at AS submitted_at
  FROM company_ratings
  UNION ALL
  SELECT r.company_id, r.direction_score / 2, r.rating_dimensions, r.created_at
  FROM (
    SELECT DISTINCT ON (company_id, author_user_id)
      company_id, author_user_id, direction_score, rating_dimensions, created_at
    FROM reviews
    WHERE deleted_at IS NULL AND status IN ('visible','limited_visible') AND author_user_id IS NOT NULL
    ORDER BY company_id, author_user_id, created_at DESC, id DESC
  ) r
  WHERE NOT EXISTS (SELECT 1 FROM company_ratings s
    WHERE s.company_id = r.company_id AND s.user_id = r.author_user_id);
