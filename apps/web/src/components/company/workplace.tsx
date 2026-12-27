"use client"

import { BadgeCheck, ChevronRight, LockKeyhole, RefreshCw, Sparkles, ShieldCheck, UsersRound } from "lucide-react"
import Link from "next/link"
import { useEffect, useRef } from "react"
import { useQuery } from "@tanstack/react-query"
import { employmentLabel, passLabel, type WorkPass, type ColleagueRoom, type WorkplaceAction } from "@sinan/shared"
import { useWorkplace } from "@sinan/shared/src/use-workplace"
import { useAuth } from "@/lib/auth-context"
import { withNext } from "@/lib/navigation"
import { formHeaders } from "@/lib/form-owner"
import { PhotoPicker } from "../forum/photo"
import { forumBody, forumFetch } from "../forum/forum-client"

const api = {
  read: (id: string, owner: string, before?: string) => forumFetch<ColleagueRoom>("/api/workplaces/" + id + (before ? "?before=" + before : ""), { headers: formHeaders(owner) }),
  send: (id: string, owner: string, data: WorkplaceAction) => forumFetch<{ done: string }>("/api/workplaces/" + id, forumBody("POST", data, owner)),
  uuid: () => crypto.randomUUID(),
}
const primary = "inline-flex min-h-11 items-center justify-center rounded-full bg-foreground px-5 text-sm font-semibold text-background disabled:opacity-45"
const link = "inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--orbit)] hover:underline disabled:opacity-50"
const hint = "text-sm leading-6 text-muted-foreground"
const panel = "grid min-w-0 gap-4 rounded-3xl border border-border bg-card p-5 sm:p-7"
const path = (id: string) => "/company/" + id + "/colleagues"
const canUploadProof = process.env.NEXT_PUBLIC_NATIVE_PHOTOS !== "off"

export function Workplace({ id, name }: { id?: string; name?: string }) {
  const { user, loading, loggingOut, sessionUnavailable, refresh } = useAuth()
  return <div className="mx-auto mt-5 grid max-w-2xl gap-4 sm:mt-8">
    {sessionUnavailable ? <button className={link} onClick={() => void refresh()}>暂时无法核实登录状态，重新加载</button>
      : loading || loggingOut ? <p className={hint} role="status">正在确认身份…</p>
      : !user ? <section className={panel}>
        <Heading name={name} />
        <p className={hint}>{!id ? "登录后管理在职和以往的任职认证，进入已加入的同事圈。"
          : canUploadProof ? "在职和曾任职的同事都可以申请。通过任职认证并主动加入后，才能阅读和参与圈内讨论。"
          : "任职证明上传暂未开放。已通过认证的同事可以登录查看同事圈。"}</p>
        <Link href={withNext("/login", id ? path(id) : "/me/workplaces")} className={primary}>
          {!id ? "登录查看任职经历" : canUploadProof ? "登录后申请认证" : "登录查看同事圈"}
        </Link>
      </section> : id ? <Room key={user.id + id} id={id} name={name} owner={user.id} /> : <History key={user.id} owner={user.id} />}
    {id && <nav className="flex flex-wrap items-center justify-between gap-2">
      <Link className={link} href={"/company/" + id + "/community"}>浏览公开社区</Link>
      <Link className={link} href="/me/workplaces">我的任职认证 <ChevronRight size={16} /></Link>
    </nav>}
  </div>
}

function Heading({ name, joined }: { name?: string; joined?: boolean }) {
  const Icon = joined ? UsersRound : name ? LockKeyhole : ShieldCheck
  return <div className="flex items-center gap-3">
    <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[var(--orbit-soft)] text-[var(--orbit)]"><Icon size={24} aria-hidden /></span>
    <div className="min-w-0">
      <h1 className="text-xl font-bold tracking-tight [overflow-wrap:anywhere]">{name ? name + "同事圈" : "我的任职认证"}</h1>
      <p className="mt-1 text-xs text-muted-foreground">{name ? "仅本公司已入圈的同事可见" : "任职经历仅自己可见"}</p>
    </div>
  </div>
}

