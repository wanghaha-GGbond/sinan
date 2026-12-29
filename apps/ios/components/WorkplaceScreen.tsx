import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native"
import { router, useFocusEffect } from "expo-router"
import { newRequestId } from "../lib/requestId"
import { BadgeCheck, ChevronRight, LockKeyhole, ShieldCheck, Sparkles, UsersRound } from "lucide-react-native"
import { employmentLabel, passLabel, type WorkPass } from "@sinan/shared"
import { useWorkplace } from "@sinan/shared/use-workplace"
import { getCompany, getSession, myWorkplaces, onAccountChange, onExternalSessionChange, readColleagues, writeColleagues } from "../lib/api"
import { authReturnParams } from "../lib/navigation"
import { Action, useDirectoryStyles } from "./DirectoryUI"
import { useColors } from "./Appearance"
import { SolidTopbar } from "./SinanPrimitives"
import { PhotoPicker } from "./PhotoPicker"

const api = { read: readColleagues, send: writeColleagues, uuid: newRequestId }
function confirmAction(title: string, description: string, accept: () => void) {
  if (Platform.OS === "web") {
    if (window.confirm(title + "？" + description)) accept()
  } else Alert.alert(title, description, [{ text: "取消", style: "cancel" }, { text: "确定", style: "destructive", onPress: accept }])
}

