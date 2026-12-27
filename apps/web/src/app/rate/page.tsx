import Link from "next/link"
import { ArrowRight, Star, ShieldCheck } from "lucide-react"
import { RatingPicker } from "@/components/company/rating-form"

export const metadata = { title: "给我的公司打分 | 在场" }

export default function RatePage() {
  return <section className="min-h-[75vh] px-4 py-6 sm:py-12">
    <div className="mx-auto max-w-xl sm:rounded-2xl sm:border sm:border-border sm:bg-card sm:p-9">
      <h1 className="flex items-center gap-2 text-2xl font-bold sm:text-3xl">
        <Star className="size-6 shrink-0 sm:size-7" aria-hidden />给我的公司打分
      </h1>
      <p className="mt-3 mb-5 text-sm leading-6 text-muted-foreground">选择你工作过的公司，给出总体评分和五项分数。无需撰写评价。</p>
      <RatingPicker />
      <p className="mt-5 flex gap-2 text-sm leading-6 text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
        只公开汇总结果，账号和任职身份不公开。每家公司保留你最新的一份打分，可以随时修改。
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 border-t border-border pt-2 text-sm font-medium">
        <Link className="inline-flex min-h-11 items-center hover:underline" href="/companies">查看公司榜单</Link>
        <Link className="inline-flex min-h-11 items-center gap-1 hover:underline" href="/submit/review">直接写长评价<ArrowRight className="size-4" aria-hidden /></Link>
      </div>
    </div>
  </section>
}
