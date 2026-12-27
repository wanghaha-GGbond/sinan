"use client"

import { Suspense, useState, useEffect, useRef } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { WaterBubble } from "@/components/ui/water-motion"
import { Eye, EyeOff, Mail, Phone, Loader2 } from "lucide-react"

import { WebButton } from "@/components/ui/web-button"
import { WebSurface } from "@/components/ui/web-surface"
import { useAuth } from "@/lib/auth-context"
import { getSafeNextPath, withNext } from "@/lib/navigation"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_RE = /^1[3-9]\d{9}$/

export default function LoginPage() {
  return <Suspense fallback={<p role="status" className="p-6 text-center">正在加载登录页…</p>}><LoginForm /></Suspense>
}

function nextAction(next: string) {
  const { pathname, searchParams } = new URL(next, "https://sinan.local")
  if (/^\/company\/[^/]+\/ratings\/?$/.test(pathname) || pathname === "/rate") return "登录后继续给公司打分"
  if (pathname === "/submit/review") return "登录后继续写匿名评价"
  if (pathname === "/me") return "登录后查看你的打分和帖子"
  if (pathname === "/community" || /^\/company\/[^/]+\/community$/.test(pathname) || pathname === "/") {
    if (searchParams.has("draft") || searchParams.get("compose") === "1") return "登录后继续编辑帖子"
  }
  if (/^\/community\/[^/]+$/.test(pathname) && searchParams.has("draft")) return "登录后继续编辑回复"
  return null
}

