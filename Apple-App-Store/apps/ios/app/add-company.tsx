import { useCallback, useRef, useState } from "react"
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native"
import { router, useFocusEffect, useLocalSearchParams } from "expo-router"
import { CheckCircle2 } from "lucide-react-native"
import { themed, useColors } from "../components/Appearance"
import { Glass } from "../components/Glass"
import { SolidTopbar } from "../components/SinanPrimitives"
import { SolidButton } from "../components/SolidButton"
import { SolidInput } from "../components/SolidInput"
import { ApiError, getSession, onAccountChange, onExternalSessionChange, submitCompany, type CompanySubmission } from "../lib/api"
import { authReturnParams } from "../lib/navigation"

const fields = [
  ["registeredName", "公司全称", "营业执照上的注册名称", 80],
  ["city", "主要城市", "例如深圳", 30],
  ["industry", "所属行业", "例如互联网", 30],
] as const

export default function AddCompanyScreen() {
  const params = useLocalSearchParams<{ name?: string }>()
  const name = typeof params.name === "string" ? params.name.slice(0, 80) : ""
  const [viewer, setViewer] = useState<string | null>()
  const [offline, setOffline] = useState(false)
  const [retry, setRetry] = useState(0)
  const S = useStyles()

  useFocusEffect(useCallback(() => {
    let revision = 0
    function refresh() {
      const current = ++revision
      setViewer(undefined)
      setOffline(false)
      getSession().then(user => {
        if (current === revision) setViewer(user?.id ?? null)
      }).catch(() => { if (current === revision) setOffline(true) })
    }
    refresh()
    const stop = onAccountChange(refresh)
    const external = onExternalSessionChange(refresh)
    return () => { revision++; stop(); external(); setViewer(undefined) }
  }, [retry]))

  return <View style={S.screen}>
    <SolidTopbar back title="添加公司" onBack={() => router.canGoBack() ? router.back() : router.replace("/search")} />
    <ScrollView contentContainerStyle={S.body} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
      {offline ? <>
        <Text style={S.text}>暂时无法确认登录状态。</Text>
        <SolidButton title="重试" onPress={() => setRetry(n => n + 1)} />
      </> : viewer === undefined ? <ActivityIndicator accessibilityLabel="正在读取登录状态" />
        : viewer ? <Submission key={viewer + name} owner={viewer} initialName={name} />
        : <View style={S.panel}>
          <Glass />
          <Text style={S.heading}>{name || "公司库里还没有你的公司？"}</Text>
          <Text style={S.text}>登录后填写公司全称、主要城市和行业。审核通过后，大家就能在公司库找到它。</Text>
          <SolidButton title="登录后添加公司" onPress={() => router.replace({
            pathname: "/login", params: authReturnParams("/add-company?name=" + encodeURIComponent(name)),
          })} />
        </View>}
    </ScrollView>
  </View>
}

function Submission({ owner, initialName }: { owner: string; initialName: string }) {
  const [draft, setDraft] = useState<CompanySubmission>({ registeredName: initialName, city: "", industry: "" })
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const lock = useRef(false)
  const S = useStyles()
  const colors = useColors()

  async function submit() {
    if (lock.current) return
    const input = { ...draft }
    for (const [key, label] of fields) {
      input[key] = draft[key].trim()
      if (input[key].length < 2) return setError(label + "至少填写两个字。")
    }
    lock.current = true
    setBusy(true)
    setError("")
    try {
      await submitCompany(input, owner)
      setDone(true)
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 400 ? "请核对正式名称、城市和行业，再提交审核。" :
        cause instanceof ApiError ? cause.message : "未能确认提交结果，请稍后重试。")
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  if (done) return <View style={S.panel}>
    <Glass />
    <CheckCircle2 color={colors.orbit} size={26} />
    <Text accessibilityRole="header" style={S.heading}>已提交审核</Text>
    <Text style={S.text}>{draft.registeredName.trim()}审核通过后会出现在公司库。</Text>
    <SolidButton title="返回公司库" onPress={() => router.replace("/search")} />
  </View>
  return <View style={S.panel}>
    <Glass />
    <Text style={S.heading}>公司资料</Text>
    <Text style={S.text}>只填写公开的公司信息。请勿填写个人姓名、联系方式或内部资料。</Text>
    {fields.map(([key, label, placeholder, maxLength]) => <View key={key} style={{ gap: 7 }}>
      <Text style={S.label}>{label}</Text>
      <SolidInput accessibilityLabel={label} value={draft[key]} maxLength={maxLength} editable={!busy}
        placeholder={placeholder} onChangeText={value => {
          setError("")
          setDraft(previous => ({ ...previous, [key]: value }))
        }} />
    </View>)}
    {!!error && <Text accessibilityRole="alert" style={S.error}>{error}</Text>}
    <SolidButton title={busy ? "正在提交…" : "提交审核"} disabled={busy} onPress={submit} />
  </View>
}

const useStyles = themed(c => StyleSheet.create({
  screen: { backgroundColor: c.bg, flex: 1 },
  body: { padding: 16, gap: 12 },
  panel: { overflow: "hidden", borderRadius: 18, borderWidth: 1, borderColor: c.border, padding: 18, gap: 16 },
  heading: { fontSize: 19, color: c.ink, fontWeight: "700" },
  label: { fontSize: 14, color: c.ink, fontWeight: "600" },
  text: { fontSize: 14, lineHeight: 22, color: c.textSecondary },
  error: { fontSize: 14, lineHeight: 22, color: c.danger },
}))
