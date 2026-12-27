import { expect, type Page } from "@playwright/test"

// Enter the real in-page login flow. A document reload cannot recover
// a guest draft, and merely changing the session is not consent to import it.
export async function signInWithGuestPost(page: Page, body: string) {
  const before = await page.evaluate(() => JSON.stringify([history.state, sessionStorage, localStorage]))
  expect(before).not.toContain(body)
  const user = { id: "signed-in", role: "user" }
  await page.route("**/api/auth/login", route => route.fulfill({ json: { user } }))
  await page.route("**/api/auth/me", route => route.fulfill({ json: { user } }))
  await page.locator("#login-email").fill("reader@example.test")
  await page.locator("#login-password").fill("only-for-local-tests")
  await page.locator('form button[type="submit"]').click()
}
