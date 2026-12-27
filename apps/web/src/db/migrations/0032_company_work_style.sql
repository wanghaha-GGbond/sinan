-- Optional, independent from star averages. Keep the four observations on
-- the existing one-row-per-company-and-member rating, with no free text.
ALTER TABLE "company_ratings" ADD COLUMN "work_style" jsonb,
  ADD CONSTRAINT "company_ratings_work_style_valid" CHECK (
    "work_style" IS NULL OR coalesce(
      jsonb_typeof("work_style") = 'object'
      AND "work_style" - ARRAY['pace', 'management', 'growth', 'collaboration'] = '{}'::jsonb
      AND "work_style" ->> 'pace' IN ('R', 'S')
      AND "work_style" ->> 'management' IN ('P', 'F')
      AND "work_style" ->> 'growth' IN ('G', 'B')
      AND "work_style" ->> 'collaboration' IN ('C', 'I'),
      FALSE
    )
  );
