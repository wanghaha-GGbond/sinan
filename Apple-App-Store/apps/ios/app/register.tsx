import { useLegalReader } from "../components/LegalReader"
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
import { ApiError, onExternalSessionChange, register, requestRegistrationCode, registrationConfig, type RegistrationConfig } from "../lib/api"
import { authReturnParams, getSafeAppPath } from "../lib/navigation"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
type InputName = "email" | "invite" | "code" | "password" | "confirm"
type Problem = { field: InputName | "form"; message: string }

// A server rate limit applies even after changing address. Only this expiry
// survives leaving the screen, never the address, invitation or code.
let limitedUntil = 0
const secondsLeft = (until: number) => Math.max(0, Math.ceil((until - Date.now()) / 1000))

function compactCode(value: string) {
  return value.normalize("NFKC").replace(/[\s\-\u2010-\u2015]/g, "")
}

export default function RegisterScreen() {
  const { openPolicy, reader } = useLegalReader()
  const S = useStyles()
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ next?: string | string[] }>()
  const nextPath = getSafeAppPath(params.next)
  const [email, setEmail] = useState("")
  const [verificationCode, setVerificationCode] = useState("")
  const [config, setConfig] = useState<RegistrationConfig | null>()
  const [retry, setRetry] = useState(0)
  const scroll = useRef<ScrollView>(null)
  const inputs = useRef<Partial<Record<InputName, TextInput | null>>>({})
  const revision = useRef(0)
  const sendingNow = useRef(false)
  const saving = useRef<AbortController | null>(null)
  const deadline = useRef(0)
  const [hasCode, setHasCode] = useState(false)
  const visibility = usePasswordVisibility()
  const { conceal } = visibility
  useFocusEffect(useCallback(() => {
    let live = true
    setConfig(undefined)
    setCooldown(secondsLeft(limitedUntil))
    registrationConfig().then(value => { if (live) setConfig(value) }).catch(() => { if (live) setConfig(null) })
    function clearForm() {
      conceal()
      revision.current++
      deadline.current = 0
      sendingNow.current = false
      saving.current?.abort()
      saving.current = null
      setHasCode(false)
      setCooldown(secondsLeft(limitedUntil))
      setSending(false)
      setSubmitting(false)
      setPassword("")
      setEmail("")
      setInviteCode("")
      setConfirmPassword("")
      setVerificationCode("")
      setNotice("")
      setError(undefined)
    }
    const stop = onExternalSessionChange(() => {
      clearForm()
      setError({ field: "form", message: "登录状态已更改，请重新确认账号。" })
    })
    return () => {
      live = false
      stop()
      clearForm()
    }
  }, [retry, conceal]))

  const [sending, setSending] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [notice, setNotice] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [inviteCode, setInviteCode] = useState("")
  const [error, setError] = useState<Problem>()
  const [submitting, setSubmitting] = useState(false)

  const waiting = cooldown > 0
  const canRegister = !!config && (config.emailDeliveryAvailable || hasCode)
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => setCooldown(secondsLeft(Math.max(deadline.current, limitedUntil))), 1000)
    return () => clearInterval(timer)
  }, [waiting])

  function changeRecipient() {
    conceal()
    revision.current++
    sendingNow.current = false
    deadline.current = 0
    setSending(false)
    setCooldown(secondsLeft(limitedUntil))
    setVerificationCode("")
    setNotice("")
    setError(undefined)
  }

  function focus(field: InputName) {
    const current = revision.current
    requestAnimationFrame(() => {
      if (current !== revision.current) return
      const input = inputs.current[field]
      const inner = scroll.current?.getInnerViewNode()
      input?.focus()
      if (inner) input?.measureLayout(inner, (_, y) => {
        if (current === revision.current && input.isFocused()) scroll.current?.scrollTo({ y: Math.max(0, y - 40), animated: false })
      })
    })
  }

  function fail(field: Problem["field"], message: string) {
    setError({ field, message })
    if (field !== "form") focus(field)
  }
  function validate(field: InputName) {
    if (field === "email" && !EMAIL_RE.test(email.trim())) return fail(field, "请输入有效邮箱")
    if (field === "invite" && config?.inviteRequired && !/^[A-Za-z0-9]{8}$/.test(inviteCode.trim())) {
      return fail(field, inviteCode.trim() ? "请输入 8 位邀请码" : "请输入邀请码")
    }
    if (field === "code" && !/^\d{6}$/.test(verificationCode)) return fail(field, "请输入 6 位邮箱验证码")
    if (field === "password" && password.length < 8) return fail(field, "密码至少 8 位字符")
    if (field === "password" && password.length > 128) return fail(field, "密码最多 128 位字符")
    if (field === "confirm" && password !== confirmPassword) return fail(field, "两次密码输入不一致")
    return true
  }
  function problem(field: Problem["field"]) {
    return error?.field === field ? error.message : undefined
  }
  function serverError(cause: unknown, fallback: "code" | "form") {
    const message = cause instanceof ApiError && /[一-鿿]/.test(cause.message) ? cause.message :
      fallback === "code" ? "发送失败，请稍后重试" : "注册失败，请稍后重试"
    if (cause instanceof ApiError) {
      if (fallback === "form" && cause.status === 429 && cause.retryAfter) {
        return fail("form", `注册尝试过于频繁，请在 ${cause.retryAfter} 秒后重试。`)
      }
      if (fallback === "form" && (cause.status === 408 || cause.status === 0 || cause.status === 502)) {
        return fail("form", "未能确认注册结果。请先尝试用刚填写的邮箱和密码登录，以免重复注册。")
      }
      if (fallback === "code" && cause.status === 502 && message === "服务响应格式错误") {
        return fail("code", "未能确认发送结果，请重试。")
      }
      if (cause.status === 409 || message.includes("有效邮箱")) return fail("email", message)
      if (config?.inviteRequired && (cause.status === 422 || message.includes("邀请码"))) return fail("invite", message)
      if (cause.status === 400 && message.includes("验证码")) {
        setVerificationCode("")
        return fail("code", message)
      }
      if (cause.status === 400 && message.includes("密码")) return fail("password", message)
    }
    fail(fallback, message)
  }

  async function sendCode() {
    if (sendingNow.current || saving.current || cooldown || !config?.emailDeliveryAvailable) return
    conceal()
    if (Date.now() < limitedUntil) { setCooldown(secondsLeft(limitedUntil)); return }
    if (!validate("email") || !validate("invite")) return
    const current = ++revision.current
    sendingNow.current = true
    setError(undefined)
    setNotice("")
    setSending(true)
    try {
      const result = await requestRegistrationCode(email.trim().toLowerCase(), config.inviteRequired ? inviteCode.trim().toUpperCase() : undefined)
      if (revision.current !== current) return
      feedback("success")
      deadline.current = Date.now() + result.retryAfter * 1000
      setCooldown(secondsLeft(Math.max(deadline.current, limitedUntil)))
      setVerificationCode("")
      setNotice("验证码已发送，15 分钟内有效。请使用最新邮件中的验证码。")
      focus("code")
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 429) {
        limitedUntil = Math.max(limitedUntil, Date.now() + (cause.retryAfter ?? 60) * 1000)
        setCooldown(secondsLeft(Math.max(limitedUntil, deadline.current)))
      }
      if (revision.current === current) {
        feedback("error")
        serverError(cause, "code")
      }
    } finally {
      if (revision.current === current) {
        sendingNow.current = false
        setSending(false)
      }
    }
  }

  async function submit() {
    if (saving.current || sendingNow.current || !canRegister) return
    conceal()
    if (!validate("email") || !validate("invite") || !validate("code") || !validate("password") || !validate("confirm")) return
    Keyboard.dismiss()
    const current = ++revision.current
    const controller = new AbortController()
    saving.current = controller
    setError(undefined)
    setNotice("")
    setSubmitting(true)
    try {
      await register({
        email: email.trim().toLowerCase(),
        verificationCode,
        password,
        inviteCode: config?.inviteRequired ? inviteCode.trim().toUpperCase() : undefined,
      }, controller.signal)
      if (revision.current === current) {
        feedback("success")
        router.replace(nextPath as never)
      }
    } catch (cause) {
      if (revision.current === current) {
        feedback("error")
        serverError(cause, "form")
      }
    } finally {
      if (revision.current === current) {
        saving.current = null
        setSubmitting(false)
      }
    }
  }

  function fieldProps(field: InputName, next?: InputName) {
    return {
      ref: (node: TextInput | null) => { inputs.current[field] = node },
      style: S.input, editable: !submitting, autoCorrect: false, spellCheck: false,
      onFocus: conceal,
      returnKeyType: next ? "next" as const : "go" as const,
      // Web schedules its default blur after the validation callback. Only
      // dismiss on a valid submission so the first error keeps focus.
      blurOnSubmit: false,
      onSubmitEditing: () => {
        if (!next) void submit()
        else if (validate(field)) focus(next)
      },
      "aria-invalid": error?.field === field,
    }
  }

  return (
    <ScrollView ref={scroll} style={S.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[S.content, { paddingTop: Math.max(insets.top + 8, 12), paddingBottom: insets.bottom + 32 }]}>
      <SolidButton title="‹ 返回" disabled={submitting} variant="ghost" size="sm" style={{ alignSelf: "flex-start", minHeight: 44 }}
        onPress={() => router.canGoBack() ? router.back() : router.replace("/")} />
      <SolidCard variant="elevated" style={S.card}>
        <View style={S.brand}>
          <BrandMark size={34} />
          <Text accessibilityRole="header" style={S.title}>注册在场</Text>
        </View>

        {config === undefined ? <Text style={S.switchText}>正在检查注册服务…</Text> : !config || !canRegister ?
          <View style={S.form}>
            <Text accessibilityRole="alert" style={S.switchText}>{config ? "暂时无法发送邮箱验证码，请稍后再试。你可以登录已有账号，或继续浏览。" : "无法读取注册设置，请检查网络并重试。"}</Text>
            {config && <SolidButton title="已有验证码，继续注册" onPress={() => setHasCode(true)} />}
            <SolidButton title="重新检查" variant="secondary" onPress={() => setRetry(n => n + 1)} />
          </View> : <View style={S.form}>
          <Field label="邮箱" error={problem("email")}>
            <SolidInput {...fieldProps("email", config.inviteRequired ? "invite" : "code")} accessibilityLabel="邮箱"
              value={email} autoComplete="email" maxLength={254}
              onChangeText={value => {
                if (value.trim().toLowerCase() !== email.trim().toLowerCase()) {
                  changeRecipient()
                  if (email) {
                    setPassword("")
                    setConfirmPassword("")
                  }
                }
                setEmail(value)
              }}
              placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none" />
          </Field>
          {config.inviteRequired && <Field label="邀请码" error={problem("invite")}>
            <SolidInput {...fieldProps("invite", "code")} accessibilityLabel="邀请码" value={inviteCode}
              onChangeText={value => {
                const next = compactCode(value).toUpperCase()
                if (next !== inviteCode) changeRecipient()
                setInviteCode(next)
              }}
              placeholder="8 位邀请码" autoComplete="off" autoCapitalize="characters" maxLength={32} />
          </Field>}
          <Field label="邮箱验证码" error={problem("code")}>
            <SolidInput {...fieldProps("code", "password")} accessibilityLabel="邮箱验证码" editable={!sending && !submitting}
              value={verificationCode} onChangeText={value => { setError(undefined); setVerificationCode(compactCode(value)) }}
              placeholder="6 位数字" keyboardType="number-pad" inputAccessoryViewButtonLabel="下一步" autoComplete="one-time-code" maxLength={32} />
            {config.emailDeliveryAvailable ? <SolidButton title={sending ? "发送中…" : cooldown ? `${cooldown} 秒后重发` : "获取验证码"}
              variant="secondary" disabled={sending || submitting || cooldown > 0} onPress={() => void sendCode()} /> :
              <Text style={S.switchText}>当前无法发送新邮件。请使用 15 分钟内收到的最新验证码。</Text>}
            {!!notice && !problem("code") && <Text role="status" accessibilityLiveRegion="polite" style={S.switchText}>{notice}</Text>}
          </Field>
          <Field label="密码" error={problem("password")}>
            <PasswordInput {...fieldProps("password", "confirm")} visibility={visibility} accessibilityLabel="密码" autoComplete="new-password"
              passwordRules="minlength: 8; maxlength: 128;"
              value={password} onChangeText={value => { setError(undefined); setPassword(value) }} placeholder="至少 8 位字符" />
          </Field>
          <Field label="确认密码" error={problem("confirm")}>
            <PasswordInput {...fieldProps("confirm")} visibility={visibility} accessibilityLabel="确认密码" autoComplete="new-password"
              passwordRules="minlength: 8; maxlength: 128;"
              value={confirmPassword} onChangeText={value => { setError(undefined); setConfirmPassword(value) }} placeholder="再次输入密码" />
          </Field>

          <View style={S.privacyBox}>
            <Text style={S.privacyText}>
              注册即表示同意
              <Text accessibilityRole="link" style={S.privacyLink} onPress={() => { conceal(); openPolicy("terms") }}>《用户协议》</Text>
              和
              <Text accessibilityRole="link" style={S.privacyLink} onPress={() => { conceal(); openPolicy("privacy") }}>《隐私政策》</Text>
              。你的身份信息不会向公司方公开。
            </Text>
          </View>

          {!!problem("form") && <Text accessibilityRole="alert" style={S.errorText}>{problem("form")}</Text>}
          <SolidButton title={submitting ? "注册中..." : "注册"} size="lg" disabled={submitting || sending} onPress={() => void submit()} />
        </View>}

        <View style={S.switchLine}>
          {canRegister && <Text style={S.switchText}>已有账号？</Text>}
          <Link replace href={{ pathname: "/login", params: authReturnParams(nextPath) }} asChild>
            <SolidButton disabled={submitting} title={canRegister ? "登录" : "登录已有账号"} variant={canRegister ? "ghost" : "primary"} size="md" />
          </Link>
        </View>
      </SolidCard>
      <AppFooter />
      {reader}
    </ScrollView>
  )
}

