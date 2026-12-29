-- Keep the same view identity, grants and sample-selection rules. Postgres
-- cannot change a column's type while a view refers to it. Detach the rule
-- only inside this atomic statement, including when run via plain psql.
DO $migration$
DECLARE
  samples_query text := pg_get_viewdef('company_rating_samples'::regclass);
BEGIN
  CREATE OR REPLACE VIEW company_rating_samples AS
    SELECT NULL::uuid AS company_id, NULL::numeric AS score,
      NULL::jsonb AS dimensions, NULL::timestamptz AS submitted_at WHERE false;

  -- No fixed scale: rounding before the CHECK would turn 4.49 into 4.5.
  ALTER TABLE company_ratings
    DROP CONSTRAINT company_ratings_stars_check,
    ALTER COLUMN stars TYPE numeric USING stars::numeric,
    ADD CONSTRAINT company_ratings_half_stars CHECK (
      stars IN (0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5)
    );

  EXECUTE 'CREATE OR REPLACE VIEW company_rating_samples AS ' || samples_query;
END;
$migration$;
