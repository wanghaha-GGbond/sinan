"use client"

import { Dialog } from "@base-ui/react/dialog"
import { ChevronDown, Menu, PenLine, Plus, Search, ShieldCheck, SlidersHorizontal, UserPlus, X } from "lucide-react"
import Link from "next/link"
import { useState, type ReactNode } from "react"
import { ThemeToggle } from "@/components/ui/theme-toggle"
import { WebNav } from "@/components/ui/web-nav"
import { ZaichangIcon } from "@/components/ui/zaichang-icon"
import { mainNavigation } from "@/lib/app-navigation"
import { useAuth } from "@/lib/auth-context"
import { dialogueEnabled } from "@/lib/dialogue-feature"
import { withNext } from "@/lib/navigation"
import { ForumBell } from "./forum-bell"

type Props = {
  active: string
  boardHref: (view: string) => string
  switchBoard?: (view: string) => void
  reviewHref: string
  returnTo: string
  onCompose: () => void
  filtered: boolean
  filters: ReactNode
}

const boards = [
  ["", "聊工作", "conversation"],
  ["reviews", "公司评价", "review"],
  ["companies", "找公司", "company"],
] as const

export function ForumHeader({ active, boardHref, switchBoard, reviewHref, returnTo, onCompose, filtered, filters }: Props) {
  const { user, loading } = useAuth()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState(false)
  const close = () => setOpen(false)
  const results = () => {
    close()
    window.scrollTo({ top: 0, behavior: "instant" })
  }
  const boardLinks = boards.map(([value, title, icon]) => (
    <Link prefetch={false} key={value} href={boardHref(value)} aria-current={active === value ? "page" : undefined}
      onNavigate={event => {
        close()
        if (switchBoard) {
          event.preventDefault()
          switchBoard(value)
          window.scrollTo({ top: 0, behavior: "instant" })
        }
      }}>
      <ZaichangIcon name={icon} className="size-4" />{title}
    </Link>
  ))

  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <WebNav className="forum-bar" water links={mainNavigation("/community")} showSearch={false} rightSlot={
      <>
        <nav aria-label="社区板块" className="water-boards hidden text-sm font-semibold lg:grid">{boardLinks}</nav>
        {!active && <Dialog.Trigger aria-label="搜索与筛选" onClick={() => setSearch(true)}
          className="relative grid size-11 place-items-center rounded-full hover:bg-muted">
          <Search className="size-5" aria-hidden />
          {filtered && <span className="absolute right-1 top-1 size-2 rounded-full bg-primary"><span className="sr-only">已筛选</span></span>}
        </Dialog.Trigger>}
        {user ? <ForumBell userId={user.id} /> :
          <Link prefetch={false} className="inline-flex min-h-11 items-center px-3 text-sm font-medium" href={withNext("/login", returnTo)}>登录</Link>}
        {!active ?
          <button type="button" disabled={loading} onClick={onCompose} aria-controls="forum-composer"
            className="inline-flex min-h-11 items-center gap-1 rounded-full bg-[#1465de] px-4 text-sm font-semibold text-white hover:bg-[#1058c9] disabled:opacity-60">
            <Plus className="size-4" aria-hidden />发帖
          </button> :
          <Link prefetch={false} href={active === "reviews" ? reviewHref : "/community"}
            className={`inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground ${active === "companies" ? "lg:hidden" : ""}`}>
            {active === "reviews" ? "写评价" : "聊工作"}
          </Link>}
        <Dialog.Trigger aria-label="社区菜单" onClick={() => setSearch(false)} className="relative grid size-11 place-items-center rounded-full hover:bg-muted">
          <Menu className="size-5" aria-hidden />
        </Dialog.Trigger>
      </>
    } />
    <Dialog.Portal>
      <Dialog.Backdrop className="forum-shade fixed inset-0 z-[80] bg-black/30" />
      <Dialog.Popup data-water="panel" initialFocus={() => search ? document.getElementById("forum-post-search") : true}
        onSubmit={event => {
          if (search || (event.nativeEvent as SubmitEvent).submitter?.id === "forum-show-results") results()
        }} className="forum-drawer fixed inset-y-0 right-0 z-[81] w-[min(90vw,380px)] overflow-y-auto overscroll-contain bg-card p-5 text-sm text-foreground shadow-xl outline-none">
        <div className="mb-3 flex items-center justify-between">
          <Dialog.Title className="text-lg font-semibold">{search ? "搜索与筛选" : "社区菜单"}</Dialog.Title>
          <Dialog.Close aria-label="关闭菜单" className="grid size-11 place-items-center rounded-full hover:bg-muted"><X className="size-5" /></Dialog.Close>
        </div>
        {!search && <>
          <nav aria-label="社区板块" className="forum-menu-links mb-2 border-b border-border pb-2 lg:hidden">{boardLinks}</nav>
          <div className="forum-menu-links">
            {active !== "reviews" && <Link prefetch={false} href={reviewHref} onNavigate={close}><PenLine className="size-4" />写评价</Link>}
            {dialogueEnabled({ NEXT_PUBLIC_DIALOGUE_ENABLED: process.env.NEXT_PUBLIC_DIALOGUE_ENABLED }) &&
              <Link prefetch={false} href="/community/dialogues" onNavigate={close}><ZaichangIcon name="conversation" className="size-4" />对话</Link>}
            {user && ["admin", "moderator"].includes(user.role) && <Link prefetch={false} href="/moderation/forum" onNavigate={close}><ShieldCheck className="size-4" />审核队列</Link>}
            {!user && <Link prefetch={false} href="/register" onNavigate={close}><UserPlus className="size-4" />注册</Link>}
          </div>
        </>}
        {!active && <details open={filtered || search} className="group" data-testid="community-filters">
          <summary hidden={search} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 hover:bg-muted">
            <SlidersHorizontal className="size-4" />搜索与筛选<ChevronDown className="ml-auto size-4 group-open:rotate-180" />
          </summary>
          {filters}
          <button type="submit" id="forum-show-results" form="forum-search" className="my-3 min-h-11 w-full rounded-xl bg-primary text-primary-foreground">查看帖子</button>
        </details>}
        {!search && <div className="mt-3 flex items-center justify-between border-t border-border px-3 pt-3">外观<ThemeToggle /></div>}
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>
}
