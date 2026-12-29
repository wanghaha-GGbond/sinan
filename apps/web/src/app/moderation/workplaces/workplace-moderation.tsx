"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ChevronLeft, LockKeyhole, RefreshCw } from "lucide-react"
import { employmentLabel, passLabel, type WorkPass } from "@sinan/shared"
import { forumBody, forumFetch } from "@/components/forum/forum-client"
import { WebButton } from "@/components/ui/web-button"
import { useAuth } from "@/lib/auth-context"
import { formHeaders } from "@/lib/form-owner"

type Report = { id: string; name: string; content: string }
type Queue = { applications: WorkPass[]; verified: WorkPass[]; reports: Report[] }
const endpoint = "/api/moderation/workplaces"
const sections = { applications: "待认证", reports: "举报", verified: "已审核" }
const actions = {
  verify: ["通过", "申请人将可加入同事圈，证明将自动销毁。"],
  reject: ["拒绝", "申请人需重新提交材料，证明将自动销毁。"],
  revoke: ["撤销认证", "该成员将退出同事圈并失去访问权限。"],
  restore: ["恢复", "这条消息将重新对同事圈成员可见。"],
  hide: ["隐藏", "同事圈成员将看不到这条消息。"],
}
type Decision = keyof typeof actions

export function WorkplaceModeration({ moderatorId }: { moderatorId: string }) {
  const { user, loading, loggingOut, sessionUnavailable } = useAuth()
  const [hidden, setHidden] = useState(false)
  const [section, setSection] = useState<keyof Queue>("applications")
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState("")

  // Unmount the sensitive subtree on tab switch, navigation or identity change.
  useEffect(() => {
    const clear = () => setHidden(true)
    const update = () => setHidden(document.hidden)
    update()
    document.addEventListener("visibilitychange", update)
    window.addEventListener("pagehide", clear)
    window.addEventListener("pageshow", update)
    return () => {
      document.removeEventListener("visibilitychange", update)
      window.removeEventListener("pagehide", clear)
      window.removeEventListener("pageshow", update)
    }
  }, [])

  if (loading || loggingOut || hidden) return <p className="p-6" role="status">正在核对审核权限…</p>
  if (sessionUnavailable || !user || user.id !== moderatorId || !["admin", "moderator"].includes(user.role)) {
    return <p className="p-6" role="alert">审核身份已变更或无法确认，请刷新页面。</p>
  }
  function refresh(message = "") {
    setNotice(message)
    setRevision(v => v + 1)
  }
  return <section className="mx-auto max-w-2xl px-4 pb-16 pt-4">
    <Link className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:underline" href="/moderation/forum">
      <ChevronLeft aria-hidden className="size-4" />论坛审核
    </Link>
    <h1 className="my-3 text-2xl font-bold">同事圈审核</h1>
    <p className="flex gap-2 rounded-2xl bg-[var(--orbit-soft)] p-4 text-sm leading-6 text-[var(--orbit)]">
      <LockKeyhole aria-hidden className="mt-1 size-4 shrink-0" />
      核对公司名称和任职状态，禁止自审。材料仅供本次审核，禁止保存或外传。通过或拒绝后，系统自动销毁证明。
    </p>
    {notice && <p role="status" className="mt-3 text-sm">{notice}</p>}
    <ReviewList key={revision} owner={user.id} refresh={refresh} section={section}
      select={group => { setNotice(""); setSection(group) }} />
  </section>
}