export function WorkplaceScreen({ id }: { id?: string }) {
  const S = useDirectoryStyles()
  const [session, setSession] = useState<{ name?: string; owner?: string }>()
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState("")
  const scroll = useRef<ScrollView>(null)
  useFocusEffect(useCallback(() => {
    let live = true
    setSession(undefined)
    setError("")
    function clear() {
      live = false
      setSession(undefined)
      setError("登录状态已更改，请重新加载")
    }
    const unsubscribe = onAccountChange(clear)
    const external = onExternalSessionChange(clear)
    Promise.all([getSession(), id ? getCompany(id) : undefined]).then(([user, c]) => {
      if (live) setSession({ owner: user?.id, name: c?.shortName || c?.name })
    }).catch(() => { if (live) setError("无法确认公司或登录状态") })
    return () => { live = false; unsubscribe(); external(); setSession(undefined) }
  }, [id, retry]))
  return <KeyboardAvoidingView style={S.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <SolidTopbar title={id ? "同事圈" : "我的任职认证"} back />
    <ScrollView ref={scroll} contentContainerStyle={S.body} keyboardShouldPersistTaps="handled">
      {error ? <><Text style={S.error} accessibilityRole="alert">{error}</Text><Action label="重新加载" onPress={() => setRetry(n => n + 1)} /></>
        : !session ? <ActivityIndicator accessibilityLabel="正在核对身份" />
        : !session.owner ? <View style={S.card}>
          <Heading name={session.name} />
          <Text style={S.text}>{id ? "在职和曾任职的同事都可以申请。通过任职认证并主动加入后，才能阅读和参与圈内讨论。" : "登录后管理任职经历和已加入的同事圈。"}</Text>
          <Action active label={id ? "登录后申请认证" : "登录查看任职经历"} onPress={() => router.push({ pathname: "/login", params: authReturnParams(id ? "/company/" + encodeURIComponent(id) + "/colleagues" : "/me/workplaces") })} />
        </View> : id ? <Room key={session.owner + id} id={id} owner={session.owner} name={session.name} top={() => scroll.current?.scrollTo({ y: 0 })} />
          : <History key={session.owner} owner={session.owner} />}
      {!!id && <View style={[S.row, { flexWrap: "wrap" }]}>
        <Action label="浏览公开社区" onPress={() => router.push({ pathname: "/company/[id]/community", params: { id } })} />
        <Action label="我的任职认证" onPress={() => router.push("/me/workplaces")} />
      </View>}
    </ScrollView>
  </KeyboardAvoidingView>
}

function Heading({ name, joined }: { name?: string; joined?: boolean }) {
  const S = useDirectoryStyles(), colors = useColors()
  const Icon = joined ? UsersRound : name ? LockKeyhole : ShieldCheck
  return <View style={[S.row, { gap: 12 }]}>
    <View style={{ padding: 11, backgroundColor: colors.orbitSoft, borderRadius: 16 }}><Icon size={24} color={colors.orbit} /></View>
    <View style={{ flex: 1, gap: 3 }}>
      <Text accessibilityRole="header" style={[S.name, { fontSize: 20 }]}>{name ? name + "同事圈" : "我的任职认证"}</Text>
      <Text style={S.meta}>{name ? "仅本公司已入圈的同事可见" : "任职经历仅自己可见"}</Text>
    </View>
  </View>
}

function History({ owner }: { owner: string }) {
  const S = useDirectoryStyles(), colors = useColors()
  const [list, setList] = useState<WorkPass[]>()
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    myWorkplaces(owner).then(r => { if (active) setList(r.workplaces) }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [owner, retry])
  return <View style={[S.card, { gap: 18 }]}>
    <Heading />
    {error ? <Action label="加载失败，重试" onPress={() => { setError(false); setRetry(n => n + 1) }} /> : !list ? <ActivityIndicator />
      : !list.length ? <Text style={S.text}>还没有认证记录。找到现在或以前工作过的公司，在「同事圈」中申请认证。</Text>
      : list.map(p => <Pressable key={p.id} accessibilityRole="link" style={[S.row, { minHeight: 52 }]}
        onPress={() => router.push({ pathname: "/company/[id]/colleagues", params: { id: p.companyId } })}>
        <View style={{ flex: 1 }}><Text style={S.name}>{p.name}</Text><Text style={S.meta}>{employmentLabel[p.relationship]} · {passLabel[p.status]}</Text></View>
        <Text style={{ color: colors.orbit }}>{p.joined ? "进入同事圈" : p.status === "verified" ? "去加入" : "查看"}</Text><ChevronRight color={colors.muted} size={16} />
      </Pressable>)}
    <Action label="找公司认证" active onPress={() => router.push("/search?intent=verify")} />
  </View>
}

function Room({ id, owner, name, top }: { id: string; owner: string; name?: string; top: () => void }) {
  const S = useDirectoryStyles(), colors = useColors()
  const [manage, setManage] = useState(false)
  const input = useRef<TextInput>(null)
  const { room, busy, error, role, setRole, proof, setProof, text, edit, quote, reply, publish, send, refresh } = useWorkplace(id, owner, api)
  const pass = room?.pass
  const relation = pass && (pass.status === "pending" || pass.status === "verified") ? pass.relationship : role
  useEffect(() => {
    const listener = AppState.addEventListener("change", state => { if (state === "active") void refresh() })
    return () => listener.remove()
  }, [refresh])
  return <>
    <View style={[S.card, { gap: 14, borderRadius: 22, padding: 18 }]}>
      <Heading name={name} joined={pass?.joined} />
      {!!error && <Text style={S.error} accessibilityRole="alert">{error}</Text>}
      {!room ? !error && <ActivityIndicator /> : pass && (pass.status === "pending" || pass.status === "verified") ? <>
        <Text style={[S.emphasis, { color: colors.orbit }]}>{employmentLabel[pass.relationship]} · {passLabel[pass.status]}{pass.joined && " · 已加入"}</Text>
        {pass.status === "pending" ? <Text style={S.text}>已收到证明。请在「我的任职认证」查看进度，审核通过后可自行加入。</Text>
          : !pass.joined ? <>
            <Text style={S.text}>本圈包含现任和前同事。圈内使用匿名身份，发言不会进入公开社区。</Text>
            <Action active label="加入同事圈" disabled={busy} onPress={() => send({ action: "join", passId: pass.id })} />
          </> : <>
            {quote && <View style={S.row}><Text style={[S.meta, { flex: 1 }]} numberOfLines={1}>回复 · {quote.content}</Text><Action label="取消引用" onPress={() => reply()} /></View>}
            <TextInput ref={input} style={[S.input, { minHeight: 104, textAlignVertical: "top" }]} multiline placeholderTextColor={colors.muted}
              placeholder="和同事聊聊工作…" accessibilityLabel="圈内讨论" editable={!busy} value={text} onChangeText={edit} maxLength={1500} />
            <View style={S.row}><Text style={[S.meta, { flex: 1 }]}>仅圈内可见 · 请隐去个人信息</Text>
              <Action active disabled={busy || text.trim().length < 2} label={quote ? "匿名回复" : "匿名发布"} onPress={publish} /></View>
          </>}
        <Action label={manage ? "收起管理" : "管理认证和成员资格"} onPress={() => setManage(!manage)} accessibilityState={{ expanded: manage }} />
        {manage && <>
          {pass.joined && <Action disabled={busy} label="退出同事圈" onPress={() => confirmAction("退出同事圈", "保留认证和已发布的讨论。", () => send({ action: "leave", passId: pass.id }))} />}
          <Action disabled={busy} label="撤回认证" onPress={() => confirmAction("撤回认证", "清除证明并退出同事圈，已发布的讨论会保留。", () => send({ action: "withdraw", passId: pass.id }))} />
        </>}
      </> : <>
        {pass && <Text style={S.meta}>上次认证{passLabel[pass.status]}，可以重新提交。</Text>}
        <Text style={S.text}>不论现在还是曾经在这里工作，都可以申请。人工审核通过后，由你决定是否加入。</Text>
        <View style={S.row}>{(["current", "former"] as const).map(r => <Action key={r} active={r === role} wide disabled={busy} accessibilityState={{ selected: r === role }}
          label={employmentLabel[r]} onPress={() => setRole(r)} />)}</View>
        <Text style={S.name}>{role === "current" ? "在职" : "离职"}证明</Text>
        <Text style={S.meta}>保留公司名和任职时间，遮住证件号、工号、住址及薪资等隐私。测试期间请用模拟材料。</Text>
        <PhotoPicker proof value={proof} change={setProof} disabled={busy} />
        <Text style={S.meta}>仅供审核人员核验。审核完成或撤回后删除证明图片，认证有效期为 365 天。</Text>
        <Action active disabled={busy || !proof} label={busy ? "提交中…" : "提交任职认证"} onPress={() => proof && send({ action: "apply", relationship: role, proof })} />
      </>}
      {!!room && !busy && !proof && !text && !quote && <Pressable accessibilityRole="link"
        style={({ pressed }) => [S.row, { padding: 14, backgroundColor: colors.orbitSoft, borderRadius: 16, opacity: pressed ? 0.7 : 1 }]}
        onPress={() => router.push({ pathname: "/company/[id]/ratings", params: { id, from: "workplace", role: relation + "_employee" } })}>
        <Sparkles size={20} color={colors.orbit} />
        <View style={{ flex: 1, gap: 4 }}><Text style={[S.emphasis, { color: colors.orbit }]}>给公司打分 · {employmentLabel[relation]}</Text>
          <Text style={S.meta}>6 项打分 + 4 道团队性格题。自愿参与，不影响认证。</Text></View>
        <ChevronRight size={18} color={colors.orbit} />
      </Pressable>}
      {(!!pass || !!error) && <Action disabled={busy} label="刷新同事圈" onPress={() => void refresh()} />}
    </View>
    {pass?.joined && room && <>
      <Text style={S.name} accessibilityRole="header">圈内讨论</Text>
      {!room.messages.length && <Text style={S.meta}>还没有讨论，聊聊团队里最近发生的事吧。</Text>}
      {room.messages.map(m => <View key={m.id} style={S.card}>
        <View style={S.row}><BadgeCheck size={17} color={colors.orbit} /><Text style={[S.text, { flex: 1 }]}>{m.mine ? "我" : "匿名同事"}</Text>
          <Text style={S.meta}>{new Date(m.createdAt).toLocaleDateString("zh-CN")}</Text></View>
        {!!m.quote && <Text numberOfLines={2} style={[S.meta, { borderLeftWidth: 2, borderColor: colors.border, paddingLeft: 10 }]}>{m.quote}</Text>}
        <Text style={[S.text, { color: colors.ink }]}>{m.content}</Text>
        <View style={S.row}>
          <Action label="回复" disabled={busy} onPress={() => { reply(m); top(); input.current?.focus() }} />
          <Action label={m.mine ? "删除" : "举报"} disabled={busy} onPress={() => confirmAction(m.mine ? "删除发言" : "举报发言",
            m.mine ? "删除后不能恢复。" : "举报后这条发言将暂时隐藏，交由审核人员处理。",
            () => send({ action: m.mine ? "delete" : "report", id: m.id }))} />
        </View>
      </View>)}
      {!!room.nextCursor && <Action disabled={busy} label="查看更早的讨论" onPress={() => void refresh(room.nextCursor!)} />}
    </>}
  </>
}
