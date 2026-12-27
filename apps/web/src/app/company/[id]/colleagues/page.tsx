import { notFound } from "next/navigation"
import { getPublicCompanyHeader } from "@/lib/server/public-company-data"
import { ErrorState } from "@/components/common/error-state"
import { CompanyPageHeader } from "@/components/company/company-page-header"
import { Workplace } from "@/components/company/workplace"

export default async function Colleagues({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let company
  try { company = await getPublicCompanyHeader(id) } catch { return <ErrorState title="公司信息加载失败" message="请稍后重试。" /> }
  if (!company) notFound()
  return <section className="bg-background px-4 pb-8 pt-3 sm:px-8 sm:pt-2">
    <div className="mx-auto max-w-page">
      <CompanyPageHeader company={company} active="同事圈" />
      <Workplace id={company.id} name={company.shortName || company.name} />
    </div>
  </section>
}
