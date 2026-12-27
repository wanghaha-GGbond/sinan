"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

// ── Types ──────────────────────────────────────────────────────────────────

export type AuthUser = {
  id: string
  displayName?: string
  role: string
  trustLevel?: number
}

type AuthState = {
  user: AuthUser | null
  loading: boolean
  sessionUnavailable: boolean
  loggingOut: boolean
  login: (params: LoginParams) => Promise<{ error?: string }>
  register: (params: RegisterParams) => Promise<{ error?: string }>
  logout: () => Promise<void>
  refresh: () => Promise<void>
  clearSession: () => void
}

export type LoginParams = {
  email?: string
  phone?: string
  password: string
}

export type RegisterParams = {
  displayName?: string
  jobBand?: string | null
  yearsOfExperience?: number | null
  email?: string
  phone?: string
  password: string
  inviteCode?: string
  verificationCode?: string
}

// ── Context ────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthState | null>(null)
const sessionEvent = "sinan.web.session-change"

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [sessionUnavailable, setSessionUnavailable] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const sessionRevision = useRef(0)
  const logoutLock = useRef(false)
  const channel = useRef<BroadcastChannel | null>(null)
  const queryClient = useQueryClient()
  const router = useRouter()

  // Only send an invalidation signal. Neither the user id nor any session
  // credential belongs in browser messages, shared storage or a URL.
  const announceChange = useCallback(() => {
    try {
      if (channel.current) {
        channel.current.postMessage("refresh")
        return
      }
      localStorage.setItem(sessionEvent, String(Date.now()))
      localStorage.removeItem(sessionEvent)
    } catch { /* Another tab may disallow storage. Write routes still check the editor. */ }
  }, [])

  // Only call after a confirmed server-side sign-out or account deletion.
  const clearSession = useCallback(() => {
    ++sessionRevision.current
    void queryClient.cancelQueries()
    queryClient.clear()
    setUser(null)
    setSessionUnavailable(false)
    setLoading(false)
    announceChange()
  }, [queryClient, announceChange])

  const refresh = useCallback(async () => {
    const revision = ++sessionRevision.current
    setLoading(true)
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" })
      if (!res.ok) throw new Error("Session lookup failed")
      const data = await res.json()
      if (data?.user !== null && typeof data?.user?.id !== "string") throw new Error("Invalid session response")
      if (revision === sessionRevision.current) {
        setUser(data.user)
        setSessionUnavailable(false)
      }
    } catch {
      if (revision === sessionRevision.current) setSessionUnavailable(true)
    } finally {
      if (revision === sessionRevision.current) setLoading(false)
    }
  }, [])

  // The first refresh reserves revision 1 synchronously. React Strict Mode can
  // replay mount effects, but it must not issue a second lookup or race login.
  useEffect(() => {
    if (sessionRevision.current === 0) void refresh()
  }, [refresh])

  useEffect(() => {
    function revalidate() {
      // A cookie is shared across windows. Remove the old viewer and all
      // private queries immediately, including if the new lookup fails.
      setUser(null)
      setSessionUnavailable(false)
      void queryClient.cancelQueries()
      queryClient.clear()
      void refresh()
    }
    function storage(event: StorageEvent) {
      if (event.key === sessionEvent && event.newValue !== null) revalidate()
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) revalidate()
    }
    try {
      channel.current = new BroadcastChannel(sessionEvent)
      channel.current.onmessage = event => { if (event.data === "refresh") revalidate() }
    } catch { /* Use the storage event on older browsers. */ }
    window.addEventListener("storage", storage)
    window.addEventListener("pageshow", restored)
    return () => {
      channel.current?.close()
      channel.current = null
      window.removeEventListener("storage", storage)
      window.removeEventListener("pageshow", restored)
    }
  }, [queryClient, refresh])

  // An explicit sign-in here may resume a guest reply. A session change in
  // another tab clears this memory-only marker and cannot claim that draft.
  const acceptSession = useCallback(async (account: AuthUser) => {
    if (!account?.id || typeof account.id !== "string") return { error: "未能确认登录账号，请重试" }
    const revision = ++sessionRevision.current
    await queryClient.cancelQueries()
    if (revision !== sessionRevision.current) return { error: "登录状态已变化，请重试" }
    queryClient.clear()
    queryClient.setQueryData(["local-login"], account.id)
    setUser(account)
    setSessionUnavailable(false)
    announceChange()
    return {}
  }, [queryClient, announceChange])

  const login = useCallback(async (params: LoginParams) => {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      })
      const data = await res.json()
      if (!res.ok) {
        return { error: data.error ?? "登录失败" }
      }
      return await acceptSession(data.user)
    } catch {
      return { error: "网络错误，请稍后重试" }
    } finally {
      setLoading(false)
    }
  }, [acceptSession])

  const register = useCallback(async (params: RegisterParams) => {
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      })
      const data = await res.json()
      if (!res.ok) {
        return { error: data.error ?? "注册失败" }
      }
      return await acceptSession(data.user)
    } catch {
      return { error: "网络错误，请稍后重试" }
    } finally {
      setLoading(false)
    }
  }, [acceptSession])

  const logout = useCallback(async () => {
    if (logoutLock.current) return
    logoutLock.current = true
    setLoggingOut(true)
    ++sessionRevision.current
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" })
      if (!response.ok || (await response.json()).success !== true) throw new Error("Logout not confirmed")
      clearSession()
      router.replace("/")
      router.refresh()
    } catch {
      // The httpOnly cookie may still be valid. Never show a false sign-out.
      toast.error("未能确认退出，请重试")
    } finally {
      logoutLock.current = false
      setLoggingOut(false)
      setLoading(false)
    }
  }, [router, clearSession])

  const value = useMemo<AuthState>(
    () => ({ user, loading, sessionUnavailable, loggingOut, login, register, logout, refresh, clearSession }),
    [user, loading, sessionUnavailable, loggingOut, login, register, logout, refresh, clearSession]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return ctx
}
