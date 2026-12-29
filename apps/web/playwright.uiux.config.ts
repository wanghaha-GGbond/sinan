import { defineConfig, devices } from "@playwright/test"

// A loopback-only visual fixture server. Never reuse a developer/production DB.
export default defineConfig({
  testDir: "./tests",
  testMatch: ["cbti-ui.spec.ts", "company-compare.spec.ts", "company-following.spec.ts", "saved-comparison.spec.ts", "auth-session-ui.spec.ts", "points-ui.spec.ts", "dialogue-ui.spec.ts", "community-design.spec.ts", "community-reading.spec.ts", "forum-return.spec.ts", "thread-mobile.spec.ts", "post-draft.spec.ts", "personal-navigation.spec.ts", "personal-ratings.spec.ts", "forum-ui.spec.ts", "research-results.spec.ts", "company-ux.spec.ts", "company-controls.spec.ts", "company-review-filters.spec.ts", "review-report-privacy.spec.ts", "company-rating-flow.spec.ts", "pulse-ui.spec.ts", "scoring-flow.spec.ts", "uiux-v1.spec.ts", "account-onboarding.spec.ts", "copy-interactions.spec.ts", "navigation-performance.spec.ts", "company-logo-ui.spec.ts", "planet-loading.spec.ts", "ui-foundations.spec.ts", "glassdoor-redesign.spec.ts", "community-ui.spec.ts", "login-theme.spec.ts"],
  timeout: 60_000,
  workers: 1,
  outputDir: "./test-results/uiux-v1",
  reporter: "line",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:3108",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    // Exercise the production bundle: dev HMR can reload during interactions
    // and turn a working client navigation into a flaky registration test.
    command: "npm run build && npm run start -- --hostname 127.0.0.1 --port 3108",
    url: "http://127.0.0.1:3108/api/health/live",
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      DATABASE_URL: "", DATABASE_ADAPTER: "pg", AUTH_SECRET: "uiux-fixture-only-not-a-production-secret",
      CRON_SECRET: "", RESEND_API_KEY: "", MAIL_PROVIDER: "disabled",
      SUPPORT_EMAIL: "",
      NEXT_PUBLIC_APP_ENV: "development", NEXT_PUBLIC_API_ENABLED: "true", NEXT_PUBLIC_PULSE_ENABLED: "true",
      NEXT_PUBLIC_DIALOGUE_ENABLED: "true",
      DIALOGUE_ENABLED: "true",
      NEXT_PUBLIC_POINTS_ENABLED: "true", POINTS_ENABLED: "true",
      NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3108", NEXT_PUBLIC_ICP_FILING_NUMBER: "",
      ALLOW_DEV_AUTH: "true", INVITE_REQUIRED: "true", LAUNCH_SCOPE_ONLY: "true",
    },
  },
})
