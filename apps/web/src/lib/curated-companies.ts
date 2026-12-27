import type { CompanyListItem } from "@/lib/types"
import { publicCompanyWebsite } from "@/lib/company-identity"
import brandFacts from "./server/directory/brands.json"

// Keep the source links and profile copy in sync with the offline importer.
export const curatedCompanyFacts = brandFacts

export function getCuratedCompany(id: string): CompanyListItem | null {
  const fact = curatedCompanyFacts.find((item) => item.id === id)
  if (!fact) return null
  return {
    id: fact.id,
    name: fact.name,
    registeredName: fact.registeredName ?? null,
    shortName: fact.name,
    englishName: fact.englishName,
    aliases: null,
    city: fact.city,
    industry: fact.industry,
    size: null,
    financingStage: null,
    website: fact.website,
    logoUrl: null,
    description: fact.description ?? null,
    reviewStatus: "reviewable",
    claimedStatus: "unclaimed",
    verifiedIdentityCount: 0,
    source: "platform_seed",
    businessStatus: null,
    foundedDate: null,
    unifiedSocialCreditCode: null,
    registeredAddress: null,
    legalRepresentative: null,
    createdAt: "2026-10-24",
    updatedAt: "2026-10-24",
    directionScore: 0,
    recommendationRate: 0,
    reviewCount: 0,
    salaryRange: null,
    riskTags: [],
    highlights: [],
  }
}

export function getCompanyFactSource(id: string, name: string) {
  // A reused ID must not attribute another company's public information.
  const fact = curatedCompanyFacts.find((item) => item.id === id && item.name === name)
  return fact?.sourceUrl ?? fact?.website ?? null
}

export function publicCompanyFactSource(company: { id: string; name: string; website?: string | null }) {
  return publicCompanyWebsite(getCompanyFactSource(company.id, company.name))
    ?? publicCompanyWebsite(company.website)
}
