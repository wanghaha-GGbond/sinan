/**
 * Next.js proxy: apply request-dependent security headers.
 *
 * This remains request-scoped because the CSP differs between development
 * and production. Proxy runs in the Node.js runtime in Next.js 16.
 */

import { NextRequest, NextResponse } from "next/server"

import { isDeferredLaunchPath } from "@/lib/launch-scope"
import { isPulseEnabled } from "@/lib/pulse-feature"
import { isResearchPath, researchIsInternal } from "@/lib/research-visibility"
import { isDialoguePath } from "@/lib/dialogue-feature"
import { dialogueServerEnabled } from "@/lib/server/dialogue-feature"
import { pointsServerEnabled } from "@/lib/server/points-feature"

import { securityHeaders } from "@/lib/server/security-headers.mjs"

const isProd = process.env.NODE_ENV === "production"

function withSecurityHeaders(response: NextResponse): NextResponse {
  securityHeaders(isProd).forEach((value, key) => response.headers.set(key, value))
  return response
}

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  if (["/me/points", "/api/me/points", "/api/moderation/points"].some(base => path === base || path.startsWith(base + "/")) && !pointsServerEnabled()) {
    const response = path.startsWith("/api/") ? NextResponse.json({ error: "Not found" }, { status: 404 }) : NextResponse.rewrite(new URL("/__sinan_launch_not_found__", request.url), { status: 404 })
    response.headers.set("Cache-Control", "private, no-store")
    return withSecurityHeaders(response)
  }
  if (isDialoguePath(request.nextUrl.pathname) && !dialogueServerEnabled()) {
    const response = request.nextUrl.pathname.startsWith("/api/")
      ? NextResponse.json({ error: "Not found" }, { status: 404 })
      : NextResponse.rewrite(new URL("/__sinan_launch_not_found__", request.url), { status: 404 })
    response.headers.set("Cache-Control", "private, no-store")
    return withSecurityHeaders(response)
  }
  if (researchIsInternal() && isResearchPath(request.nextUrl.pathname)) {
    const response = request.nextUrl.pathname.startsWith("/api/")
      ? NextResponse.json({ error: "Not found" }, { status: 404 })
      : NextResponse.rewrite(new URL("/__sinan_launch_not_found__", request.url), { status: 404 })
    response.headers.set("Cache-Control", "private, no-store")
    return withSecurityHeaders(response)
  }
  const isPulsePath =
    request.nextUrl.pathname === "/pulse" ||
    request.nextUrl.pathname.startsWith("/pulse/")

  if (
    isPulsePath &&
    !isPulseEnabled({
      NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
      NEXT_PUBLIC_PULSE_ENABLED: process.env.NEXT_PUBLIC_PULSE_ENABLED,
    })
  ) {
    return withSecurityHeaders(
      NextResponse.rewrite(
        new URL("/__sinan_launch_not_found__", request.url),
        { status: 404 },
      ),
    )
  }

  if (isPulsePath) {
    return withSecurityHeaders(NextResponse.redirect(new URL("/me#work-records", request.url), 307))
  }

  if (
    process.env.LAUNCH_SCOPE_ONLY === "true" &&
    isDeferredLaunchPath(request.nextUrl.pathname)
  ) {
    if (!request.nextUrl.pathname.startsWith("/api/")) {
      // Keep deferred deep links inside the app shell. Rewriting to a missing
      // internal route lets Next render app/not-found.tsx while preserving the
      // requested URL and the required 404 status.
      return withSecurityHeaders(
        NextResponse.rewrite(
          new URL("/__sinan_launch_not_found__", request.url),
          { status: 404 },
        ),
      )
    }

    return withSecurityHeaders(
      NextResponse.json({ error: "Not found" }, { status: 404 }),
    )
  }

  return withSecurityHeaders(NextResponse.next())
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
}
