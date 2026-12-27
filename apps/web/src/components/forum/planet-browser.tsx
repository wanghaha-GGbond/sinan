"use client"

import { useId, useRef, useState } from "react"
import Link from "next/link"
import { ArrowUpRight, ChevronLeft, ChevronRight, MessageCircle } from "lucide-react"
import { CompanyLogo } from "@/components/company/company-logo"
import type { DirectoryCompany } from "@/lib/company-directory"
import { forumCategories, type ForumPost } from "@/lib/forum"
import { threadHref } from "./forum-path"
import { Sphere } from "./planet-canvas"

interface Planet {
  name: string
  companyId?: string
  category?: ForumPost["category"]
}

const topics = (Object.keys(forumCategories) as ForumPost["category"][]).map(category => ({ category, name: forumCategories[category] }))

/** Use the public feed, not account identifiers or a synthetic presence count. */
export function usePlanetOrbit({ companies, posts, selected, category, scope }: {
  companies: Pick<DirectoryCompany, "id" | "name" | "shortName">[]
  posts: ForumPost[]
  selected?: string
  category: string
  scope: string
}) {
  const [navigation, setNavigation] = useState<{ scope: string; choice: string; from?: string; step?: number }>()
  const current = navigation?.scope === scope ? navigation : undefined
  const choice = current?.choice
  const visible = posts.filter(post => post.status === "visible")
  const names = new Map(visible.map(post => [post.companyId, post.companyName]))
  for (const c of companies) {
    if (c.id === selected || names.has(c.id) || names.size < 8) names.set(c.id, c.shortName || c.name)
  }
  const firms = Array.from(names, ([companyId, name]) => ({ companyId, name, logo: companies.find(c => c.id === companyId) ?? { id: companyId, name } }))
  const rooms: Planet[] = [topics[1], ...firms.slice(0, 2), topics[0], ...firms.slice(2, 4), ...topics.slice(2), ...firms.slice(4)]
  const index = rooms.findIndex(r => (r.companyId || r.category) === (choice || selected || category))
  const cursor = index >= 0 ? index : 0
  const room = rooms[cursor]
  function move(by: number, absolute = false) {
    // A late company response can insert planets between the last two stops.
    const from = room.companyId || room.category || ""
    if (!absolute && current?.from && current.step === -by && current.choice === from &&
        rooms.some(r => (r.companyId || r.category) === current.from)) {
      setNavigation({ scope, choice: current.from })
      return
    }
    const next = rooms[(cursor + by + rooms.length) % rooms.length]
    const to = next.companyId || next.category || ""
    setNavigation(absolute ? { scope, choice: to } : { scope, choice: to, from, step: by })
  }
  const matches = visible.filter(p => room.companyId ? p.companyId === room.companyId : p.category === room.category)
  const entries = matches.slice(0, 2)
  const nearby = firms.filter(c => c.companyId !== room.companyId && !entries.some(p => p.companyId === c.companyId)).slice(0, 2 - entries.length)
  const href = room.companyId ? "/community?companyId=" + encodeURIComponent(room.companyId) : "/community?category=" + room.category
  const open = selected === room.companyId && Boolean(selected) || !selected && category === room.category
  const target = open ? "/community" : href
  return { room, move, cursor, entries, nearby, open, target, scope, last: rooms.length - 1 }
}

