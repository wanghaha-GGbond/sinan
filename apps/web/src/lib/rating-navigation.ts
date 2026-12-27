/** Treat a URL score only as an editable draft, never as an accepted rating. */
export function ratingDraftScore(value: string | null): number | null {
  if (value === null || !/^(?:\d(?:\.\d)?|10(?:\.0)?)$/.test(value)) return null
  return Number(value)
}

export function ratingReviewHref(companyId: string, score: number): string {
  if (!Number.isFinite(score) || score < 0 || score > 10) throw new Error("Invalid rating draft")
  return `/submit/review?${new URLSearchParams({ companyId, directionScore: String(score) })}`
}

/** Allow only a known workplace entry and its editable relationship hint.
 * Never forward draft IDs, values, unrecognized roles or other query parameters. */
export function ratingEntry(pathname: string, search: Pick<URLSearchParams, "get">) {
  const fromWorkplace = search.get("from") === "workplace"
  const role = search.get("role")
  const preselected = fromWorkplace && (role === "current_employee" || role === "former_employee") ? role : ""
  const query = fromWorkplace ? "?from=workplace" + (preselected ? "&role=" + preselected : "") : ""
  return { fromWorkplace, preselected, returnPath: pathname + query }
}
