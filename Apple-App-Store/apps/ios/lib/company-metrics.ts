import type { CompanyListItem } from "./api"

function hasRatings(company: CompanyListItem) {
  return (company.ratingSampleCount ?? company.reviewCount ?? 0) > 0
}

export function companyScore(company: CompanyListItem) {
  return hasRatings(company) && company.directionScore != null ? company.directionScore.toFixed(1) : "—"
}

export function companyRecommendation(company: CompanyListItem) {
  return hasRatings(company) && company.recommendationRate != null ? `${company.recommendationRate}%` : "—"
}
