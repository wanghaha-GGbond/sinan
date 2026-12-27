const { defineConfig } = require("@playwright/test")

module.exports = defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 12_000 },
  use: {
    baseURL: "https://app.example.test",
    locale: "zh-CN",
    serviceWorkers: "block",
    viewport: { width: 320, height: 700 },
    isMobile: true,
    hasTouch: true,
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
  },
})