function Field({ label, children, error }: { label: string; children: React.ReactNode; error?: string }) {
  const S = useStyles()
  return (
    <View style={S.field}>
      <Text style={S.label}>{label}</Text>
      {children}
      {!!error && <Text accessibilityRole="alert" style={S.errorText}>{error}</Text>}
    </View>
  )
}

const useStyles = themed(COLORS => StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { width: "100%", maxWidth: 510, alignSelf: "center", flexGrow: 1, justifyContent: "center", padding: 20, paddingBottom: 96 },
  card: { padding: 18 },
  brand: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8 },
  title: { fontSize: 22, fontWeight: "900", color: COLORS.ink },
  input: { minHeight: 46, fontSize: 16 },
  form: { gap: 14, marginTop: 18 },
  field: { gap: 7 },
  label: { fontSize: 13, fontWeight: "800", color: COLORS.textSecondary },
  errorText: { fontSize: 13, lineHeight: 20, color: COLORS.danger, fontWeight: "700" },
  privacyBox: { borderRadius: 18, backgroundColor: COLORS.surfaceHover, padding: 13 },
  privacyText: { fontSize: 12, color: COLORS.muted, lineHeight: 18 },
  privacyLink: { color: COLORS.primary, fontWeight: "800", textDecorationLine: "underline" },
  switchLine: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 20, gap: 4 },
  switchText: { fontSize: 13, color: COLORS.muted },
}))
