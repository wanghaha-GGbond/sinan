// Packaged next to OpenNext by cloudflare-release.mjs. Never cache a
// request/response or serve an HTML document to the Next flight protocol.
import next from "./worker.js"
import documents from "./public-documents.json"
import { securityHeaders } from "./security-headers.mjs"
export * from "./worker.js"

const headers = Object.fromEntries(securityHeaders(true))
const vary = "RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch, Next-Url, Accept"

const worker = {
  fetch(request, env, ctx) {
    if (request.method === "GET" || request.method === "HEAD") {
      const url = new URL(request.url)
      const h = request.headers
      // Next 16 also requests a route tree before navigation. These static
      // pages already have a complete Flight response with the tree. Do not
      // advertise per-segment caching or substitute it for an actual segment.
      const segment = h.get("next-router-segment-prefetch")
      const tree = segment === "/_tree" && h.get("rsc") === "1" && h.get("next-router-prefetch") === "1"
      if (!h.has("upgrade") && !h.has("next-action") && (segment === null || tree)) {
        const document = documents[url.pathname]
        const flight = h.get("rsc") === "1"
        const html = !h.has("rsc") && !url.searchParams.has("_rsc") && !h.has("next-router-prefetch") &&
          !h.has("next-router-state-tree") && !h.get("accept")?.includes("text/x-component")
        if (document && (html || flight)) {
          // Full-page Flight payloads come from the same immutable Next build.
          // Individual segment requests and server actions still need the framework.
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

export default worker
