import { Suspense } from "react"
import Link from "next/link"
import { Star } from "lucide-react"

import { CompanyDirectory } from "@/components/company/company-directory"
import { CompanyListSkeleton } from "@/components/company/company-list-skeleton"
import { getCompanyLeaderboard } from "@/lib/server/company-leaders"

export const dynamic = "force-dynamic"
export const metadata = { title: "公司库 | 在场" }

export default async function CompaniesPage() {
  return (
    <section className="mx-auto min-h-[75vh] w-full max-w-page px-4 py-5 sm:px-8 sm:py-9">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">公司库</h1>
        <Link href="/rate" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary-hover px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-deep">
          <Star className="size-4 fill-current" aria-hidden />给我的公司打分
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
