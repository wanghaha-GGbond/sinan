import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native"
import { router, useFocusEffect } from "expo-router"
import { newRequestId } from "../lib/requestId"
import { BadgeCheck, ChevronRight, LockKeyhole, ShieldCheck, Sparkles, UsersRound } from "lucide-react-native"
import { employmentLabel, passLabel, validPosition, type WorkPass } from "@sinan/shared"
import { useWorkplace } from "@sinan/shared/use-workplace"
import { getCompany, getSession, myWorkplaces, onAccountChange, onExternalSessionChange, readColleagues, writeColleagues } from "../lib/api"
import { authReturnParams } from "../lib/navigation"
import { Action, useDirectoryStyles } from "./DirectoryUI"
import { useColors } from "./Appearance"
import { SolidTopbar } from "./SinanPrimitives"
import { PhotoPicker } from "./PhotoPicker"
import { Glass } from "./Glass"
import { CompanyMark } from "./CompanyMark"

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
  const [hidden, setHidden] = useState(AppState.currentState === "background")
  const scroll = useRef<ScrollView>(null)
  useFocusEffect(useCallback(() => {
    let live = true
    let suspended = AppState.currentState === "background"
    setHidden(suspended)
    setSession(undefined)
    setError("")
    function clear() {
      live = false
      setSession(undefined)
      setError("登录状态已更改，请重新加载")
    }
    const unsubscribe = onAccountChange(clear)
    const external = onExternalSessionChange(clear)
    const app = AppState.addEventListener("change", state => {
      setHidden(state !== "active")
      // Cover the iOS app switcher. A transient inactive state (photo picker)
      // can resume, but backgrounded sessions must be authorized from scratch.
      if (state === "background") {
        suspended = true
        live = false
        setSession(undefined)
      } else if (state === "active" && suspended) {
        suspended = false
        setRetry(n => n + 1)
      }
    })
    if (!suspended) Promise.all([getSession(), id ? getCompany(id) : undefined]).then(([user, c]) => {
      if (live) setSession({ owner: user?.id, name: c?.shortName || c?.name })
    }).catch(() => { if (live) setError("无法确认公司或登录状态") })
    return () => { live = false; app.remove(); unsubscribe(); external(); setSession(undefined) }
  }, [id, retry]))
  return <KeyboardAvoidingView style={S.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <SolidTopbar title={id ? "同事圈" : "我的任职认证"} back />
    <ScrollView ref={scroll} contentContainerStyle={S.body} keyboardShouldPersistTaps="handled"
      style={{ opacity: hidden ? 0 : 1 }} pointerEvents={hidden ? "none" : "auto"} accessibilityElementsHidden={hidden}>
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
      <Text style={S.meta}>{name ? "现任和前同事 · 入圈后匿名讨论" : "认证记录和职位不向其他同事展示"}</Text>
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
  return <>
    <View style={[S.card, { gap: 16 }]}>
      <Glass kind="board" />
      <Heading />
      {!list?.length && <Text style={S.text}>选择现在或过去工作过的公司，提交任职证明。也可以一并申请职位认证。</Text>}
      <Action label="找公司认证" active onPress={() => router.push("/search?intent=verify")} />
    </View>
    {error ? <Action label="加载失败，重试" onPress={() => { setError(false); setRetry(n => n + 1) }} /> : !list ? <ActivityIndicator />
      : (["current", "former"] as const).map(kind => {
        const records = list.filter(p => p.relationship === kind)
        if (!records.length) return null
        return <View key={kind} style={{ gap: 10 }}>
          <Text accessibilityRole="header" style={S.name}>{kind === "current" ? "当前任职" : "曾经任职"}</Text>
          {records.map(p => <Pressable key={p.id} accessibilityRole="link"
            style={({ pressed }) => [S.card, S.row, { opacity: pressed ? 0.65 : 1 }]}
            onPress={() => router.push({ pathname: "/company/[id]/colleagues", params: { id: p.companyId } })}>
            <Glass />
            <CompanyMark id={p.companyId} name={p.name} size={36} />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={S.name}>{p.name}</Text>
              <Text style={S.meta}>{passLabel[p.status]}{p.position ? " · " + p.position : p.status === "verified" ? " · 仅任职" : ""}</Text>
            </View>
            <Text style={[S.emphasis, { color: colors.orbit }]}>{p.joined ? "进入" : p.status === "verified" ? "去加入" : "查看"}</Text>
            <ChevronRight color={colors.muted} size={16} />
          </Pressable>)}
        </View>
      })}
    {!!list?.length && <Action label="刷新认证记录" onPress={() => { setList(undefined); setRetry(n => n + 1) }} />}
  </>
}

