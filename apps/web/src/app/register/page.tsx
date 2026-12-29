"use client"

import { isRegistrationCodeReceipt, registrationRetryAfter } from "@sinan/shared"
import { Suspense, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { ChevronDown, Loader2, Mail } from "lucide-react"
import { ProfileFields } from "@/components/identity/profile-fields"
import { parseRegistrationProfile, type ProfileInput } from "@/lib/profile-basics"
import { WebButton } from "@/components/ui/web-button"
import { WebSurface } from "@/components/ui/web-surface"
import { useAuth } from "@/lib/auth-context"
import { getSafeNextPath, withNext } from "@/lib/navigation"

const emptyProfile = { displayName: "", jobBand: "", years: "" }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Field = keyof ProfileInput | "email" | "invite" | "code" | "send" | "password" | "confirmation" | "form"

export default function RegisterPage() {
  return <Suspense fallback={<p role="status" className="p-6 text-center">正在加载注册页…</p>}><RegisterForm /></Suspense>
}

function RegisterForm() {
  const { register, user } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const nextPath = getSafeNextPath(searchParams.get("next"), "/me")
  const loginPath = withNext("/login", nextPath)
  const [details, setDetails] = useState(false)
  const [profile, setProfile] = useState(emptyProfile)
  const [email, setEmail] = useState("")
  const [verificationCode, setVerificationCode] = useState("")
  const [password, setPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [inviteCode, setInviteCode] = useState(() => searchParams.get("invite")?.toUpperCase() ?? "")
  const [config, setConfig] = useState<{ inviteRequired: boolean; emailDeliveryAvailable?: boolean } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [sending, setSending] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [issue, setIssue] = useState<{ field: Field; message: string }>()
  const delivery = useRef<AbortController | null>(null)
  const deadline = useRef({ until: 0, limited: false })
  const registering = useRef(false)

  useEffect(() => { if (user) router.replace(nextPath) }, [user, router, nextPath])
  useEffect(() => {
    const controller = new AbortController()
    const timeout = setTimeout(() => {
      controller.abort()
      setError("加载注册信息超时，请重试。")
    }, 15_000)
    fetch("/api/config/register", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error()
        const result = await response.json()
        if (typeof result.inviteRequired !== "boolean") throw new Error()
        if (!controller.signal.aborted) setConfig(result)
      })
      .catch(() => { if (!controller.signal.aborted) setError("暂时无法加载注册信息，请重试。") })
      .finally(() => clearTimeout(timeout))
    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [attempt])
  useEffect(() => () => {
    delivery.current?.abort()
    delivery.current = null
  }, [])
  const coolingDown = cooldown > 0
  useEffect(() => {
    if (!coolingDown) return
    const tick = () => setCooldown(Math.max(0, Math.ceil((deadline.current.until - Date.now()) / 1000)))
    const timer = setInterval(tick, 1000)
    document.addEventListener("visibilitychange", tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [coolingDown])
  useEffect(() => {
    if (!issue) return
    const input = document.getElementById("registration-" + issue.field)
    const target = input && !input.matches(":disabled") ? input : document.getElementById("registration-error")
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: "center", behavior: "instant" })
  }, [issue])

  function waitForResend(seconds: number, limited = false) {
    deadline.current = { until: Date.now() + seconds * 1000, limited }
    setCooldown(seconds)
  }
  function resetDelivery() {
    delivery.current?.abort()
    delivery.current = null
    setSending(false)
    setNotice("")
    setIssue(undefined)
    setVerificationCode("")
    // A 429 may be an IP limit. Editing an address or invite must not dismiss it.
    if (!deadline.current.limited || deadline.current.until <= Date.now()) waitForResend(0)
  }
  function report(field: Field, message: string) {
    setIssue({ field, message })
    return false
  }
  function fieldProps(field: Field) {
    const invalid = issue?.field === field
    return {
      id: "registration-" + field,
      "aria-invalid": invalid && field !== "send" ? true : undefined,
      "aria-describedby": invalid ? "registration-error" : undefined,
      onInput: () => {
        if (invalid || issue?.field === "form" || (field === "password" && issue?.field === "confirmation")) setIssue(undefined)
      },
    }
  }
  function fieldError(field: Field) {
    return issue?.field === field && <p id="registration-error" role="alert" tabIndex={-1}
      className="mt-1 text-sm font-normal text-destructive">{issue.message}</p>
  }
  function validEmailAndInvite() {
    if (!EMAIL_RE.test(email.trim()) || email.trim().length > 254) return report("email", "请输入有效邮箱")
    if (config?.inviteRequired && !inviteCode.trim()) return report("invite", "请输入邀请码")
    return true
  }

  async function sendCode() {
    if (!config || config.emailDeliveryAvailable === false || cooldown || delivery.current || registering.current) return
    setIssue(undefined)
    setNotice("")
    if (!validEmailAndInvite()) return
    const request = new AbortController()
    delivery.current = request
    const timer = setTimeout(() => request.abort(), 15_000)
    setSending(true)
    try {
      const response = await fetch("/api/auth/register-code", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: request.signal,
        body: JSON.stringify({ email: email.trim().toLowerCase(), inviteCode: inviteCode.trim() || undefined }),
      })
      const result = await response.json().catch(() => null)
      // Editing the destination invalidates this response, even after an A→B→A change.
      if (delivery.current !== request) return
      if (response.status === 429) waitForResend(registrationRetryAfter(response.headers.get("Retry-After")), true)
      if (!isRegistrationCodeReceipt(result, response.status)) {
        const message = !response.ok && typeof result?.error === "string" && result.error.trim()
          ? result.error : "未能确认发送结果，请重试。"
        const field = config.inviteRequired && /邀请码/.test(message) ? "invite"
          : response.status === 409 || /有效邮箱/.test(message) ? "email" : "send"
        report(field, message)
        return
      }
      waitForResend(result.retryAfter)
      setVerificationCode("")
      setNotice("验证码已发送，请查看邮箱")
      if (document.activeElement === document.body || document.activeElement?.id === "registration-send") {
        document.getElementById("registration-code")?.focus()
      }
    } catch {
      if (delivery.current === request) report("send", request.signal.aborted ? "发送超时，请重试。" : "网络异常，请稍后重试。")
    } finally {
      clearTimeout(timer)
      if (delivery.current === request) {
        delivery.current = null
        setSending(false)
      }
    }
  }

  function advance(event: React.KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement) || event.nativeEvent.isComposing) return
    // Moving through the fields must never trigger an email or a registration.
    event.preventDefault()
    if (event.repeat) return
    const id = event.target.id
    if (id === "registration-email" && config?.inviteRequired) {
      document.getElementById("registration-invite")?.focus()
    } else if (id === "registration-email" || id === "registration-invite") {
      document.getElementById(coolingDown || sending ? "registration-code" : "registration-send")?.focus()
    } else if (id === "registration-code") {
      document.getElementById("registration-password")?.focus()
    } else if (id === "registration-password") {
      document.getElementById("registration-confirmation")?.focus()
    } else if (details && id === "registration-confirmation") {
      document.getElementById("registration-displayName")?.focus()
    } else if (id === "registration-displayName") {
      document.getElementById("registration-jobBand")?.focus()
    } else if (id === "registration-jobBand") {
      document.getElementById("registration-years")?.focus()
    } else {
      event.currentTarget.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus()
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!config || config.emailDeliveryAvailable === false || delivery.current || registering.current) return
    setIssue(undefined)
    if (!validEmailAndInvite()) return
    if (!/^\d{6}$/.test(verificationCode)) return report("code", "请输入 6 位邮箱验证码")
    if (password.length < 8 || password.length > 128) return report("password", "密码需要 8–128 位字符")
    if (confirmation !== password) return report("confirmation", "两次密码输入不一致")
    const parsed = parseRegistrationProfile(details ? profile : emptyProfile)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      if (issue.path[0] === "yearsOfExperience") return report("years", "工作年限请填 0–60 的整数")
      return report(issue.path[0] === "jobBand" ? "jobBand" : "displayName", issue.message)
    }
    registering.current = true
    setSubmitting(true)
    try {
      const result = await register({ ...parsed.data, email: email.trim().toLowerCase(), verificationCode, password, inviteCode: inviteCode.trim() || undefined })
      if (result.error) {
        const message = typeof result.error === "string" ? result.error : "注册失败，请重试。"
        const field = config.inviteRequired && /邀请码/.test(message) ? "invite" : /验证码/.test(message) ? "code"
          : /邮箱/.test(message) ? "email" : /密码/.test(message) ? "password" : "form"
        if (field === "code") setNotice("")
        report(field, message)
      } else router.replace(nextPath)
    } finally {
      registering.current = false
      setSubmitting(false)
    }
  }

  if (user) return null
  const inputClass = "mt-1.5 min-h-11 w-full rounded-xl border border-input bg-card px-3 py-2 text-base font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
  const unavailable = config?.emailDeliveryAvailable === false
  const retry = () => {
    setError("")
    setConfig(null)
    setAttempt(count => count + 1)
  }

  return (
    <section className="mx-auto flex min-h-[80vh] w-full max-w-form items-center px-4 py-5 sm:py-10">
      <WebSurface variant="elevated" className="w-full min-w-0 rounded-3xl px-4 py-5 sm:p-8">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-muted"><Mail className="size-5" aria-hidden /></span>
          <h1 className="text-xl font-semibold">注册在场</h1>
        </div>
        {(!config || unavailable) && <div className="mt-5 text-sm leading-6">
          {error ? <p role="alert">{error}</p> : <p role="status">{unavailable ? "邮箱验证暂不可用，请稍后再试。" : "正在确认注册方式…"}</p>}
          {(unavailable || error) && (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <WebButton asChild className="rounded-full"><Link href={loginPath}>已有账号登录</Link></WebButton>
              <WebButton type="button" className="rounded-full" variant="secondary" onClick={retry}>重新检查</WebButton>
            </div>
          )}
        </div>}
        {config && !unavailable && <p className="mt-3 text-sm text-muted-foreground">
          {config.inviteRequired ? "请输入邮箱和邀请码，再获取验证码。" : "使用邮箱验证码创建账号。"}
          {nextPath !== "/" && nextPath !== "/me" && "注册后将返回刚才的页面。"}
        </p>}
        {config && <form onSubmit={submit} onKeyDown={advance} className="mt-4" noValidate>
          <fieldset
            disabled={unavailable || submitting}
            className={unavailable ? "min-w-0 space-y-3 border-t border-border pt-4 text-muted-foreground" : "min-w-0 space-y-3"}
          >
            <div>
              <label htmlFor="registration-email" className="text-sm font-medium">邮箱</label>
              <input {...fieldProps("email")} type="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
                maxLength={254} value={email} onChange={event => { setEmail(event.target.value); resetDelivery() }}
                placeholder="name@example.com" className={inputClass} />
              {fieldError("email")}
            </div>
            {config.inviteRequired && !unavailable && <div>
              <label htmlFor="registration-invite" className="text-sm font-medium">邀请码</label>
              <input {...fieldProps("invite")} value={inviteCode} onChange={event => { setInviteCode(event.target.value.toUpperCase()); resetDelivery() }}
                maxLength={8} autoCapitalize="characters" spellCheck={false} className={inputClass} />
              {fieldError("invite")}
            </div>}
            <div className="text-sm font-medium">
              <label htmlFor="registration-code">邮箱验证码</label>
              <div className="mt-1.5 flex min-w-0 items-center gap-2">
                <input {...fieldProps("code")} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={verificationCode}
                  onChange={event => setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="6 位数字" className={inputClass + " mt-0! min-w-0 flex-1 tabular-nums"} />
                <WebButton {...fieldProps("send")} type="button" variant="secondary" onClick={() => void sendCode()}
                  disabled={unavailable || sending || submitting || coolingDown} className="px-2.5 tabular-nums">
                  {sending ? "发送中…" : cooldown ? cooldown + " 秒后重发" : "获取验证码"}
                </WebButton>
              </div>
              {fieldError("code")}
              {fieldError("send")}
              {notice && <p role="status" className="mt-1 font-normal text-primary-deep">{notice}</p>}
            </div>
            {!unavailable && <>
              <div>
                <label htmlFor="registration-password" className="text-sm font-medium">密码</label>
                <input {...fieldProps("password")} type="password" autoComplete="new-password" minLength={8} maxLength={128} value={password}
                  onChange={event => setPassword(event.target.value)} placeholder="8–128 位字符" className={inputClass} />
                {fieldError("password")}
              </div>
              <div>
                <label htmlFor="registration-confirmation" className="text-sm font-medium">确认密码</label>
                <input {...fieldProps("confirmation")} type="password" autoComplete="new-password" maxLength={128} value={confirmation}
                  onChange={event => setConfirmation(event.target.value)} className={inputClass} />
                {fieldError("confirmation")}
              </div>
              <div>
                <button type="button" className="flex min-h-11 w-full items-center gap-2 text-left text-sm font-medium"
                  aria-expanded={details} aria-controls="registration-profile"
                  onClick={() => {
                    setDetails(!details)
                    if (issue && ["displayName", "jobBand", "years"].includes(issue.field)) setIssue(undefined)
                  }}>
                  个人资料
                  <span className="text-xs font-normal text-muted-foreground">选填</span>
                  <ChevronDown aria-hidden className={`ml-auto size-4 ${details ? "rotate-180" : ""}`} />
                </button>
                <div id="registration-profile" hidden={!details}>
                  {details && <ProfileFields registration value={profile} invalid={issue?.field} onChange={value => {
                    setProfile(value)
                    if (issue && ["displayName", "jobBand", "years", "form"].includes(issue.field)) setIssue(undefined)
                  }} />}
                  {fieldError("displayName")}
                  {fieldError("jobBand")}
                  {fieldError("years")}
                </div>
                {!details && (profile.displayName || profile.jobBand || profile.years) &&
                  <p className="text-xs text-muted-foreground">已收起，本次注册不提交个人资料。</p>}
              </div>
              {fieldError("form")}
              <p className="text-xs leading-6 text-muted-foreground">
                注册即表示同意<Link href="/legal/terms" className="underline">用户协议</Link>和<Link href="/legal/privacy" className="underline">隐私政策</Link>。注册邮箱不会在个人主页或公司论坛公开。
              </p>
            </>}
            <WebButton type="submit" variant={unavailable ? "secondary" : "primary"} disabled={unavailable || submitting || sending} className="w-full rounded-full">
              {submitting ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" />注册中…</> : "注册"}
            </WebButton>
          </fieldset>
        </form>}
        {config && !unavailable && <p className="mt-2 text-center text-sm text-muted-foreground">已有账号？<Link href={loginPath} onNavigate={() => {
          resetDelivery()
          setEmail("")
          setPassword("")
          setConfirmation("")
          setInviteCode("")
          setProfile(emptyProfile)
          setDetails(false)
        }} className="inline-flex min-h-11 min-w-11 items-center justify-center font-semibold text-primary-deep hover:underline">登录</Link></p>}
      </WebSurface>
    </section>
  )
}
