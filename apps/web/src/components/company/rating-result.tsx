import { ratingComparison, type CompanyRatingResult } from "@sinan/shared"
import { CircleCheck, ShieldCheck } from "lucide-react"
import Link from "next/link"
import { WebButton } from "@/components/ui/web-button"
import { PersonalStyle } from "./work-style-steps"
import { REVIEW_RATING_LABELS } from "@/lib/review-ratings"

export function RatingResult({ data, id, companyName, onEdit }: {
  data: CompanyRatingResult
  id: string
  companyName: string
  onEdit: () => void
}) {
  const { mine, summary } = data
  if (!mine) return null
  const items = ratingComparison(data)
  // Earlier receipts contain averages without individual sample counts.
  const showCounts = items.some(item => item.count !== null)
  const rows = [
    { label: "总体评分", mine: mine.stars, average: summary.count >= 2 ? summary.stars : null, count: summary.count },
    ...items.map(item => ({ ...item, label: REVIEW_RATING_LABELS[item.key] })),
  ]
  return <>
    <div className="flex items-center justify-between gap-2">
      <h2 tabIndex={-1} aria-describedby="rating-result-company" className="flex shrink-0 items-center gap-2 text-lg font-bold outline-none sm:text-xl">
        <CircleCheck aria-hidden className="size-5" />你的打分已计入
      </h2>
      <span id="rating-result-company" className="truncate text-sm text-muted-foreground" title={companyName}>{companyName}</span>
    </div>
    <p role="status" className="mt-1 text-sm leading-5 text-muted-foreground">
      共 {summary.count} 份评分（含你的 1 份）{process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" && " · 含示例"}
    </p>
    <div className="my-3 grid grid-cols-2 gap-2 max-[360px]:my-2 sm:my-5 sm:flex sm:gap-3">
      <WebButton asChild className="px-1 sm:px-5">
        <Link href={`/company/${encodeURIComponent(id)}/community`} prefetch={false}>去公司社区</Link>
      </WebButton>
      <WebButton type="button" variant="secondary" className="px-1 sm:px-5" onClick={onEdit}>修改打分</WebButton>
    </div>
    <table aria-label="我的打分与公司均分" className="w-full table-fixed text-center text-sm tabular-nums">
      <thead className="text-xs text-muted-foreground sm:text-sm">
        <tr className="h-8 max-[360px]:h-[30px] sm:h-10">
          <th scope="col" className="w-[36%] pl-2 text-left font-medium">满分 5 分</th>
          <th scope="col" className="w-[26%] font-medium">我的打分</th>
          <th scope="col" className="font-medium">公司均分</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map((row, index) => <tr key={row.label} className="h-8 first:bg-muted max-[360px]:h-[30px] sm:h-11">
          <th scope="row" className={`pl-2 text-left ${index ? "font-normal" : "font-semibold"}`}>{row.label}</th>
          <td className="font-semibold">{row.mine}</td>
          <td>
            <span className={showCounts ? "grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-1 pr-2 sm:grid-cols-2" : ""}>
              <span className={row.average === null ? "text-xs text-muted-foreground" : "font-medium"}>
                {row.average === null ? "暂无" : row.average.toFixed(1)}
              </span>
              {showCounts && row.count !== null && <span className="break-all text-right text-xs text-muted-foreground">{row.count} 份</span>}
            </span>
          </td>
        </tr>)}
      </tbody>
    </table>
    {mine.workStyle && <PersonalStyle value={mine.workStyle} />}
    <div className="mt-2 text-xs leading-5 text-muted-foreground">
      {summary.count < 2 ? <p>评分不足 2 份，暂不显示均分。</p>
        : items.some(item => item.average === null) && <p>不足 2 份或缺少数据的分项暂无均分。</p>}
      <p className="flex items-center gap-1"><ShieldCheck aria-hidden className="size-4 shrink-0" />打分和任职身份不会带入公司社区。</p>
    </div>
  </>
}
