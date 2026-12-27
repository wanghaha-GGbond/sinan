"use client"

import { useId, useRef, useState } from "react"
import { ArrowDownUp, SlidersHorizontal, X } from "lucide-react"
import { reviewTabs, type FeedTab } from "./review-return-link"

export type ReviewChoice = { tab: FeedTab; sort: "latest" | "useful"; tag: string }

const options = {
  全部: "全部评价", 高赞: "高赞优先", 最新: "最新优先", 低分: "低分评价", 薪资: "薪资相关",
}

export function ReviewFilters({ choice, tags, status, change }: {
  choice: ReviewChoice
  tags: string[]
  status: string
  change: (choice: ReviewChoice) => void
}) {
  const { tab, tag, sort } = choice
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useId()
  const categorized = tab === "低分" || tab === "薪资"
  function chooseTab(next: FeedTab) {
    const order = next === "最新" ? "latest" : next === "高赞" || next === "全部" ? "useful" : sort
    change({ tab: next, sort: order, tag: next === "全部" ? "" : tag })
    setOpen(false)
  }
  function dismiss() {
    setOpen(false)
    button.current?.focus({ preventScroll: true })
  }
  function chooseTag(next: string) {
    change({ ...choice, tag: next })
    dismiss()
  }
  return <div className="border-b border-border py-1.5" onKeyDown={e => {
    if (open && e.key === "Escape") { e.preventDefault(); dismiss() }
  }}>
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <select aria-label="评价分类" value={tab} onChange={e => chooseTab(e.target.value as FeedTab)}
        className="min-h-11 rounded-lg border border-input bg-card px-2 text-base focus-visible:outline-2 focus-visible:outline-ring sm:text-sm">
        {reviewTabs.map(value => <option key={value} value={value}>{options[value]}</option>)}
      </select>
      {tags.length > 0 && <button type="button" ref={button} aria-expanded={open} aria-controls={panel}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm hover:underline aria-expanded:font-semibold"
        onClick={() => setOpen(!open)}>
        <SlidersHorizontal aria-hidden className="size-4" />主题筛选
      </button>}
      {status && <span role="status" className="text-xs tabular-nums text-muted-foreground">{status}</span>}
    </div>
    <div id={panel} hidden={!open}>
      <div role="group" aria-label="评价主题筛选" className="flex flex-wrap gap-1.5 py-2">
        {tags.map(value => <button type="button" key={value} data-testid={"review-filter-" + value}
          aria-pressed={tag === value} onClick={() => chooseTag(tag === value ? "" : value)}
          className="min-h-11 min-w-11 max-w-full rounded-2xl border border-border px-3 text-sm [overflow-wrap:anywhere] hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary-tint">
          #{value}
        </button>)}
      </div>
    </div>
    {categorized && <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
      <span className="text-muted-foreground">{tab === "低分" ? "6.5 分及以下" : "标题或正文提及薪资"}</span>
      <button type="button" onClick={() => change({ ...choice, sort: sort === "latest" ? "useful" : "latest" })}
        className="inline-flex min-h-11 items-center gap-1.5 hover:underline">
        <ArrowDownUp className="size-4" aria-hidden />{sort === "latest" ? "最新优先" : "高赞优先"}
      </button>
    </div>}
    {tag && <button type="button" data-testid="review-filter-clear" aria-label={"移除主题：" + tag}
      className="mt-1 inline-flex min-h-11 max-w-full items-center gap-2 rounded-xl bg-muted px-3 text-sm"
      onClick={() => chooseTag("")}>
      <span className="truncate">#{tag}</span><X className="size-4 shrink-0" aria-hidden />
    </button>}
  </div>
}
