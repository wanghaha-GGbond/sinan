// A published headcount takes precedence over all category exceptions.
const priority = new Set(["央企", "大型国企", "上市公司", "在华外企", "独角兽", "国际学校"])

export function eligible(row) {
  if (row.employeeCount == null) return row.categories?.some(tag => priority.has(tag)) ?? false
  return Number.isSafeInteger(row.employeeCount) && row.employeeCount >= 100 && Boolean(row.countSource)
}

export function publicSize(row) {
  if (!eligible(row) || row.employeeCount == null) return null
  return (row.countQualifier ?? "") + row.employeeCount.toLocaleString("en-US") + " 人"
}

export function directoryTerms(row) {
  const terms = new Set([...(row.aliases ?? []), ...(row.categories ?? [])])
  if (terms.has("大型国企")) terms.add("国企")
  if (terms.has("在华外企")) terms.add("外企")
  if (row.stock) terms.add("A股")
  return [...terms]
}
