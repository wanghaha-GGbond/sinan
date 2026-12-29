import { BrandMark } from "../components/BrandMark"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useCallback, useEffect, useRef, useState } from "react"
import { Keyboard, ScrollView, StyleSheet, Text, type TextInput, View } from "react-native"
import { Link, router, useFocusEffect, useLocalSearchParams } from "expo-router"
import { themed } from "../components/Appearance"
import { SolidButton } from "../components/SolidButton"
import { AppFooter } from "../components/AppShellBits"
import { SolidCard } from "../components/SolidCard"
import { SolidInput } from "../components/SolidInput"
import { PasswordInput, usePasswordVisibility } from "../components/PasswordInput"
import { feedback } from "../lib/haptics"
import { ApiError, login, onExternalSessionChange, requestPasswordReset } from "../lib/api"
import { authReturnParams, getSafeAppPath } from "../lib/navigation"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_RE = /^1[3-9]\d{9}$/
const normalizedEmail = (value: string) => value.trim().toLowerCase()
// Keep a server throttle across screen changes, never an address or reset link.
let recoveryLimitedUntil = 0
const secondsLeft = (deadline: number) => Math.max(0, Math.ceil((deadline - Date.now()) / 1000))

// iOS Contacts often pastes a country prefix, spaces or nonbreaking hyphens.
// Only strip the mainland prefix for a complete number. Never truncate digits.
function phoneNumber(value: string) {
  return value.normalize("NFKC").replace(/[\s()\-\u2010-\u2015]/g, "").replace(/^(?:\+86|0086|86)(?=1\d{10}$)/, "")
}

function loginHint(next: string) {
  if (next === "/add-company" || next.startsWith("/add-company?")) return "登录后继续添加公司"
  if (next === "/submit" || next.startsWith("/submit?")) return "登录后继续写匿名评价"
  if (next.endsWith("/ratings")) return "登录后继续给公司打分"
  if (next.includes("compose=1")) return "登录后继续发帖"
  if (next.includes("replyTo=")) return "登录后继续回复"
  if (next === "/notifications") return "登录后查看回复和审核结果"
  if (next === "/me") return "登录后查看你的打分和帖子"
  return "选工作，先听在场的人"
}

function Recovery({ email, setEmail, back }: { email: string; setEmail: (email: string) => void; back: () => void }) {
  const S = useStyles()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const sending = useRef(false)
  const address = useRef<TextInput>(null)
  const deadline = useRef(recoveryLimitedUntil)
  const [cooldown, setCooldown] = useState(() => secondsLeft(deadline.current))
  const waiting = cooldown > 0
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => setCooldown(secondsLeft(deadline.current)), 1000)
    return () => clearInterval(timer)
  }, [waiting])

  function waitUntil(until: number) {
    deadline.current = Math.max(until, recoveryLimitedUntil)
    setCooldown(secondsLeft(deadline.current))
  }

  async function send() {
    if (sending.current || waiting) return
    if (Date.now() < recoveryLimitedUntil) return waitUntil(recoveryLimitedUntil)
    setError("")
    if (!EMAIL_RE.test(email.trim())) {
      address.current?.focus()
      return setError("请输入有效邮箱")
    }
    Keyboard.dismiss()
    sending.current = true
    setBusy(true)
    setNotice("")
    try {
      const response = await requestPasswordReset(normalizedEmail(email))
      setNotice(response.message)
      waitUntil(Date.now() + 60_000)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 429) {
        recoveryLimitedUntil = Math.max(recoveryLimitedUntil, Date.now() + (cause.retryAfter ?? 60) * 1000)
        waitUntil(recoveryLimitedUntil)
      }
      if (cause instanceof ApiError && cause.status === 502 && cause.message === "服务响应格式错误") {
        return setError("未能确认发送结果，请检查邮箱后重试。")
      }
      setError(cause instanceof ApiError && /[一-鿿]/.test(cause.message) ? cause.message : "找回密码暂不可用，请稍后再试")
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  return <SolidCard variant="elevated" style={S.card}>
    <Text accessibilityRole="header" style={S.title}>找回密码</Text>
    <View style={S.form}>
      <Text style={S.subtitle}>输入注册邮箱，通过邮件中的链接设置新密码，再返回这里登录。</Text>
      <Field label="注册邮箱">
        <SolidInput ref={address} style={S.input} accessibilityLabel="注册邮箱" editable={!busy} value={email} maxLength={254} keyboardType="email-address"
          blurOnSubmit={false} spellCheck={false} aria-invalid={error === "请输入有效邮箱"}
          autoCapitalize="none" autoCorrect={false} autoComplete="email" placeholder="name@example.com"
          onChangeText={value => {
            if (normalizedEmail(value) !== normalizedEmail(email)) {
              setNotice("")
              waitUntil(recoveryLimitedUntil)
            }
            setEmail(value)
            setError("")
          }} returnKeyType="send" onSubmitEditing={send} />
      </Field>
      {!!error && <Text accessibilityRole="alert" style={S.errorText}>{error}</Text>}
      {!!notice && <>
        <Text role="status" accessibilityLiveRegion="polite" style={S.subtitle}>{notice}</Text>
        <Text style={S.subtitle}>请在 15 分钟内打开最新邮件中的链接。没收到时，也请检查垃圾邮件。</Text>
      </>}
      <SolidButton title={busy ? "提交中…" : waiting ? `${cooldown} 秒后重发` : notice ? "重新发送重置链接" : "发送重置链接"}
        disabled={busy || waiting} onPress={() => void send()} />
      <SolidButton title="返回登录" variant="secondary" onPress={back} />
    </View>
  </SolidCard>
}

