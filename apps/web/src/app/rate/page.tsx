import Link from "next/link"
import { Star, ShieldCheck } from "lucide-react"
import { RatingPicker } from "@/components/company/rating-form"

export const metadata = { title: "给我的公司打分 | 在场" }

export default function RatePage() {
  return <section className="min-h-[75vh] bg-muted/50 px-4 py-5 sm:py-12">
    <div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-10">
      <div className="flex gap-1 text-primary">{[1,2,3,4,5].map(i => <Star key={i} className="size-7 fill-current" />)}</div>
      <h1 className="mt-5 text-2xl font-bold sm:text-3xl">给我的公司打分</h1>
      <p className="mt-3 mb-6 text-sm leading-6 text-muted-foreground">选一家你工作过的公司，点亮星星。只需打分，也可以另外写下你的经历。</p>
      <RatingPicker />
      <p className="mt-6 flex gap-2 text-sm leading-6 text-muted-foreground"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />只公开汇总结果。每个账号在同一家公司保留一份打分，可以随时修改。</p>
      <Link className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-primary-deep hover:underline" href="/submit/review">直接写长评价 →</Link>
    </div>
  </section>
}
