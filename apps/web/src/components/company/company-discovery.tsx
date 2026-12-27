import Link from "next/link"
import { HomeCompanyFeed, HomeCompanySidebar } from "@/components/company/home-company-feed"
import { HomeCompanySearch } from "@/components/company/home-company-search"

export function CompanyDiscovery() {
  return (
    <section className="mx-auto w-full max-w-5xl pb-12 lg:grid lg:grid-cols-[minmax(0,1fr)_260px]" data-testid="home-recommend-feed">
      <div className="min-w-0 lg:border-r lg:border-border">
        <header className="px-4 pt-4 sm:px-6 sm:pt-6">
          <div className="flex min-h-11 items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">找公司</h2>
            <Link href="/companies" className="inline-flex min-h-11 items-center text-sm font-medium text-[var(--orbit)] hover:underline">全部公司</Link>
          </div>
          <HomeCompanySearch />
          <div className="mt-1 flex gap-5 text-[13px] font-medium text-muted-foreground">
            <Link href="/rate" className="inline-flex min-h-11 items-center text-[var(--orbit)] hover:underline">给公司打分</Link>
            <Link href="/community" className="inline-flex min-h-11 items-center hover:underline">公司讨论</Link>
            <Link href="/submit/review" className="inline-flex min-h-11 items-center hover:underline">匿名评价</Link>
          </div>
        </header>
        <HomeCompanyFeed />
      </div>
      <HomeCompanySidebar />
    </section>
  )
}
