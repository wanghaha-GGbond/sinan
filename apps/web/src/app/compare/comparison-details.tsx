import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { comparisonRows, type ComparisonKey } from "@sinan/shared/src/company-comparison"
import type { CompanyListItem } from "@/lib/types"
import styles from "./compare.module.css"

const fields = [["city", "城市"], ["industry", "行业"], ["size", "规模"]] as const

function Value({ score, count, highlight }: { score: number | null; count: number | null; highlight: boolean }) {
  return <span className={styles.value} data-highlight={highlight}>
    <span className="flex flex-wrap items-baseline justify-center gap-x-1">
      <strong>{score === null ? "暂无" : score.toFixed(1)}</strong>
      {count !== null && <small>{count.toLocaleString("zh-CN")} 份</small>}
    </span>
    <span className={styles.track}>{score !== null && <span style={{ width: score * 20 + "%" }} />}</span>
  </span>
}

function describe(name: string, value: number | null, count: number | null) {
  return name + " " + (value === null ? "暂无评分" : value.toFixed(1) + " 分") + (count === null ? "" : `，${count} 份`)
}

function text(value: string | null) {
  return typeof value === "string" && value.trim() ? value : "暂无"
}

export type Priority = { key?: ComparisonKey; choose: (key: ComparisonKey) => void }

export function ComparisonDetails({ left, right, leftName, rightName, priority }: {
  priority: Priority
  left: CompanyListItem
  right: CompanyListItem
  leftName: string
  rightName: string
}) {
  const rows = comparisonRows(left, right)
  const active = rows.find(row => row.key === priority.key) ??
    rows.reduce((max, row) => (row.gap ?? -1) > (max.gap ?? -1) ? row : max)
  const higher = active.higher === "left" ? leftName : rightName
  const difference = active.gap === null ? "暂无可比分数"
    : active.gap === 0 ? "两家评分相同" : `${higher}高\u00a0${active.gap.toFixed(1)}\u00a0分`
  return <>
    <div className={styles.dimensions}>
      <div className="mt-5 mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold">分项评分</h2>
        <span className="text-xs text-muted-foreground">满分 5 分 · 选择你在意的项</span>
      </div>
      <div role="group" aria-label="选择在意的评分项">
        {rows.map(row => <button type="button" key={row.key} className={styles.metric}
          onClick={() => priority.choose(row.key)} aria-pressed={row.key === active.key}
          aria-label={`${row.label}，${row.meaning}，${describe(leftName, row.left, row.leftCount)}，${describe(rightName, row.right, row.rightCount)}`}>
          <Value score={row.left} count={row.leftCount} highlight={row.higher === "left"} />
          <span className="text-[13px] font-medium sm:text-sm">{row.label}</span>
          <Value score={row.right} count={row.rightCount} highlight={row.higher === "right"} />
        </button>)}
      </div>
    </div>
    <aside className={styles.notes}>
      <section className="mt-4 rounded-2xl bg-muted/60 px-3 pt-3 sm:px-5 sm:pt-4 lg:mt-0">
        <h2 className="font-bold">面试时可以问</h2>
        <div aria-live="polite" aria-atomic="true" className="mt-1.5 [overflow-wrap:anywhere]">
          <p className="text-[13px] font-medium text-[var(--orbit)]">
            {active.meaning} <span className="inline-block max-w-full align-top">· {difference}</span>
          </p>
          <p className="mt-2 mb-1 text-sm leading-relaxed">{active.question}</p>
        </div>
        <div className="mt-3 grid grid-cols-2 border-t border-border">
          {[left, right].map((company, index) => <Link key={company.id} href={`/company/${company.id}/community?compose=1&ask=${active.key}`}
            aria-label={`问问 ${company.name}`} prefetch={false}
            className="flex min-h-11 items-center justify-center gap-0.5 px-1 py-2 text-center text-[13px] font-medium text-[var(--orbit)] hover:underline">
            <span className="[overflow-wrap:anywhere]">问问 {index ? rightName : leftName}</span><ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
          </Link>)}
        </div>
      </section>
      <h2 className="mt-5 mb-1 font-bold">公司档案</h2>
      <dl>
        {fields.map(([key, label]) => <div key={key} className={styles.profile}>
          <dt className="col-start-2 row-start-1 text-xs text-muted-foreground">{label}</dt>
          <dd className="col-start-1 row-start-1"><span className="sr-only">{leftName}</span>{text(left[key])}</dd>
          <dd><span className="sr-only">{rightName}</span>{text(right[key])}</dd>
        </div>)}
      </dl>
    </aside>
  </>
}
