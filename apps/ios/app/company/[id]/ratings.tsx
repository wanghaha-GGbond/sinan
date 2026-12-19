import { useCallback, useState } from "react"
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native"
import { router, useFocusEffect, useLocalSearchParams } from "expo-router"
import { Star } from "lucide-react-native"
import { SolidTopbar } from "../../../components/SinanPrimitives"
import { Action, S } from "../../../components/DirectoryUI"
import { ApiError, companyRating, getCompany, getSession, type EmployeeRating, type RatingResult } from "../../../lib/api"

const roles = [["current_employee","在职员工"], ["former_employee","前员工"], ["intern","实习生"]] as const
const metrics = [["pay_worth","薪酬值得"], ["growth","成长空间"], ["leader","直属领导"], ["overtime_truth","加班真实度"], ["promise_delivery","承诺兑现"]] as const
const empty = { pay_worth: 0, growth: 0, leader: 0, overtime_truth: 0, promise_delivery: 0 }

function Stars({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return <View style={{ flexDirection: "row" }}>
    {[1,2,3,4,5].map(n => <Pressable key={n} accessibilityRole="button" accessibilityLabel={label + " " + n + " 星"}
      accessibilityState={{ selected: value === n }} onPress={() => onChange(n)}
      style={{ width: 44, height: 44, justifyContent: "center", alignItems: "center" }}>
      <Star size={28} color={n <= value ? "#087653" : "#9ca8a3"} fill={n <= value ? "#087653" : "none"} />
    </Pressable>)}
  </View>
}

export default function RatingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <Editor key={id} id={id} />
}

function Editor({ id }: { id: string }) {
  const [name, setName] = useState("")
  const [account, setAccount] = useState<string>()
  const [data, setData] = useState<RatingResult>()
  const [role, setRole] = useState<EmployeeRating["role"]>()
  const [stars, setStars] = useState(0)
  const [scores, setScores] = useState(empty)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)

  useFocusEffect(useCallback(() => {
    let live = true
    setData(undefined)
    setError("")
    setSaved(false)
    Promise.all([getCompany(id), getSession(), companyRating(id)]).then(([company, user, result]) => {
      if (!live) return
      setName(company.shortName || company.name)
      setAccount(user?.id)
      setData(result)
      setRole(result.mine?.role)
      setStars(result.mine?.stars ?? 0)
      setScores(result.mine?.dimensions ?? empty)
    }).catch(() => { if (live) setError("暂时无法获取评分") })
    return () => { live = false }
  }, [id, retry]))

  const login = () => router.push({ pathname: "/login", params: { next: `/company/${id}/ratings` } })
  async function save() {
    if (!role || !stars || metrics.some(([k]) => !scores[k])) return setError("请选择身份、总体评分及全部五项评分。")
    if (busy) return
    setBusy(true)
    setError("")
    try {
      const result = await companyRating(id, { role, stars, dimensions: scores })
      setData(result)
      setSaved(true)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) login()
      else setError(cause instanceof Error ? cause.message : "提交未成功，请再试一次")
    } finally { setBusy(false) }
  }

  return <View style={S.screen}>
    <SolidTopbar title="公司评分" back />
    <ScrollView contentContainerStyle={S.body}>
      {!data && !!error && <Text accessibilityRole="alert" style={S.error}>{error}</Text>}
      {!data ? error ? <Action label="重试" onPress={() => setRetry(n => n+1)} /> : <ActivityIndicator /> : <>
        <Text style={S.title}>{name}</Text>
        <Text style={S.green}>{data.summary.stars == null ? "暂无评分" :
          `★ ${data.summary.stars.toFixed(1)} / 5  ·  ${data.summary.count} 份评分${process.env.EXPO_PUBLIC_DEMO_RATINGS === "true" ? "（含示例）" : ""}`}</Text>
        {saved ? <View style={S.panel}>
          <Text style={S.name}>你的打分已计入</Text>
          <Text style={S.text}>你的总体评分为 {stars} 星。</Text>
          <Action label="去公司社区" active onPress={() => router.push({ pathname: "/community", params: { companyId: id, name } })} />
          <Action label="修改打分" onPress={() => setSaved(false)} />
        </View> : !account ? <View style={S.panel}>
          <Text style={S.name}>给我的公司打分</Text>
          <Text style={S.text}>按薪酬、成长、直属领导、加班和承诺兑现五项打分。每家公司只计一票，可随时更新。</Text>
          <Action label="登录后打分" active onPress={login} />
        </View> : <>
          <View style={[S.row, { flexWrap: "wrap" }]}>
            {roles.map(([key, label]) => <Action key={key} label={label} wide active={role === key}
              accessibilityState={{ selected: role === key }} onPress={() => setRole(key)} />)}
          </View>
          <View style={[S.panel, { alignItems: "center" }]}>
            <Text style={S.name}>总体评分</Text>
            <Stars label="总体评分" value={stars} onChange={setStars} />
          </View>
          {metrics.map(([key,label]) => <View key={key} style={[S.row, { flexWrap: "wrap" }]}>
            <Text style={S.text}>{label}</Text>
            <Stars label={label} value={scores[key]} onChange={n => setScores(prev => ({ ...prev, [key]: n }))} />
          </View>)}
          <Text style={S.meta}>只公开汇总结果，同一账号在同一家公司只计一次。</Text>
          {!!error && <Text accessibilityRole="alert" style={S.error}>{error}</Text>}
          <Action active disabled={busy} label={busy ? "提交中…" : data.mine ? "更新打分" : "提交打分"} onPress={save} />
        </>}
      </>}
    </ScrollView>
  </View>
}