function ReviewList({ owner, section, select, refresh }: {
  owner: string
  section: keyof Queue
  select: (group: keyof Queue) => void
  refresh: (message?: string) => void
}) {
  const [queue, setQueue] = useState<Queue>()
  const [failure, setFailure] = useState("")
  const [open, setOpen] = useState<string>()
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    forumFetch<Queue>(endpoint, { headers: formHeaders(owner), signal })
      .then(data => {
        if (!Array.isArray(data.applications) || !Array.isArray(data.verified) || !Array.isArray(data.reports)) {
          throw new Error("未能读取审核队列")
        }
        if (!signal.aborted) setQueue(data)
      })
      .catch(error => { if (!signal.aborted) setFailure(error instanceof Error ? error.message : "加载失败") })
    return () => controller.abort()
  }, [owner])

  async function decide(id: string, decision: Decision, positionChecked?: true) {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setOpen(undefined)
    try {
      const result = await forumFetch<{ id: string }>(endpoint, forumBody("PATCH", { id, decision, positionChecked }, owner))
      if (result.id !== id) throw new Error("暂时无法确认处理结果")
      refresh(`已处理 · ${actions[decision][0]}`)
    } catch (error) {
      setQueue(undefined)
      setFailure(error instanceof Error ? error.message : "请刷新后核对处理结果")
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  if (failure) return <div className="mt-6 grid justify-items-start gap-3">
    <p role="alert">{failure}</p><WebButton variant="secondary" onClick={() => refresh()}>重新加载队列</WebButton>
  </div>
  if (!queue) return <p role="status" className="py-6">正在加载队列…</p>
  return <>
    <div className="my-5 flex items-center gap-1 border-b border-border">
      {(Object.keys(sections) as (keyof Queue)[]).map(group =>
        <button key={group} type="button" aria-pressed={section === group} disabled={busy}
          onClick={() => { setOpen(undefined); select(group) }}
          className="min-h-12 flex-1 border-b-2 border-transparent text-sm font-semibold text-muted-foreground aria-pressed:border-[var(--orbit)] aria-pressed:text-[var(--orbit)]">
          {sections[group]} <span className="text-xs tabular-nums">{queue[group].length}</span>
        </button>)}
      <WebButton variant="quiet" size="icon" aria-label="刷新队列" disabled={busy} onClick={() => refresh()}>
        <RefreshCw className="size-4" aria-hidden />
      </WebButton>
    </div>
    {busy && <p role="status" className="py-3">正在提交处理结果…</p>}
    {!queue[section].length && <p className="py-6 text-center text-sm text-muted-foreground">当前队列为空</p>}
    {queue[section].map(item => <article key={item.id} className="mb-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 className="font-semibold [overflow-wrap:anywhere]">{item.name}</h2>
      {"content" in item
        ? <p className="mt-2 whitespace-pre-wrap text-sm leading-6 [overflow-wrap:anywhere]">{item.content}</p>
        : <p className="mt-1 text-sm leading-6 text-muted-foreground">
          {employmentLabel[item.relationship]} · {passLabel[item.status]} · 提交于 {item.submitted.slice(0, 16).replace("T", " ")}
        </p>}
      <WebButton variant="secondary" size="sm" className="mt-3" aria-expanded={open === item.id}
        disabled={busy} onClick={() => setOpen(open === item.id ? undefined : item.id)}>
        {open === item.id ? "收起" : section === "applications" ? "查看证明" : section === "reports" ? "处理举报" : "管理认证"}
      </WebButton>
      {open === item.id && <ReviewActions section={section} id={item.id} owner={owner} decide={decide} />}
    </article>)}
  </>
}

function ReviewActions({ section, owner, id, decide }: {
  section: keyof Queue
  owner: string
  id: string
  decide: (id: string, decision: Decision, positionChecked?: true) => void
}) {
  const [image, setImage] = useState("")
  const [loaded, setLoaded] = useState(false)
  const [position, setPosition] = useState("")
  const [checked, setChecked] = useState(false)
  const [error, setError] = useState("")
  const [decision, setDecision] = useState<Decision>()
  const needsProof = section === "applications"
  const choices: Decision[] = needsProof ? ["verify", "reject"] : section === "reports" ? ["restore", "hide"] : ["revoke"]

  useEffect(() => {
    if (!needsProof) return
    const controller = new AbortController()
    const { signal } = controller
    forumFetch<{ image: string; position?: string | null }>(`${endpoint}?proof=${encodeURIComponent(id)}`, { headers: formHeaders(owner), signal })
      .then(data => {
        if (!/^data:image\/(jpeg|png|webp);base64,/.test(data.image)) throw new Error("证明格式异常，请重新加载队列")
        if (!signal.aborted) {
          setPosition(data.position ?? "")
          setImage(data.image)
        }
      })
      .catch(err => { if (!signal.aborted) setError(err instanceof Error ? err.message : "无法读取证明") })
    return () => controller.abort()
  }, [id, needsProof, owner])

  if (error) return <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>
  return <div className="mt-4 grid gap-3">
    {needsProof && !loaded && <p className="text-sm" role="status">正在读取证明…</p>}
    {image && (
      // eslint-disable-next-line @next/next/no-img-element -- Never proxy a private data URL through an image optimizer.
      <img src={image} alt="任职证明，仅供审核" draggable={false} referrerPolicy="no-referrer"
        className="w-full rounded-xl object-contain" onLoad={() => setLoaded(true)}
        onError={() => { setImage(""); setError("无法显示证明，请重新加载队列") }} />
    )}
    {needsProof && loaded && (position ? <label className="flex min-h-11 items-center gap-3 text-sm">
      <input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} />
      <span className="[overflow-wrap:anywhere]">已核对证明中的职位与「{position}」一致</span>
    </label> : <p className="text-sm">本次仅核实任职关系，不认证职位。</p>)}
    {(!needsProof || loaded) && (decision ? <>
      <p role="status" className="text-sm leading-6">{actions[decision][1]}</p>
      <div className="flex flex-wrap gap-2">
        <WebButton variant="secondary" onClick={() => setDecision(undefined)}>取消</WebButton>
        <WebButton variant={["verify", "restore"].includes(decision) ? "primary" : "danger"}
          disabled={decision === "verify" && !!position && !checked}
          onClick={() => decide(id, decision, decision === "verify" && checked ? true : undefined)}>确认{actions[decision][0]}</WebButton>
      </div>
    </> : <div className="flex flex-wrap gap-2">{choices.map(choice =>
      <WebButton key={choice} variant={["verify", "restore"].includes(choice) ? "primary" : "danger"}
        disabled={choice === "verify" && !!position && !checked}
        onClick={() => setDecision(choice)}>{actions[choice][0]}</WebButton>)}</div>)}
  </div>
}
