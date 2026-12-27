import { Suspense } from "react"
import { notFound } from "next/navigation"
import { getPublicCompanyHeader } from "@/lib/server/public-company-data"
import { ErrorState } from "@/components/common/error-state"
import { CompanyPageHeader } from "@/components/company/company-page-header"
import { ForumHub } from "@/components/forum/forum-hub"
export default async function CompanyForum({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let company
  try { company = await getPublicCompanyHeader(id) } catch { return <ErrorState title="公司信息加载失败" message="请稍后重试。" /> }
  if (!company) notFound()
  return <section className="bg-background px-4 pb-6 pt-3 sm:px-8 sm:pt-2"><div className="mx-auto max-w-page"><CompanyPageHeader company={company} active="社区" /><Suspense fallback={<p className="p-5" role="status">正在加载论坛…</p>}><ForumHub company={company} /></Suspense></div></section>
}
