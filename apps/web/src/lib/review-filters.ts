export type ReviewSort = "latest" | "useful"
export type ReviewFilter = { filter: "all" | "low" | "salary"; tag: string }
export type ReviewSelection = ReviewFilter & { sort: ReviewSort }
export type ReviewQuery = Record<string, string | string[] | undefined>

export const salaryWords = /薪资|薪酬|工资|调薪|涨薪|奖金|年终奖|兑现/

export function reviewSelection(query: ReviewQuery): ReviewSelection {
  const sort = query.sort === "latest" ? "latest" : "useful"
  const filter = query.filter === "low" || query.filter === "salary" ? query.filter : "all"
  const tag = typeof query.tag === "string" && query.tag.length <= 40 && !query.tag.includes("\0") ? query.tag.trim() : ""
  return { sort, filter, tag }
}

export function reviewParams({ sort, filter, tag }: ReviewSelection) {
  const query = new URLSearchParams()
  if (sort === "latest") query.set("sort", sort)
  if (filter !== "all") query.set("filter", filter)
  if (tag) query.set("tag", tag)
  return query.toString()
}
