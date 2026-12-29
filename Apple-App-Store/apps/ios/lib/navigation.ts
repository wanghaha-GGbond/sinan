// Expo's useLocalSearchParams decodes each value again after the outer
// query has been parsed. Protect the nested path once per auth-screen hop.
export function authReturnParams(next: string) {
  return { next: next.replace(/%/g, "%25") }
}

export function getSafeAppPath(
  value: string | string[] | undefined,
  fallback = "/",
): string {
  const candidate = Array.isArray(value) ? value[0] : value
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//")) {
    return fallback
  }
  try {
    const base = "https://sinan.local"
    const target = new URL(candidate, base)
    if (target.origin !== base || target.pathname.startsWith("//")) return fallback
    return target.pathname + target.search + target.hash
  } catch {
    return fallback
  }
}