function Room({ id, owner, name, top }: { id: string; owner: string; name?: string; top: () => void }) {
  const S = useDirectoryStyles(), colors = useColors()
  const [manage, setManage] = useState(false)
  const [blockTarget, setBlockTarget] = useState<string>()
  const [position, setPosition] = useState("")
  const [reading, setReading] = useState(false)
  const title = position.trim()
  const invalid = !!title && !validPosition(title)
  const input = useRef<TextInput>(null)
  const { room, busy, error, role, setRole, proof, setProof, text, edit, quote, reply, publish, send, refresh, blockNotice } = useWorkplace(id, owner, api)
  const pass = room?.pass
  const relation = pass && (pass.status === "pending" || pass.status === "verified") ? pass.relationship : role
  useEffect(() => {
    setManage(false)
    setPosition("")
    setReading(false)
  }, [pass?.id, pass?.joined, pass?.status])
  useEffect(() => { setBlockTarget(undefined) }, [room])
  function block(messageId: string, blocked: boolean) {
    if (busy || !pass?.joined) return
    setBlockTarget(undefined)
    input.current?.blur()
    top()
    send({ action: "block", id: messageId, blocked })
  }
  return <>
    <View style={[S.card, { gap: 14, borderRadius: 22, padding: 18 }]}>
      <Glass kind={pass?.joined ? "card" : "board"} radius={22} />
      <Heading name={name} joined={pass?.joined} />
      {!!error && <Text style={S.error} accessibilityRole="alert">{error}</Text>}
      {!room ? !error && <ActivityIndicator /> : pass && (pass.status === "pending" || pass.status === "verified") ? <>
        <Text accessibilityLiveRegion="polite" style={[S.emphasis, { color: colors.orbit }]}>{employmentLabel[pass.relationship]} · {passLabel[pass.status]}{pass.joined && " · 已加入"}</Text>
        <Text style={S.text}>{pass.position ? (pass.status === "pending" ? "待核实职位 · " : "已核实职位 · ") + pass.position : "仅核实任职关系，未认证职位"}</Text>
        {pass.status === "pending" ? <Text style={S.text}>证明已提交，等待人工审核。通过后需要你主动加入，才会开启圈内讨论。</Text>
          : !pass.joined ? <>
            <Text style={S.text}>本圈包含现任和前同事。圈内使用匿名身份，发言不会进入公开社区。</Text>
            <Action active label="加入同事圈" disabled={busy} onPress={() => send({ action: "join", passId: pass.id })} />
          </> : <>
            {blockNotice && <View style={[S.row, { flexWrap: "wrap" }]}>
              <Text accessibilityLiveRegion="polite" role="status" style={[S.emphasis, { flexGrow: 1, color: colors.orbit }]}>
                {blockNotice.blocked ? "已屏蔽这位作者" : "已取消屏蔽"}
              </Text>
              {blockNotice.blocked && <Action label="撤销屏蔽" disabled={busy} onPress={() => block(blockNotice.id, false)} />}
            </View>}
            {quote && <View style={S.row}><Text style={[S.meta, { flex: 1 }]} numberOfLines={1}>回复 · {quote.content}</Text><Action label="取消引用" onPress={() => reply()} /></View>}
            <TextInput ref={input} style={[S.input, { position: "relative", zIndex: 1, minHeight: 104, textAlignVertical: "top" }]} multiline placeholderTextColor={colors.muted}
              placeholder="和同事聊聊工作…" accessibilityLabel="圈内讨论" editable={!busy} value={text} onChangeText={edit} maxLength={1500} />
            <View style={S.row}><Text style={[S.meta, { flex: 1 }]}>仅圈内可见 · 请隐去个人信息</Text>
              <Action active disabled={busy || text.trim().length < 2} label={quote ? "匿名回复" : "匿名发布"} onPress={publish} /></View>
          </>}
        <Action label={manage ? "收起管理" : "管理认证和成员资格"} onPress={() => setManage(!manage)} accessibilityState={{ expanded: manage }} />
        {manage && <>
          <Text style={S.meta}>如已离职或需要更正职位，请撤回后按新的任职情况重新申请。重新审核通过前无法进入同事圈。</Text>
          {pass.joined && <Action disabled={busy} label="退出同事圈" onPress={() => confirmAction("退出同事圈", "保留认证和已发布的讨论。", () => send({ action: "leave", passId: pass.id }))} />}
          <Action disabled={busy} label="撤回认证" onPress={() => confirmAction("撤回认证", "清除证明并退出同事圈，已发布的讨论会保留。", () => send({ action: "withdraw", passId: pass.id }))} />
        </>}
      </> : <>
        {pass && <View style={{ gap: 6 }}>
          <Text style={S.meta}>上次{employmentLabel[pass.relationship]}认证{passLabel[pass.status]}，可重新提交或删除这条记录。</Text>
          <Action disabled={busy} label="删除失效记录" onPress={() => confirmAction("删除失效记录", "这条任职记录和职位将被清除。", () => send({ action: "withdraw", passId: pass.id }))} />
        </View>}
        <Text style={S.text}>提交证明后由人工审核。认证通过后，你可以自行决定是否加入同事圈。</Text>
        <View style={S.row}>{(["current", "former"] as const).map(r => <Action key={r} active={r === role} wide disabled={busy || reading} accessibilityState={{ selected: r === role }}
          label={employmentLabel[r]} onPress={() => { if (r !== role) { setRole(r); setProof(undefined); setPosition("") } }} />)}</View>
        <View style={{ gap: 6 }}>
          <Text style={S.name}>职位认证 · 选填</Text>
          <TextInput accessibilityLabel="申请认证的职位" style={S.input} editable={!busy} value={position} onChangeText={setPosition}
            placeholder={role === "current" ? "当前职位，如产品经理" : "离职前的职位，如设计师"} placeholderTextColor={colors.muted}
            autoCorrect={false} autoComplete="off" maxLength={40} />
          {invalid ? <Text accessibilityRole="alert" style={S.error}>请填写 2 至 40 个字符的职位名称，勿含个人信息。</Text> :
            <Text style={S.meta}>{title ? "请保留证明上的职位。审核员会一并核对，职位不向同事展示。" : "留空只核实任职，不影响加入同事圈。"}</Text>}
        </View>
        <Text style={S.name}>{role === "current" ? "在职" : "离职"}证明</Text>
        <Text style={S.text}>{role === "current" ? "上传在职证明，保留公司名称和开具日期。" : "上传离职证明，保留公司名称和任职起止日期。"}</Text>
        <Text style={S.meta}>先遮挡姓名、证件号、工号、住址、薪资和二维码。仅上传可用于审核的脱敏材料。</Text>
        <PhotoPicker key={role} proof value={proof} change={setProof} disabled={busy} onReadingChange={setReading} />
        <Text style={S.meta}>仅供审核人员核验。审核完成或撤回后删除证明图片，认证有效期为 365 天。</Text>
        <Action active disabled={busy || reading || !proof || invalid} label={busy ? "提交中…" : "提交任职认证"}
          onPress={() => proof && !invalid && send({ action: "apply", relationship: role, position: title || undefined, proof })} />
      </>}
      {!!room && !busy && !proof && !title && !text && !quote && <Pressable accessibilityRole="link"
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
        {blockTarget === m.id && !m.mine && m.blockable ? <>
          <Text style={S.meta}>屏蔽后将隐藏这位作者在同事圈和社区的内容。已写的文字会保留，当前引用会取消。</Text>
          <View style={[S.row, { justifyContent: "flex-end", flexWrap: "wrap" }]}>
            <Action label="取消" disabled={busy} onPress={() => setBlockTarget(undefined)} />
            <Action label="确认屏蔽" active disabled={busy} onPress={() => block(m.id, true)} />
          </View>
        </> : <View style={[S.row, { flexWrap: "wrap" }]}>
          <Action label="回复" disabled={busy} onPress={() => { reply(m); top(); input.current?.focus() }} />
          <Action label={m.mine ? "删除" : "举报"} disabled={busy} onPress={() => confirmAction(m.mine ? "删除发言" : "举报发言",
            m.mine ? "删除后不能恢复。" : "举报后这条发言将暂时隐藏，交由审核人员处理。",
            () => send({ action: m.mine ? "delete" : "report", id: m.id }))} />
          {!m.mine && m.blockable && <Action label="屏蔽作者" disabled={busy} onPress={() => setBlockTarget(m.id)} />}
        </View>}
      </View>)}
      {!!room.nextCursor && <Action disabled={busy} label="查看更早的讨论" onPress={() => void refresh(room.nextCursor!)} />}
    </>}
  </>
}
