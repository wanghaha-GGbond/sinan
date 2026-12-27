import { Suspense } from "react"
import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { CompareCompanies } from "./compare-companies"

export const metadata = { title: "公司对比 | 在场" }

export default function ComparisonPage() {
  return <section className="mx-auto min-h-[75vh] w-full max-w-section px-4 pt-2 pb-6 sm:px-8 sm:pt-5 lg:max-w-6xl">
    <div className="mb-2 flex items-center justify-between gap-2">
      <h1 className="text-[22px] font-bold tracking-tight sm:text-2xl">公司对比</h1>
      <Link href="/companies" className="inline-flex min-h-11 items-center gap-1 text-sm hover:underline">
        公司库<ChevronRight className="size-4" aria-hidden />
      </Link>
    </div>
    <Suspense fallback={<p role="status" className="py-8 text-center text-sm text-muted-foreground">正在读取公司…</p>}>
      <CompareCompanies />
    </Suspense>
  </section>
}
