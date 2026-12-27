"use client"

import { useRouter } from "next/navigation"
import { Search } from "lucide-react"

import { Input } from "@/components/ui/input"
import { WebButton } from "@/components/ui/web-button"

export function HomeCompanySearch() {
  const router = useRouter()
  return (
    <form
      role="search"
      id="find-company"
      action="/search"
      method="get"
      onSubmit={(event) => {
        event.preventDefault()
        const query = String(new FormData(event.currentTarget).get("q") ?? "").trim()
        router.push(query ? `/search?q=${encodeURIComponent(query)}` : "/search")
      }}
      className="mt-2 flex w-full items-center gap-1 rounded-xl border border-input bg-card pr-0.5 focus-within:outline-2 focus-within:outline-ring"
    >
      <Search className="ml-3 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <label htmlFor="home-company-search" className="sr-only">公司名称</label>
      <Input id="home-company-search" name="q" placeholder="搜索公司名称" className="h-11 min-w-0 border-0 bg-transparent px-1 shadow-none placeholder:text-sm focus-visible:ring-0 dark:bg-transparent" />
      <WebButton type="submit" variant="quiet" size="sm" className="shrink-0 text-[var(--orbit)]">搜索</WebButton>
    </form>
  )
}
