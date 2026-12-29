// Validate each public response against its company before displaying it.
// Never pass through raw reviews, author IDs, or untrusted event URLs.
export type Department = { id: string; name: string }
export const metrics = {
  pay_worth: "薪资兑现", growth: "成长空间", leader: "管理水平",
  overtime_truth: "工作生活平衡", promise_delivery: "诚信度",
}
export type Metric = keyof typeof metrics
export const metricKeys = Object.keys(metrics) as Metric[]
type Insight = Department & { authors: number; ratings: Record<Metric, number> }
type Week = { start: string; score: number; sampleCount: number }
export type Signals = {
  directory: Department[]
  insights: Insight[]
  sentiment: { weeks: Week[]; events: { date: string; title: string }[] }
}

function valid(ok: unknown): asserts ok {
  if (!ok) throw new Error("数据格式有误")
}

function record(value: unknown) {
  valid(typeof value === "object" && value !== null && !Array.isArray(value))
  return value as Record<string, unknown>
}

function department(value: unknown) {
  const { id, name } = record(value)
  valid(typeof id === "string" && !!id && typeof name === "string" && !!name.trim())
  return { id, name: name.trim() }
}

function calendar(value: unknown) {
  valid(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value))
  valid(new Date(value).toISOString().slice(0, 10) === value)
  return value
}

function weekStart(day: string) {
  const monday = new Date(day)
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7)
  return monday.toISOString().slice(0, 10)
}

function sentiment({ points, events }: Record<string, unknown>): Signals["sentiment"] {
  valid(Array.isArray(points) && Array.isArray(events))
  const buckets = new Map<string, { total: number; count: number }>()
  const seen = new Set<string>()
  for (const item of points) {
    const { date, score, sampleCount } = record(item)
    const day = calendar(date)
    valid(!seen.has(day) && typeof score === "number" && score >= 0 && score <= 100)
    valid(typeof sampleCount === "number" && Number.isSafeInteger(sampleCount) && sampleCount > 0)
    seen.add(day)
    const start = weekStart(day)
    const bucket = buckets.get(start) ?? { total: 0, count: 0 }
    bucket.count += sampleCount
    bucket.total += score * sampleCount
    buckets.set(start, bucket)
  }
  return {
    weeks: [...buckets].map(([start, { total, count }]) => ({
      start, score: Math.round(total / count * 10) / 10, sampleCount: count,
    })).sort((a, b) => b.start.localeCompare(a.start)),
    events: events.map(item => {
      const { date, title } = record(item)
      valid(typeof title === "string" && !!title.trim())
      return { date: calendar(date), title }
    }).sort((a, b) => b.date.localeCompare(a.date)),
  }
}

function insights({ insights }: Record<string, unknown>): Insight[] {
  valid(Array.isArray(insights))
  return insights.map(item => {
    const { verifiedAuthorCount: authors, ratings } = record(item)
    valid(typeof authors === "number" && Number.isSafeInteger(authors) && authors >= 5)
    const values = {} as Record<Metric, number>
    for (const key of metricKeys) {
      const score = record(ratings)[key]
      valid(typeof score === "number" && score >= 0.5 && score <= 5)
      values[key] = score
    }
    return { ...department(item), authors, ratings: values }
  })
}

const readers: { [K in keyof Signals]: (data: Record<string, unknown>) => Signals[K] } = {
  insights, sentiment, directory(data) {
    valid(Array.isArray(data.departments))
    return data.departments.map(department)
  },
}
export function readSignals<K extends keyof Signals>(id: string, kind: K, response: unknown): Signals[K] {
  const data = record(response)
  valid(data.companyId === id)
  return readers[kind](data)
}
