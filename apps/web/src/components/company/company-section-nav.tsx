import Link from "next/link"
import styles from "./company-experience.module.css"

const sections = [
  ["概览", ""],
  ["评分", "/ratings"],
  ["评价", "/reviews"],
  ["社区", "/community"],
  ["同事圈", "/colleagues"],
  ["承诺", "/promises"],
] as const
export type CompanySection = typeof sections[number][0]

export function CompanySectionNav({ id, active }: { id: string; active: CompanySection }) {
  const base = `/company/${encodeURIComponent(id)}`
  return (
    <nav className={styles.tabs} aria-label="公司信息导航">
      {sections.map(([label, path]) => (
        <Link prefetch={false} key={label} href={base + path} aria-current={label === active ? "page" : undefined}
          className="inline-flex min-h-12 items-center justify-center rounded-t-lg font-semibold focus-visible:outline-2 focus-visible:outline-ring">
          {label}
        </Link>
      ))}
    </nav>
  )
}