function History({ owner }: { owner: string }) {
  const history = useQuery({ queryKey: ["workplaces", owner], gcTime: 0, retry: false,
    queryFn: ({ signal }) => forumFetch<{ workplaces: WorkPass[] }>("/api/workplaces", { signal, headers: formHeaders(owner) }) })
  return <section className={panel}>
    <Heading />
    {history.isError ? <button className={link} onClick={() => void history.refetch()}>加载失败，重新查看</button>
      : history.isPending ? <p role="status">正在读取认证…</p>
      : !history.data.workplaces.length ? <p className={hint}>还没有认证记录。找到现在或以前工作过的公司，在「同事圈」中申请认证。</p>
      : history.data.workplaces.map(p => <Link key={p.id} href={path(p.companyId)} className="flex items-center gap-3 border-t border-border pt-4">
        <span className="flex-1 font-semibold [overflow-wrap:anywhere]">{p.name}<span className="mt-1 block text-xs font-normal text-muted-foreground">{employmentLabel[p.relationship]} · {passLabel[p.status]}</span></span>
        <span className={link}>{p.joined ? "进入同事圈" : p.status === "verified" ? "去加入" : "查看"}<ChevronRight size={16} /></span>
      </Link>)}
    <Link href="/companies" className={primary}>找公司认证</Link>
  </section>
}

