"use client"

import { Suspense, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { KeyRound } from "lucide-react"
import { WebButton } from "@/components/ui/web-button"
import { WebSurface } from "@/components/ui/web-surface"
import { getSafeNextPath, withNext } from "@/lib/navigation"

export default function ForgotPasswordPage() {
  return <Suspense fallback={<p role="status" className="p-6 text-center">正在加载找回密码页…</p>}><RecoveryForm /></Suspense>
}

function RecoveryForm() {
  const next = useSearchParams().get("next")
  const loginPath = next ? withNext("/login", getSafeNextPath(next)) : "/login"
  const [email, setEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError("")
    setMessage("")
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }), signal: AbortSignal.timeout(15_000),
      })
      const data = await response.json()
      if (!response.ok) { setError(data.error ?? "暂时无法处理，请稍后再试"); return }
      setMessage(data.message)
    } catch { setError("连接失败，请稍后再试") }
    finally { setBusy(false) }
  }

  return <div className="flex min-h-[80vh] items-center justify-center px-4 py-5">
    <WebSurface variant="elevated" className="w-full max-w-form space-y-4 rounded-3xl px-4 py-5 sm:p-8">
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-muted"><KeyRound className="size-5" aria-hidden /></span>
        <h1 className="text-xl font-semibold">找回密码</h1>
      </div>
      <p className="text-sm leading-6 text-muted-foreground">输入注册时使用的邮箱，查收密码重置链接。</p>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="recovery-email" className="mb-2 block text-sm font-medium">注册邮箱</label>
          <input id="recovery-email" type="email" autoComplete="email" required maxLength={254}
            autoCapitalize="none" spellCheck={false} disabled={busy} placeholder="name@example.com"
            value={email} onChange={(event) => { setEmail(event.target.value); setError(""); setMessage("") }}
            className="w-full rounded-xl border border-input bg-card px-3 py-2.5 text-base focus-visible:outline-2 focus-visible:outline-primary" />
        </div>
        {error && <p role="alert" className="text-sm text-destructive-bright">{error}</p>}
        {message && <p role="status" className="text-sm">{message}</p>}
        <WebButton type="submit" disabled={busy} className="w-full rounded-full">
          {busy ? "提交中…" : "发送重置链接"}
        </WebButton>
      </form>
      <div className="flex justify-between text-sm">
        <Link href={loginPath} className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline">返回登录</Link>
        <Link href="/support" className="inline-flex min-h-11 items-center text-muted-foreground hover:underline">无法使用邮箱？</Link>
      </div>
    </WebSurface>
  </div>
}
