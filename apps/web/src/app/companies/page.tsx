import { Suspense } from "react"
import Link from "next/link"
import { ArrowLeftRight, PenLine } from "lucide-react"

import { CompanyDirectory } from "@/components/company/company-directory"
import { CompanyListSkeleton } from "@/components/company/company-list-skeleton"
import { getCompanyLeaderboard } from "@/lib/server/company-leaders"

export const dynamic = "force-dynamic"
export const metadata = { title: "公司库 | 在场" }

export default async function CompaniesPage() {
  return (
    <section className="mx-auto min-h-[75vh] w-full max-w-page px-4 pt-2 pb-6 sm:px-8 sm:pt-5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h1 className="mr-auto text-[22px] font-bold tracking-tight sm:text-2xl">公司库</h1>
        <Link href="/compare" prefetch={false} className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold hover:underline sm:mr-3 sm:text-sm">
          <ArrowLeftRight className="size-3.5 max-[359px]:hidden" aria-hidden />公司对比
        </Link>
        <Link href="/rate" className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-[var(--orbit)] hover:underline sm:text-sm">
          <PenLine className="size-3.5" aria-hidden />给我的公司打分
        </Link>
      </div>
      <Suspense fallback={<CompanyListSkeleton variant="directory" />}>
        <Results />
      </Suspense>
    </section>
  )
}

async function Results() {
  return <CompanyDirectory leaderboard={await getCompanyLeaderboard()} />
}
