// Packaged next to OpenNext by cloudflare-release.mjs. Never cache a
// request/response or serve an HTML document to the Next flight protocol.
import next from "./worker.js"
import documents from "./public-documents.json"
import { securityHeaders } from "./security-headers.mjs"
export * from "./worker.js"

const headers = Object.fromEntries(securityHeaders(true))
const vary = "RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch, Next-Url, Accept"

export default {
  fetch(request, env, ctx) {
    if (request.method === "GET" || request.method === "HEAD") {
      const url = new URL(request.url)
      const h = request.headers
      if (!h.has("upgrade") && !h.has("next-action") && !h.has("next-router-segment-prefetch")) {
        const document = documents[url.pathname]
        const flight = h.get("rsc") === "1"
        const html = !h.has("rsc") && !url.searchParams.has("_rsc") && !h.has("next-router-prefetch") &&
          !h.has("next-router-state-tree") && !h.get("accept")?.includes("text/x-component")
        if (document && (html || flight)) {
          // Full-page Flight payloads come from the same immutable Next build.
          // Segment requests and server actions still need the framework.
          const type = flight ? "text/x-component" : "text/html"
          return new Response(request.method === "HEAD" ? null : flight ? document.flight : document.html, {
            headers: { ...headers, "content-type": type + "; charset=utf-8", "cache-control": "private, no-store", vary },
          })
        }
        // No session lookup is possible without a cookie or bearer header.
        if (html && url.pathname === "/api/auth/me" && !h.has("cookie") && !h.has("authorization")) {
          return new Response(request.method === "HEAD" ? null : '{"user":null}', {
            headers: { ...headers, "content-type": "application/json", "cache-control": "private, no-store" },
          })
        }
      }
    }
    return next.fetch(request, env, ctx)
  },
}