function LoginForm() {
  const { login, user } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const nextPath = getSafeNextPath(searchParams.get("next"))
  const action = nextAction(nextPath)
  const [mode, setMode] = useState<"email" | "phone">("email")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [touched, setTouched] = useState<{ email?: boolean; phone?: boolean; password?: boolean }>({})
  const [error, setError] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const emailRef = useRef<HTMLInputElement | null>(null)
  const phoneRef = useRef<HTMLInputElement | null>(null)
  const passwordRef = useRef<HTMLInputElement | null>(null)

  // Redirect if already logged in
  useEffect(() => {
    if (user) router.replace(nextPath)
  }, [user, router, nextPath])

  if (user) return null

  // Field-level validation (only after the field has been blurred once)
  const emailError =
    !touched.email ? null : !email.trim() ? "请输入邮箱"
      : !EMAIL_RE.test(email.trim()) ? "邮箱格式看起来不太对,检查一下 @ 和域名" : null
  const phoneError =
    !touched.phone ? null : !phone.trim() ? "请输入手机号"
      : !PHONE_RE.test(phone.trim()) ? "手机号应该是 11 位数字,以 1 开头" : null
  const passwordError =
    !touched.password ? null : !password ? "请输入密码" : password.length < 8 ? "密码至少 8 位字符" : null

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (submitting) return
    setError("")

    // Mark everything touched on submit so the user sees what's wrong
    setTouched({ [mode]: true, password: true })

    if (mode === "email" && !email.trim()) {
      emailRef.current?.focus()
      return
    }
    if (mode === "phone" && !phone.trim()) {
      phoneRef.current?.focus()
      return
    }
    if (!password) {
      passwordRef.current?.focus()
      return
    }
    const invalidEmail = mode === "email" && !EMAIL_RE.test(email.trim())
    const invalidPhone = mode === "phone" && !PHONE_RE.test(phone.trim())
    const invalidPassword = password.length < 8
    if (invalidEmail || invalidPhone || invalidPassword) {
      if (invalidEmail) emailRef.current?.focus()
      else if (invalidPhone) phoneRef.current?.focus()
      else passwordRef.current?.focus()
      return
    }

    setSubmitting(true)
    const result = await login({
      email: mode === "email" ? email.trim() : undefined,
      phone: mode === "phone" ? phone.trim() : undefined,
      password,
    })
    setSubmitting(false)

    if (result.error) {
      setError(result.error)
    } else {
      router.replace(nextPath)
    }
  }

  const inputBase =
    "w-full rounded-xl border bg-card px-3 py-2.5 text-base text-foreground placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
  const inputNormal = "border-border focus-visible:border-primary"
  const inputError = "border-destructive-bright focus-visible:border-destructive-bright focus-visible:ring-destructive-bright/30 dark:border-destructive dark:focus-visible:border-destructive dark:focus-visible:ring-destructive/30"

  return (
    <div data-water="login" className="flex min-h-[80vh] items-center justify-center px-4">
      <WebSurface variant="elevated" className="w-full max-w-form px-4 py-5 sm:p-8">
        {/* Brand */}
        <div className="mb-5 flex items-center gap-3">
          <div className="shrink-0 [&_[data-bubble]]:!size-14"><WaterBubble /></div>
          <div>
            <h1 className="text-xl font-semibold text-foreground">登录在场</h1>
            {action && <p className="mt-1 text-sm leading-5 text-muted-foreground">{action}</p>}
          </div>
        </div>

        {/* Toggle email / phone */}
        <div className="water-login-switch mb-4 flex rounded-2xl bg-muted p-1 [&>button]:min-h-11">
          <button
            type="button"
            onClick={() => {
              setMode("email")
              setError("")
              setTouched((t) => ({ ...t, phone: false }))
            }}
            aria-pressed={mode === "email"}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition-all ${
              mode === "email"
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Mail className="size-4" />
            邮箱
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("phone")
              setError("")
              setTouched((t) => ({ ...t, email: false }))
            }}
            aria-pressed={mode === "phone"}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition-all ${
              mode === "phone"
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Phone className="size-4" />
            手机
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} noValidate>
          {mode === "email" ? (
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium text-foreground">
                邮箱
              </label>
              <input
                ref={emailRef}
                id="login-email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (error) setError("")
                }}
                onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                placeholder="name@example.com"
                aria-invalid={emailError ? true : undefined}
                aria-describedby={emailError ? "login-email-error" : undefined}
                className={`${inputBase} ${emailError ? inputError : inputNormal}`}
              />
              {emailError ? (
                <p id="login-email-error" className="mt-1.5 text-xs text-destructive-bright dark:text-destructive">
                  {emailError}
                </p>
              ) : null}
            </div>
          ) : (
            <div>
              <label htmlFor="login-phone" className="mb-1.5 block text-sm font-medium text-foreground">
                手机号
              </label>
              <input
                ref={phoneRef}
                id="login-phone"
                type="tel"
                autoComplete="username"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value)
                  if (error) setError("")
                }}
                onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
                placeholder="13800138000"
                maxLength={11}
                inputMode="numeric"
                aria-invalid={phoneError ? true : undefined}
                aria-describedby={phoneError ? "login-phone-error" : undefined}
                className={`${inputBase} ${phoneError ? inputError : inputNormal}`}
              />
              {phoneError ? (
                <p id="login-phone-error" className="mt-1.5 text-xs text-destructive-bright dark:text-destructive">
                  {phoneError}
                </p>
              ) : null}
            </div>
          )}

          <div className="mt-1">
            <div className="flex items-center justify-between text-sm">
              <label htmlFor="login-password" className="font-medium text-foreground">
                密码
              </label>
              <Link href={withNext("/forgot-password", nextPath)} className="inline-flex min-h-11 items-center text-muted-foreground hover:underline">忘记密码？</Link>
            </div>
            <div className="relative">
              <input
                ref={passwordRef}
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                maxLength={4096}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  if (error) setError("")
                }}
                onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                placeholder="至少 8 位字符"
                aria-invalid={passwordError ? true : undefined}
                aria-describedby={passwordError ? "login-password-error" : undefined}
                className={`${inputBase} pr-12 ${passwordError ? inputError : inputNormal}`}
              />
              <button
                type="button"
                aria-label={showPassword ? "隐藏密码" : "显示密码"}
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-xl text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
            {passwordError ? (
              <p id="login-password-error" className="mt-1.5 text-xs text-destructive-bright dark:text-destructive">
                {passwordError}
              </p>
            ) : null}
          </div>

          {error ? (
            <p id="login-error" role="alert" className="mt-3 rounded-xl bg-destructive-bright/10 px-4 py-2.5 text-sm text-destructive-bright dark:bg-destructive/10 dark:text-destructive">
              {error}
            </p>
          ) : null}

          <WebButton
            type="submit"
            variant="primary"
            size="lg"
            disabled={submitting}
            className="mt-5 w-full rounded-full"
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                登录中…
              </>
            ) : (
              "登录"
            )}
          </WebButton>
        </form>

        <p className="mt-2 text-center text-sm text-muted-foreground">
          还没有账号？{" "}
          <Link href={withNext("/register", nextPath)} className="inline-flex min-h-11 min-w-11 items-center justify-center font-semibold text-primary hover:underline">
            注册
          </Link>
        </p>
      </WebSurface>
    </div>
  )
}
