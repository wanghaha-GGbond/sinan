"use client"

import { useSearchParams } from "next/navigation"
import { Atlas } from "./atlas"

export function CompanyAtlas() {
  const params = useSearchParams().getAll("company")
  const company = params.length === 1 && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(params[0])
    ? params[0] : undefined
  return <Atlas key={company} company={company} />
}
