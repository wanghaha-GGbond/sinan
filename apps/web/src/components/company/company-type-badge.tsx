import type { CBTIProfile, CBTIProgress } from "@/lib/types"
import styles from "./company-experience.module.css"

type Profile = { cbti?: CBTIProfile; cbtiProgress?: CBTIProgress }

export function companyTypeIsSample({ cbti }: Profile) {
  return cbti?.generatedBy === "mock" || (!!cbti && process.env.NEXT_PUBLIC_DEMO_RATINGS === "true")
}

export function companyTypeLabel({ cbti, cbtiProgress }: Profile) {
  if (!cbti) return cbtiProgress?.tied ? "待定" : "征集中"
  return cbti.code
}

/** Only the published profile can supply a company code. An individual
 * questionnaire is deliberately not an input to this badge. */
export function CompanyTypeBadge({ company, compact = false }: { company: Profile; compact?: boolean }) {
  return <span className={styles.typeBadge} data-compact={compact} data-ready={Boolean(company.cbti)}>
    <span>MBTI</span>
    <strong>{companyTypeLabel(company)}</strong>
    {compact && company.cbti?.generatedBy === "mock" && <small>示例</small>}
  </span>
}
