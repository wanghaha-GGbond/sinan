"use client"

import Link from "next/link"
import Image from "next/image"
import { Search } from "lucide-react"
import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export type WebNavLink = { href: string; label: string; active?: boolean }

export function WebNav({
  links = [],
  searchHref = "/companies",
  showSearch = true,
  rightSlot,
  className,
  water = false,
}: {
  links?: WebNavLink[]
  searchHref?: string
  showSearch?: boolean
  rightSlot?: ReactNode
  className?: string
  water?: boolean
}) {
  return (
    <header role="banner" data-water={water ? "bar" : undefined} className={cn("web-nav", className)}>
      <div className="web-nav-inner">
        <Link prefetch={false} href="/" className="web-brand" aria-label="返回在场首页">
          <picture>
            <source media="(min-width: 361px)" srcSet="/brand-nav.svg" />
            <Image src="/brand-orbit.svg" alt="在场" width={30} height={30} className="brand-orbit h-[30px] w-[30px] min-[361px]:w-[87.5px]" loading="eager" unoptimized />
          </picture>
        </Link>

        {showSearch ? <Link prefetch={false} href={searchHref} className="web-nav-search" aria-label="搜索公司">
          <Search className="size-4" aria-hidden="true" />
          <span>搜索公司</span>
        </Link> : null}

        <nav className="web-nav-links" aria-label="主导航">
          {links.map((link) => (
            <Link prefetch={false} key={link.href} href={link.href} aria-current={link.active ? "page" : undefined} className={cn(link.active && "is-active")}>
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="web-nav-actions">
          {rightSlot}
        </div>
      </div>
    </header>
  )
}
