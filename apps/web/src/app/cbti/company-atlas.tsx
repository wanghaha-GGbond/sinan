"use client"

import { useSearchParams } from "next/navigation"
import { Suspense, useEffect, useState } from "react"
import { Atlas } from "./atlas"

function CompanyParam({ onChange }: { onChange: (id?: string) => void }) {
  const params = useSearchParams().getAll("company")
  const company = params.length === 1 && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(params[0])
    ? params[0] : undefined
  useEffect(() => { onChange(company) }, [company, onChange])
  return null
}

export function CompanyAtlas() {
  const [company, setCompany] = useState<string>()
  // Only the query reader suspends. Swapping a playable fallback for a
  // second Atlas would discard clicks made during client navigation.
  return <>
    <Suspense fallback={null}><CompanyParam onChange={setCompany} /></Suspense>
    <Atlas company={company} />
  </>
}
