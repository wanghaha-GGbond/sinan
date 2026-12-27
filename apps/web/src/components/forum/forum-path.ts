// Keep the post address free of composer flags and sign-in tokens. The original
// filters let a reader return to the same list, including a company forum.
const filters = ["category", "feed", "sort", "companyId", "q"]

export function threadHref(postId: string, feed: string) {
  const { pathname, searchParams } = new URL(feed, "https://sinan.local")
  const query = new URLSearchParams()
  if (pathname.startsWith("/company/")) {
    query.set("forum", pathname.split("/")[2])
    if (/^\/company\/[^/]+$/.test(pathname)) query.set("from", "company")
  }
  for (const key of filters) {
    const value = searchParams.get(key)
    if (value) query.set(key, value)
  }
  return `/community/${postId}${query.size ? "?" + query : ""}`
}

export function feedHref(params: URLSearchParams) {
  const company = params.get("forum")
  const validCompany = company && /^[a-z0-9_-]+$/i.test(company)
  if (validCompany && params.get("from") === "company") return `/company/${company}`
  const path = validCompany ? `/company/${company}/community` : "/community"
  const query = new URLSearchParams()
  for (const key of filters) {
    const value = params.get(key)
    if (value) query.set(key, value)
  }
  return path + (query.size ? "?" + query : "")
}
