import directory from "@/data/directory-logos.json"
import sources from "@/data/company-logo-sources.json"

const directoryLogos: Record<string, { name: string; asset: string }> = directory

// Match the stable reviewed company ID AND name. An arbitrary remote logoUrl
// must never trigger a tracking request or impersonate another brand.
export function companyLogo(company: { id: string; name: string }): string | null {
  const source = sources.find(item => item.id === company.id && item.name === company.name)
  if (source) return source.asset
  const imported = directoryLogos[company.id]
  return imported?.name === company.name ? imported.asset : null
}
