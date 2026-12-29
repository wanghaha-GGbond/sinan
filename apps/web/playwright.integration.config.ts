import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "./tests/integration",
  testMatch: ["ios-release.integration.spec.ts", "form-owner.integration.spec.ts", "review-visibility.integration.spec.ts", "points.integration.spec.ts", "dialogue.integration.spec.ts", "forum.integration.spec.ts", "workplaces.integration.spec.ts", "database-concurrency.spec.ts", "password-recovery.integration.spec.ts", "registration-codes.integration.spec.ts", "readiness.integration.spec.ts", "community-feed.integration.spec.ts", "company-statistics.integration.spec.ts", "saved-comparison.integration.spec.ts", "pulse.integration.spec.ts"],
  timeout: 30_000,
  workers: 1,
  outputDir: "./test-results/integration",
  reporter: "line",
})
