import type { DirectoryCompany } from "@/lib/company-directory"
import { companyRatingSampleCount } from "@/lib/company-rating-samples"
import { companyDisplayScore } from "./company-rating"
import { DirectoryCard } from "./directory-card"

export function CompanyCard({ company }: { company: DirectoryCompany }) {
  // Earlier community search replies only have a ten-point review metric.
  // Keep its source scale explicit beneath the shared five-star presentation.
  const legacy = company.employeeStars === undefined
    ? companyDisplayScore(company.directionScore, companyRatingSampleCount(company)) : null
  const description = company.description || company.highlights?.slice(0, 2).join(" · ") || company.registeredName
  return <DirectoryCard company={company} discovery={<>
    {description && <p className="mt-1 line-clamp-1 text-[13px] leading-5 [overflow-wrap:anywhere]">{description}</p>}
    {legacy !== null && <p className="mt-1 text-xs tabular-nums text-muted-foreground">综合评分 / 10 · {legacy.toFixed(1)}</p>}
  </>} />
}
