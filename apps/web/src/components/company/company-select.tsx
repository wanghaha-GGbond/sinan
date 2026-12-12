"use client"

import { useMemo, useState } from "react"
import { matchesCompany, type DirectoryCompany } from "@/lib/company-directory"

export function CompanySelect({ companies, value, onChange, fallback, label, id, className }: {
  companies: DirectoryCompany[]
  value: string
  onChange: (id: string) => void
  fallback?: string
  label: string
  id?: string
  className: string
}) {
  const [query, setQuery] = useState("")
  const matches = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return keyword ? companies.filter(company => matchesCompany(company, keyword)) : companies
  }, [companies, query])
  const options = matches.slice(0, 50)
  const selected = companies.find(c => c.id === value)
  return <>
    {companies.length > 50 && <>
      <input type="search" className={className} aria-label={`搜索${label}`} placeholder="输入公司名、品牌或证券代码"
        value={query} onChange={event => {
          setQuery(event.target.value)
          if (value) onChange("")
        }} />
      <span role="status" className="block py-1 text-xs text-muted-foreground">
        {matches.length > 50 ? "显示前 50 家，请输入更具体的关键词" : `匹配 ${matches.length} 家公司`}
      </span>
    </>}
    <select id={id} aria-label={label} className={className} value={value} onChange={e => onChange(e.target.value)} required>
      <option value="">选择公司</option>
      {value && !options.some(c => c.id === value) && <option value={value}>{selected?.name || fallback}</option>}
      {options.map(c => <option key={c.id} value={c.id}>{c.name} · {c.city}</option>)}
    </select>
  </>
}