export default function LoginScreen() {
  const S = useStyles()
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ next?: string | string[] }>()
  const nextPath = getSafeAppPath(params.next)
  const [mode, setMode] = useState<"email" | "phone">("email")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [password, setPassword] = useState("")
  const visibility = usePasswordVisibility()
  const { conceal } = visibility
  const [error, setError] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [recovering, setRecovering] = useState(false)
  const accountInput = useRef<TextInput>(null)
  const passwordInput = useRef<TextInput>(null)
  const attempt = useRef<AbortController | null>(null)

  const clear = useCallback(() => {
    attempt.current?.abort()
    attempt.current = null
    conceal()
    setSubmitting(false)
    setPassword("")
    setError("")
    setEmail("")
    setPhone("")
    setRecovering(false)
  }, [conceal])

  useFocusEffect(useCallback(() => {
    const stop = onExternalSessionChange(() => {
      clear()
      setError("登录状态已更改，请重新确认账号。")
    })
    return () => { stop(); clear() }
  }, [clear]))

  function switchMode(next: "email" | "phone") {
    if (submitting || next === mode) return
    feedback("selection")
    conceal()
    setPassword("")
    setError("")
    setMode(next)
  }

  function finishRecovery() {
    if (EMAIL_RE.test(email.trim())) setMode("email")
    setRecovering(false)
  }

  function validAccount() {
    const valid = mode === "email" ? EMAIL_RE.test(email.trim()) : PHONE_RE.test(phoneNumber(phone))
    if (!valid) {
      setError(mode === "email" ? "请输入有效邮箱" : "请输入有效手机号")
      accountInput.current?.focus()
    }
    return valid
  }

  async function submit() {
    if (attempt.current) return
    conceal()
    if (!validAccount()) return
    setError("")
    if (password.length < 8 || password.length > 4096) {
      setError(password.length < 8 ? "密码至少 8 位字符" : "密码长度超过登录限制，请重新输入")
      passwordInput.current?.focus()
      return
    }
    Keyboard.dismiss()
    const controller = new AbortController()
    attempt.current = controller
    setSubmitting(true)
    try {
      await login({
        ...(mode === "email" ? { email: email.trim().toLowerCase() } : { phone: phoneNumber(phone) }),
        password,
      }, controller.signal)
      if (!controller.signal.aborted) {
        feedback("success")
        router.replace(nextPath as never)
      }
    } catch (cause) {
      if (controller.signal.aborted) return
      feedback("error")
      if (cause instanceof ApiError && cause.status === 429 && cause.retryAfter) {
        return setError(`登录尝试过于频繁，请在 ${cause.retryAfter} 秒后重试。`)
      }
      setError(cause instanceof ApiError && /[一-鿿]/.test(cause.message) ? cause.message : "登录失败，请稍后重试")
    } finally {
      if (attempt.current === controller) {
        attempt.current = null
        setSubmitting(false)
      }
    }
  }

  return (
    <ScrollView style={S.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[S.content, { paddingTop: Math.max(insets.top + 16, 32), paddingBottom: insets.bottom + 32 }]}>
      <SolidButton title="‹ 返回" variant="ghost" size="sm" style={{ alignSelf: "flex-start", minHeight: 44 }}
        onPress={() => {
          if (recovering) return finishRecovery()
          clear()
          if (router.canGoBack()) router.back()
          else router.replace("/")
        }} />
      {recovering ? <Recovery email={email} setEmail={setEmail} back={finishRecovery} /> : <SolidCard variant="elevated" style={S.card}>
        <View style={S.brand}>
          <View style={S.brandMark}>
            <BrandMark size={42} />
          </View>
          <Text accessibilityRole="header" style={S.title}>登录在场</Text>
          <Text style={S.subtitle}>{loginHint(nextPath)}</Text>
        </View>

        <View style={S.segment}>
          <SolidButton title="邮箱" selected={mode === "email"} disabled={submitting} variant={mode === "email" ? "secondary" : "ghost"}
            onPress={() => switchMode("email")} style={S.segmentButton} />
          <SolidButton title="手机" selected={mode === "phone"} disabled={submitting} variant={mode === "phone" ? "secondary" : "ghost"}
            onPress={() => switchMode("phone")} style={S.segmentButton} />
        </View>

        <View style={S.form}>
          <Field label={mode === "email" ? "邮箱" : "手机号"}>
            <SolidInput key={mode} ref={accountInput} style={S.input} editable={!submitting}
              accessibilityLabel={mode === "email" ? "邮箱" : "手机号"} value={mode === "email" ? email : phone}
              onFocus={conceal} onChangeText={value => {
                conceal()
                setError("")
                if (mode === "email") {
                  if (email && normalizedEmail(email) !== normalizedEmail(value)) setPassword("")
                  setEmail(value)
                } else {
                  if (phone && phoneNumber(phone) !== phoneNumber(value)) setPassword("")
                  setPhone(value)
                }
              }}
              placeholder={mode === "email" ? "name@example.com" : "13800138000"}
              keyboardType={mode === "email" ? "email-address" : "phone-pad"}
              autoComplete="username" autoCapitalize="none" autoCorrect={false} spellCheck={false}
              inputAccessoryViewButtonLabel={mode === "phone" ? "下一步" : undefined}
              maxLength={mode === "email" ? 254 : 32} returnKeyType="next" blurOnSubmit={false}
              onSubmitEditing={() => { if (validAccount()) passwordInput.current?.focus() }} />
          </Field>

          <Field label="密码">
            <PasswordInput visibility={visibility} ref={passwordInput} accessibilityLabel="密码" style={S.input} editable={!submitting}
              value={password} onChangeText={value => { setPassword(value); setError("") }}
              placeholder="至少 8 位字符" autoComplete="current-password" returnKeyType="go" onSubmitEditing={submit} />
          </Field>

          {error ? (
            <View style={S.errorBox} accessibilityRole="alert" accessibilityLiveRegion="assertive">
              <Text style={S.errorText}>{error}</Text>
            </View>
          ) : null}

          <SolidButton title={submitting ? "登录中..." : "登录"} size="lg" disabled={submitting} onPress={() => void submit()} />
        </View>

        <View style={S.switchLine}>
          <SolidButton title="忘记密码？" size="sm" variant="ghost" disabled={submitting}
            onPress={() => { conceal(); setPassword(""); setError(""); setRecovering(true) }} />
          <Link replace href={{ pathname: "/register", params: authReturnParams(nextPath) }} asChild>
            <SolidButton title="注册" variant="ghost" size="sm" disabled={submitting} />
          </Link>
        </View>
      </SolidCard>}
      <AppFooter />
    </ScrollView>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const S = useStyles()
  return (
    <View style={S.field}>
      <Text style={S.label}>{label}</Text>
      {children}
    </View>
  )
}

const useStyles = themed(COLORS => StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { width: "100%", maxWidth: 510, alignSelf: "center", flexGrow: 1, justifyContent: "center", padding: 20, paddingBottom: 96 },
  card: { padding: 22 },
  brand: { alignItems: "center", gap: 8, marginBottom: 26 },
  brandMark: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: COLORS.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 22, fontWeight: "900", color: COLORS.ink },
  subtitle: { fontSize: 14, lineHeight: 22, color: COLORS.muted },
  segment: { flexDirection: "row", borderRadius: 18, backgroundColor: COLORS.surfaceHover, padding: 4, gap: 4 },
  segmentButton: { flex: 1, shadowOpacity: 0, elevation: 0 },
  form: { gap: 14, marginTop: 18 },
  field: { gap: 7 },
  input: { minHeight: 46, fontSize: 16 },
  label: { fontSize: 13, fontWeight: "800", color: COLORS.textSecondary },
  errorBox: { borderRadius: 14, backgroundColor: COLORS.dangerSoft, padding: 12 },
  errorText: { fontSize: 13, color: COLORS.danger, fontWeight: "700" },
  switchLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", marginTop: 14, gap: 4 },
}))
