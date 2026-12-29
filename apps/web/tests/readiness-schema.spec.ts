import { PgDialect } from "drizzle-orm/pg-core"
import { test, expect } from "@playwright/test"
import { readinessContract, verifyReadinessSchema } from "../src/lib/server/readiness-schema"

test("readiness checks every required table and column in a single round trip", async () => {
  let calls = 0
  await verifyReadinessSchema(async query => {
    calls++
    const statement = new PgDialect().sqlToQuery(query)
    expect(statement.params).toHaveLength(1)
    expect(statement.sql).toContain("drizzle.__drizzle_migrations")
    for (const table of ["users", "password_reset_tokens", "security_rate_limits", "registration_codes",
      "pulse_checkins", "company_ratings", "company_rating_samples", "forum_notifications", "forum_moderation_events",
      "workplace_passes", "workplace_messages", "forum_photos", "saved_company_comparisons", "r.work_style",
      "dialogue_sessions", "dialogue_applications", "dialogue_audit_events", "point_accounts", "point_entries"]) {
      expect(statement.sql).toContain(table)
    }
    expect(statement.sql).toContain("u.session_version")
    expect(statement.sql).toContain("e.frozen_after")
    expect(statement.sql).toContain("c.focus")
    expect(statement.sql).toContain("a.atttypid = 'numeric'::regtype")
    expect(statement.sql).toContain("company_ratings_half_stars")
    expect(statement.sql).toContain("c.convalidated")
    expect(statement.sql).toContain("s.dimensions")
    expect(statement.sql).toContain("p.proof")
    expect(statement.sql).toContain("i.image")
    expect(statement.sql.match(/where false/gi)).toHaveLength(8)
    return { rows: [{ id: 1 }] }
  })
  expect(calls).toBe(1)
  expect(readinessContract.authContract).toBe(2)
  expect(readinessContract.migration).toMatch(/^\d+_/)
})

test("missing columns and absent migrations still fail closed", async () => {
  await expect(verifyReadinessSchema(async () => ({ rows: [] }))).rejects.toThrow("Required migration is missing")
  for (const error of ["point_entries missing", "missing column"]) {
    await expect(verifyReadinessSchema(async () => { throw new Error(error) })).rejects.toThrow(error)
  }
})
