"use client"

import { useCallback, useState } from "react"
import { companyLogo } from "@/lib/company-logo"
import { cn } from "@/lib/utils"

interface LogoProps {
  company: { id: string; name: string; shortName?: string | null }
  className?: string
  decorative?: boolean
  eager?: boolean
}

/** Bundled, reviewed brand assets only: no visitor requests to third parties. */
export function CompanyLogo(props: LogoProps) {
  const source = companyLogo(props.company)
  // A reused row must never show the previous company's loaded image.
  return <Logo key={source ?? props.company.id} source={source} {...props} />
}

function Logo({ company, source, decorative, eager, className }: LogoProps & { source: string | null }) {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading")
  // Let reviewed above-the-fold images paint with the HTML, before hydration.
  const visible = !!source && status !== "failed" && (eager || status === "ready")
  // A cached image may have finished before React attached its event handlers.
  const checkCached = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete) setStatus(image.naturalWidth ? "ready" : "failed")
  }, [])
  const initial = Array.from(company.shortName?.trim() || company.name.trim())[0]
  return (
    <span data-testid="company-logo" data-logo-state={source ? status : "fallback"} className={cn("relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-border text-lg font-semibold sm:size-14", source && "p-2", visible ? "bg-white" : "bg-primary-tint text-primary-deep", className)}>
      {!visible && <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center leading-none">{initial}</span>}
      {source && status !== "failed" && (
        // Original fixed-size static assets do not need the image optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={source} alt={decorative ? "" : `${company.name} Logo`} width={48} height={48} loading={eager ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer"
          ref={checkCached} className={cn("h-full w-full min-h-0 min-w-0 object-contain", !visible && "opacity-0")}
          onLoad={() => setStatus("ready")} onError={() => setStatus("failed")} />
      )}
    </span>
  )
}
