"use client"

import Link from "next/link"
import { Suspense } from "react"
import { WaterMotion } from "@/components/ui/water-motion"
import { withNext } from "@/lib/navigation"
import { ratingEntry } from "@/lib/rating-navigation"
import { usePathname, useSearchParams } from "next/navigation"
import { Building2, MessageCircle, UserRound } from "lucide-react"

import { WebButton } from "@/components/ui/web-button"
import { WebNav } from "@/components/ui/web-nav"
import { ThemeToggle } from "@/components/ui/theme-toggle"
import { mainNavigation } from "@/lib/app-navigation"
import { useAuth } from "@/lib/auth-context"
import { ForumBell } from "@/components/forum/forum-bell"

function CommunityLogin({ pathname }: { pathname: string }) {
  const search = useSearchParams()
  const params = new URLSearchParams()
  for (const key of ["companyId", "view", "feed", "category", "sort"]) {
    const value = search.get(key)
    if (value) params.set(key, value)
  }
  const next = params.size ? pathname + "?" + params : pathname
  return <LoginButton href={withNext("/login", next)} />
}

function LoginButton({ href }: { href: string }) {
  return (
    <WebButton asChild variant="quiet" className="min-h-11" aria-label="登录">
      <Link prefetch={false} href={href}>登录</Link>
    </WebButton>
  )
}

function RatingAuthLinks({ next }: { next: string }) {
  return <>
    <LoginButton href={withNext("/login", next)} />
    <WebButton asChild variant="primary" className="min-h-11"><Link prefetch={false} href={withNext("/register", next)}>注册</Link></WebButton>
  </>
}

function RatingAuth({ pathname }: { pathname: string }) {
  const { returnPath } = ratingEntry(pathname, useSearchParams())
  return <RatingAuthLinks next={returnPath} />
}

function isAccountEntry(pathname: string) {
  return ["/login", "/register", "/forgot-password", "/reset-password", "/invite/"].some(path => pathname.startsWith(path))
}

function MainNav() {
  const pathname = usePathname()
  const { user } = useAuth()
  if (["/", "/community", "/cbti"].includes(pathname)) return null
  const isAuthRoute = isAccountEntry(pathname)

  const isRating = /^\/company\/[^/]+\/ratings$/.test(pathname)
  const next = pathname === "/rate" || pathname === "/me/workplaces" || /^\/company\/[^/]+\/colleagues$/.test(pathname) ? pathname : undefined

  return (
    <WebNav
      links={isAuthRoute ? [] : mainNavigation(pathname)}
      showSearch={!isAuthRoute && !['/', '/community', '/companies', '/compare', '/search'].includes(pathname)}
      rightSlot={
        <>
          <ThemeToggle />
          {user ? (
            <>
              <ForumBell userId={user.id} />
              <WebButton asChild variant="quiet" className="min-h-11 lg:hidden" aria-label="个人主页">
                <Link prefetch={false} href="/me">个人主页</Link>
              </WebButton>
            </>
          ) : isAuthRoute || pathname === "/me" ? null : isRating ? (
            <Suspense fallback={<RatingAuthLinks next={pathname} />}>
              <RatingAuth pathname={pathname} />
            </Suspense>
          ) : (
            <>
              {/^\/(community(?:\/|$)|company\/[^/]+\/community$)/.test(pathname) ? (
                <Suspense fallback={<LoginButton href={withNext("/login", pathname)} />}>
                  <CommunityLogin pathname={pathname} />
                </Suspense>
              ) : <LoginButton href={next ? withNext("/login", next) : "/login"} />}
              <WebButton asChild variant="primary" className="min-h-11"><Link prefetch={false} href={next ? withNext("/register", next) : "/register"}>注册</Link></WebButton>
            </>
          )}
        </>
      }
    />
  )
}

function MobileNav() {
  const pathname = usePathname()
  if (isAccountEntry(pathname)) return null
  const icons = { "/community": MessageCircle, "/companies": Building2, "/me": UserRound }
  const links = mainNavigation(pathname)
  const active = links.findIndex(link => link.active)
  return (
    <nav data-water="tabs" aria-label="快捷导航" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
      {active >= 0 && <span aria-hidden="true" className="flow-cursor" style={{ transform: `translateX(${active * 100}%)` }} />}
      {links.map((link) => {
        const Icon = icons[link.href as keyof typeof icons]
        return <Link prefetch={false} key={link.href} href={link.href} aria-current={link.active ? "page" : undefined}
          className={`flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 px-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring ${link.active ? "text-primary-deep" : "text-muted-foreground"}`}>
          <span className="grid h-7 w-12 place-items-center rounded-full"><Icon className="size-5" aria-hidden="true" /></span>{link.label}
        </Link>
      })}
    </nav>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const icpFilingNumber = process.env.NEXT_PUBLIC_ICP_FILING_NUMBER

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground max-lg:pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-card focus:px-4 focus:py-3 focus:text-foreground focus:shadow-lg">跳到主要内容</a>
      <WaterMotion />
      <MainNav />
      <main id="main-content" tabIndex={-1} className="flex-1 scroll-mt-24">
        {children}
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-page flex-col gap-3 px-4 py-7 text-sm text-muted-foreground sm:px-6 md:flex-row md:items-center md:justify-between">
          <p>在场</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <Link prefetch={false} href="/support" className="inline-flex min-h-11 items-center hover:text-foreground">帮助与反馈</Link>
            <Link prefetch={false} href="/legal/privacy" className="inline-flex min-h-11 items-center hover:text-foreground">隐私政策</Link>
            <Link prefetch={false} href="/legal/terms" className="inline-flex min-h-11 items-center hover:text-foreground">用户协议</Link>
            <Link prefetch={false} href="/settings/account" className="inline-flex min-h-11 items-center hover:text-foreground">账号与数据</Link>
            {icpFilingNumber ? (
              <a href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer" className="hover:text-foreground">{icpFilingNumber}</a>
            ) : null}
          </div>
        </div>
      </footer>
      <MobileNav />
    </div>
  )
}