export function PlanetBrowser({ orbit }: { orbit: ReturnType<typeof usePlanetOrbit> }) {
  const { room, move, cursor, entries, nearby, open, target, scope, last } = orbit
  const helpId = useId()
  const touch = useRef<{ start: React.Touch; quiet: boolean } | null>(null)
  function release(stage: HTMLDivElement) {
    touch.current = null
    delete stage.dataset.dragging
    stage.style.removeProperty("--drift")
  }
  return <section className="os-space" aria-label="星球探索" onKeyDown={event => {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 :
      event.key === "Home" ? -cursor : event.key === "End" ? last - cursor : null
    if (step === null) return
    event.preventDefault()
    if (!step) return
    // Satellites are replaced on every turn. Keep keyboard focus in the orbit.
    if ((event.target as HTMLElement).closest(".os-node")) {
      event.currentTarget.querySelector<HTMLAnchorElement>(".os-orb")?.focus({ preventScroll: true })
    }
    move(step, event.key === "Home" || event.key === "End")
  }}>
    <span id={helpId} className="sr-only">左右方向键切换星球，Home 和 End 跳到首尾。</span>
    <div className="os-stage"
      onTouchStart={event => {
        release(event.currentTarget)
        if (event.touches.length === 1) touch.current = {
          start: event.touches[0],
          quiet: window.matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)").matches,
        }
      }}
      onTouchMove={event => {
        if (!touch.current) return
        const { start, quiet } = touch.current
        const finger = event.touches[0]
        if (event.touches.length !== 1 || finger.identifier !== start.identifier) return release(event.currentTarget)
        const dx = finger.clientX - start.clientX
        const dy = finger.clientY - start.clientY
        if (Math.abs(dy) >= 38) return release(event.currentTarget)
        if (quiet || (Math.abs(dx) < 5 && !event.currentTarget.dataset.dragging)) return
        event.currentTarget.dataset.dragging = "true"
        event.currentTarget.style.setProperty("--drift", 32 * Math.tanh(dx / 95) + "px")
      }}
      onTouchCancel={event => release(event.currentTarget)}
      onTouchEnd={event => {
        const a = touch.current?.start, b = event.changedTouches[0]
        release(event.currentTarget)
        if (a && b && a.identifier === b.identifier && Math.abs(b.clientX - a.clientX) > 55 && Math.abs(b.clientY - a.clientY) < 38) move(b.clientX < a.clientX ? 1 : -1)
      }}>
      <svg className="os-traces" viewBox="0 0 512 440" fill="none" aria-hidden="true">
        <g stroke="currentColor" strokeWidth=".65">
          <ellipse cx="256" cy="220" rx="236" ry="143" transform="rotate(-32 256 220)" strokeDasharray="2.3 4"/>
          <ellipse cx="256" cy="220" rx="204" ry="180" transform="rotate(42 256 220)"/>
          <path d="M39 158Q185 -30 444 246T174 340" opacity=".36"/>
        </g>
        <g fill="currentColor">{Array.from({length:83}, (_, j) => <circle key={j} cx={12+(j*317%489)} cy={14+(j*j*47%411)} r={j%8===0?1.36:.7} opacity={.25+(j%5)*.15}/>)}</g>
      </svg>
      <Link className="os-orb" aria-describedby={helpId} aria-keyshortcuts="ArrowLeft ArrowRight Home End" href={target} prefetch={false} aria-label={open ? "返回全部讨论" : "进入" + room.name + "星球"}>
        <Sphere id={cursor%12}/>
      </Link>
      {entries.map((post, i) => <Link key={post.id} aria-label={(room.companyId ? forumCategories[post.category] : post.companyName) + " · " + post.authorLabel + "：" + post.title} className={"os-node os-n"+i} href={threadHref(post.id, scope)} prefetch={false}>
        <MessageCircle className="satellite"/>
        <span><b>{room.companyId ? forumCategories[post.category] : post.companyName}</b><small>{post.title}</small></span>
      </Link>)}
      {nearby.map((c, i) => <Link key={c.companyId} className={"os-node os-n"+(entries.length+i)} href={"/community?companyId="+c.companyId} prefetch={false} aria-label={"进入"+c.name+"公司论坛"}>
        <CompanyLogo decorative company={c.logo} className="satellite"/>
        <span><b>{c.name}</b><small>公司讨论</small></span>
      </Link>)}
    </div>
    <div className="os-dial">
      <button type="button" aria-label="上一颗星球" onClick={()=>move(-1)}><ChevronLeft/></button>
      <Link className="os-name" aria-live="polite" aria-atomic="true" href={target} prefetch={false}>
        <b key={room.companyId || room.category}>{room.name}</b><span>{open ? "返回全部讨论" : room.companyId ? "进入公司讨论" : "进入话题讨论"}<ArrowUpRight aria-hidden /></span>
      </Link>
      <button type="button" aria-label="下一颗星球" onClick={()=>move(1)}><ChevronRight/></button>
    </div>
  </section>
}
