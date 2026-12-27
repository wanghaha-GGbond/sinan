import { ArrowUpRight } from "lucide-react"
import type { CompanyListItem } from "@/lib/types"
import { publicCompanyFactSource } from "@/lib/curated-companies"

export function CompanyIdentityFacts({ company }: { company: CompanyListItem }) {
  const szse = company.source === "import" && /^20000000-0000-4000-8000-000001[0-9]{6}$/.test(company.id)
  const exchange = "https://www.szse.cn/market/product/stock/list/index.html"
  const source = szse ? exchange : publicCompanyFactSource(company)
  const facts = [["行业", company.industry], ["城市", company.city], ["规模", company.size], ["企业名称", company.registeredName], ["英文名称", company.englishName], ["证券代码", szse ? company.id.slice(-6) : null]]
    .filter((item): item is [string, string] => Boolean(item[1]))
  return <section aria-label="公司公开资料" className="py-6">
    <h2 className="text-lg font-semibold">公司资料</h2>
    <dl className="mt-4 divide-y divide-border border-y border-border text-sm">
      {facts.map(([label, value]) => <div key={label} className="flex justify-between gap-4 py-3">
        <dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere] [word-break:normal]">{value}</dd>
      </div>)}
    </dl>
    {source ? <a href={source} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary-deep hover:underline">查看资料来源 · {source === exchange ? "深圳证券交易所" : "公司官网"}<ArrowUpRight className="size-4" aria-hidden="true" /></a> : null}
  </section>
}
