import { BrandMark } from "../components/BrandMark"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useCallback, useState } from "react"
import { ScrollView, StyleSheet, Text, View } from "react-native"
import { Link, router, useFocusEffect, useLocalSearchParams } from "expo-router"
import { themed } from "../components/Appearance"
import { SolidButton } from "../components/SolidButton"
import { AppFooter } from "../components/AppShellBits"
import { SolidCard } from "../components/SolidCard"
import { SolidInput } from "../components/SolidInput"
import { login, requestPasswordReset } from "../lib/api"
import { authReturnParams, getSafeAppPath } from "../lib/navigation"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_RE = /^1[3-9]\d{9}$/

function loginHint(next: string) {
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
  async function send() {
    if (busy || notice) return
    setError("")
    if (!EMAIL_RE.test(email.trim())) return setError("请输入有效邮箱")
    setBusy(true)
    try {
      const response = await requestPasswordReset(email.trim().toLowerCase())
      setNotice(response.message)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "找回密码暂不可用，请稍后再试")
    } finally { setBusy(false) }
  }

  return <SolidCard variant="elevated" style={S.card}>
    <Text style={S.title}>找回密码</Text>
    <View style={S.form}>
      <Text style={S.subtitle}>输入注册邮箱，通过邮件中的链接设置新密码，再返回这里登录。</Text>
      <Field label="注册邮箱">
        <SolidInput accessibilityLabel="注册邮箱" editable={!busy} value={email} maxLength={254} keyboardType="email-address"
          autoCapitalize="none" autoCorrect={false} autoComplete="email" placeholder="name@example.com"
          onChangeText={value => { setEmail(value); setNotice(""); setError("") }} returnKeyType="send" onSubmitEditing={send} />
      </Field>
      {!!error && <Text accessibilityRole="alert" style={S.errorText}>{error}</Text>}
      {notice ? <Text accessibilityLiveRegion="polite" style={S.subtitle}>{notice}</Text>
        : <SolidButton title={busy ? "提交中…" : "发送重置链接"} disabled={busy} onPress={() => void send()} />}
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
  const [error, setError] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [recovering, setRecovering] = useState(false)

  useFocusEffect(useCallback(() => () => {
    setPassword("")
    setError("")
    setEmail("")
    setPhone("")
    setRecovering(false)
  }, []))

  async function submit() {
    if (submitting) return
    setError("")
    if (mode === "email" && !EMAIL_RE.test(email.trim())) {
      setError("请输入有效邮箱")
      return
    }
    if (mode === "phone" && !PHONE_RE.test(phone.trim())) {
      setError("请输入有效手机号")
      return
    }
    if (password.length < 8) {
      setError("密码至少 8 位字符")
      return
    }
    setSubmitting(true)
    try {
      await login({
        ...(mode === "email" ? { email: email.trim().toLowerCase() } : { phone: phone.trim() }),
        password,
      })
      router.replace(nextPath as never)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "登录失败")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ScrollView style={S.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[S.content, { paddingTop: Math.max(insets.top + 16, 32), paddingBottom: insets.bottom + 32 }]}>
      <SolidButton title="‹ 返回" variant="ghost" size="sm" style={{ alignSelf: "flex-start", minHeight: 44 }}
        onPress={() => recovering ? setRecovering(false) : router.canGoBack() ? router.back() : router.replace("/")} />
      {recovering ? <Recovery email={email} setEmail={setEmail} back={() => setRecovering(false)} /> : <SolidCard variant="elevated" style={S.card}>
        <View style={S.brand}>
          <View style={S.brandMark}>
            <BrandMark size={42} />
          </View>
          <Text style={S.title}>登录在场</Text>
          <Text style={S.subtitle}>{loginHint(nextPath)}</Text>
        </View>

        <View style={S.segment}>
          <SolidButton title="邮箱" variant={mode === "email" ? "secondary" : "ghost"} onPress={() => setMode("email")} style={S.segmentButton} />
          <SolidButton title="手机" variant={mode === "phone" ? "secondary" : "ghost"} onPress={() => setMode("phone")} style={S.segmentButton} />
        </View>

        <View style={S.form}>
          {mode === "email" ? (
            <Field label="邮箱">
              <SolidInput accessibilityLabel="邮箱" value={email} onChangeText={setEmail} placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} maxLength={254} />
            </Field>
          ) : (
            <Field label="手机号">
              <SolidInput accessibilityLabel="手机号" value={phone} onChangeText={setPhone} placeholder="13800138000" keyboardType="phone-pad" maxLength={11} />
            </Field>
          )}

          <Field label="密码">
            <SolidInput accessibilityLabel="密码" value={password} onChangeText={setPassword} placeholder="至少 8 位字符" secureTextEntry autoComplete="current-password" returnKeyType="go" onSubmitEditing={submit} />
          </Field>

          {error ? (
            <View style={S.errorBox} accessibilityRole="alert">
              <Text style={S.errorText}>{error}</Text>
            </View>
          ) : null}

          <SolidButton title={submitting ? "登录中..." : "登录"} size="lg" disabled={submitting} onPress={() => void submit()} />
        </View>

        <View style={S.switchLine}>
          <SolidButton title="忘记密码？" size="sm" variant="ghost" disabled={submitting}
            onPress={() => { setPassword(""); setError(""); setRecovering(true) }} />
          <Link replace href={{ pathname: "/register", params: authReturnParams(nextPath) }} asChild>
            <SolidButton title="注册" variant="ghost" size="sm" />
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
  label: { fontSize: 13, fontWeight: "800", color: COLORS.textSecondary },
  errorBox: { borderRadius: 14, backgroundColor: COLORS.dangerSoft, padding: 12 },
  errorText: { fontSize: 13, color: COLORS.danger, fontWeight: "700" },
  switchLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", marginTop: 14, gap: 4 },
}))