function Room({ id, name, owner }: { id: string; name?: string; owner: string }) {
  const { room, busy, error, role, setRole, proof, setProof, text, edit, quote, reply, publish, send, refresh } = useWorkplace(id, owner, api)
  const pass = room?.pass
  const relation = pass && (pass.status === "pending" || pass.status === "verified") ? pass.relationship : role
  const editor = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    function resume() { if (document.visibilityState === "visible") void refresh() }
    document.addEventListener("visibilitychange", resume)
    return () => document.removeEventListener("visibilitychange", resume)
  }, [refresh])
  return <>
    <section className={panel}>
      <div className="flex items-center justify-between gap-1">
        <Heading name={name} joined={pass?.joined} />
        <button aria-label="刷新同事圈" className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-muted" disabled={busy} onClick={() => void refresh()}>
          <RefreshCw size={17} className={busy ? "motion-safe:animate-spin" : ""} /></button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!room ? (error ? <button className={link} onClick={() => void refresh()}>重试</button> : <p role="status">正在核对任职状态…</p>)
        : pass && (pass.status === "verified" || pass.status === "pending") ? <>
          <div className="flex flex-wrap items-center gap-x-2 text-sm text-[var(--orbit)]" role="status">
            {pass.status === "verified" && <BadgeCheck size={18} />}{employmentLabel[pass.relationship]} · {passLabel[pass.status]}{pass.joined && " · 已加入"}
          </div>
          {pass.status === "pending" ? <p className={hint}>已收到证明。请在「我的任职认证」中查看审核进度，审核通过后可自行加入。</p>
            : !pass.joined && <><p className={hint}>本圈包含现任和前同事。圈内使用匿名身份，发言不会进入公开社区。</p>
              <button className={primary} disabled={busy} onClick={() => send({ action: "join", passId: pass.id })}>加入同事圈</button></>}
          {pass.joined && <form className="grid gap-2" onSubmit={e => { e.preventDefault(); publish() }}>
            {quote && <div className="flex items-center gap-3 text-sm"><span className="flex-1 truncate">回复 · {quote.content}</span><button className={link} type="button" onClick={() => reply()}>取消引用</button></div>}
            <textarea ref={editor} aria-label="圈内讨论" className="min-h-24 w-full resize-y rounded-2xl border border-border bg-background p-3 text-base" maxLength={1500} value={text}
              disabled={busy} placeholder="和同事聊聊工作…" onChange={e => edit(e.target.value)} />
            <div className="flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">仅圈内可见 · 请隐去个人信息</span>
              <button className={primary + " shrink-0"} disabled={busy || text.trim().length < 2}>{quote ? "匿名回复" : "匿名发布"}</button></div>
          </form>}
          <details className="text-sm"><summary className="cursor-pointer py-3 text-muted-foreground">管理认证和成员资格</summary>
            <div className="flex flex-wrap gap-x-6">
              {pass.joined && <button className={link} disabled={busy} onClick={() => { if (confirm("退出后保留任职认证，已发布的讨论会保留。确认退出？")) send({ action: "leave", passId: pass.id }) }}>退出同事圈</button>}
              <button className="min-h-11 text-destructive" disabled={busy} onClick={() => { if (confirm("撤回将清除证明并退出同事圈，已发布的讨论会保留。确定撤回？")) send({ action: "withdraw", passId: pass.id }) }}>撤回认证</button>
            </div>
          </details>
        </> : !canUploadProof ? (
          <p className={hint}>任职证明上传暂未开放。你仍可以参与公开讨论。</p>
        ) : <>
          {pass && <p role="status" className={hint}>上次认证{passLabel[pass.status]}，可重新提交。</p>}
          <p className={hint}>不论现在还是曾经在这里工作，都可以申请。人工审核通过后，由你决定是否加入。</p>
          <div className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1" role="group" aria-label="任职关系">
            {(["current", "former"] as const).map(r => <button className="min-h-11 rounded-full text-sm font-semibold aria-pressed:bg-card aria-pressed:text-[var(--orbit)] aria-pressed:shadow-sm" key={r} disabled={busy}
              aria-pressed={role === r} onClick={() => setRole(r)}>{employmentLabel[r]}</button>)}
          </div>
          <div><h2 className="font-semibold">{role === "current" ? "在职" : "离职"}证明</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">保留公司名和任职时间，遮住证件号、工号、住址及薪资等隐私。测试期间请用模拟材料。</p></div>
          <PhotoPicker proof value={proof} change={setProof} disabled={busy} />
          <p className={hint}>仅供审核人员核验。审核完成或撤回后删除证明图片，认证有效期为 365 天。</p>
          <button className={primary} disabled={busy || !proof} onClick={() => proof && send({ action: "apply", relationship: role, proof })}>{busy ? "提交中…" : "提交任职认证"}</button>
        </>}
      {room && !busy && !proof && !text && !quote && <Link prefetch={false}
        href={`/company/${id}/ratings?from=workplace&role=${relation}_employee`}
        className="flex items-center gap-3 rounded-2xl bg-[var(--orbit-soft)] px-4 py-3 text-[var(--orbit)] hover:underline">
        <Sparkles size={20} aria-hidden className="shrink-0" />
        <span className="min-w-0 flex-1"><strong className="text-sm">给公司打分 · {employmentLabel[relation]}</strong>
          <span className="mt-1 block text-xs leading-5 text-muted-foreground">6 项打分 + 4 道团队性格题。自愿参与，不影响认证。</span></span>
        <ChevronRight size={18} aria-hidden />
      </Link>}
    </section>
    {pass?.joined && room && <section aria-label="圈内讨论" className="grid gap-3">
      <h2 className="mt-2 text-lg font-bold">圈内讨论</h2>
      {!room.messages.length && <p className={hint}>还没有讨论，聊聊团队里最近发生的事吧。</p>}
      {room.messages.map(m => <article key={m.id} className="min-w-0 rounded-2xl border border-border bg-card px-4 pt-4">
        <header className="flex items-center gap-2 text-sm"><BadgeCheck size={17} className="text-[var(--orbit)]" />{m.mine ? "我" : "匿名同事"}
          <time className="ml-auto text-xs text-muted-foreground" dateTime={m.createdAt}>{new Date(m.createdAt).toLocaleString("zh-CN")}</time></header>
        {m.quote && <blockquote className="mt-3 truncate border-l-2 border-border pl-3 text-sm text-muted-foreground">{m.quote}</blockquote>}
        <p className="my-2 whitespace-pre-wrap leading-7 [overflow-wrap:anywhere]">{m.content}</p>
        <div className="flex items-center gap-5"><button disabled={busy} className={link} onClick={() => { reply(m); editor.current?.focus() }}>回复</button>
          <button disabled={busy} className="min-h-11 text-sm text-muted-foreground" onClick={() => {
            if (confirm(m.mine ? "永久删除这条发言？" : "举报后这条发言将暂时隐藏，交由审核人员处理。确定举报？")) send({ action: m.mine ? "delete" : "report", id: m.id })
          }}>{m.mine ? "删除" : "举报"}</button></div>
      </article>)}
      {room.nextCursor && <button className={link} disabled={busy} onClick={() => void refresh(room.nextCursor!)}>查看更早的讨论</button>}
    </section>}
  </>
}
