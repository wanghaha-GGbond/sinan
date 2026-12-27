import { useCallback, useRef, useState } from "react"
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Switch, Text, View } from "react-native"
import { Link, useFocusEffect, router, type Href } from "expo-router"
import Constants from "expo-constants"
import {
  Bell, ChevronDown, ChevronRight, CircleHelp, FileText, MessageCircle, Moon, PenLine, ShieldCheck,
  Star, UserRound, UserRoundCog, UsersRound, type LucideIcon,
} from "lucide-react-native"

import { useAppearance, useColors } from "../components/Appearance"
import { Action, useDirectoryStyles } from "../components/DirectoryUI"
import { PersonaPlanet } from "../components/PersonaPlanet"
import { MyRatings } from "../components/MyRatings"
import { SolidInput } from "../components/SolidInput"
import { SolidTopbar } from "../components/SinanPrimitives"
import { SessionChangedError, SessionVerificationError, deleteAccount, onExternalSessionChange, forumUnreadCount, getSession, getWebUrl, logout, type SessionUser } from "../lib/api"
import { usePausedReview } from "../lib/reviewDraft"
import { createHistoryReturn } from "../lib/historyReturn"

type RatingsPosition = { owner: string; pages: number; offset: number }
const ratingsReturn = createHistoryReturn<RatingsPosition>()

type RowProps = { title: string; icon: LucideIcon; unread?: number } & (
  | { href: Href; onPress?: never; expanded?: never }
  | { href?: never; onPress: () => void; expanded?: boolean }
)

function Row({ title, icon: Icon, href, onPress, expanded, unread }: RowProps) {
  const S = useDirectoryStyles()
  const colors = useColors()
  const Arrow = expanded ? ChevronDown : ChevronRight
  const row = <Pressable onPress={onPress} accessibilityRole={href ? "link" : "button"}
    aria-expanded={expanded} accessibilityState={{ expanded }}>
    {({ pressed }) => <View style={[S.row, { minHeight: 50, gap: 12, opacity: pressed ? 0.55 : 1 }]}>
      <Icon size={19} color={colors.inkSoft} />
      <Text style={[S.text, { flex: 1, color: colors.ink }]}>{title}</Text>
      {!!unread && <View style={{ minWidth: 23, paddingHorizontal: 6, minHeight: 23, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary }}>
        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.onPrimary }} accessibilityLabel={unread + " 条未读"}>{unread > 99 ? "99+" : unread}</Text>
      </View>}
      <Arrow size={17} color={colors.muted} />
    </View>}
  </Pressable>
  return href ? <Link push asChild href={href}>{row}</Link> : row
}

function MessageRow({ owner }: { owner: string }) {
  const [unread, setUnread] = useState<number>()
  useFocusEffect(useCallback(() => {
    let live = true
    void forumUnreadCount(owner).then(count => { if (live) setUnread(count) })
      .catch(() => { if (live) setUnread(undefined) })
    return () => { live = false }
  }, [owner]))
  return <Row icon={Bell} title="消息与审核结果" unread={unread} href="/notifications" />
}

export default function MeScreen() {
  const S = useDirectoryStyles()
  const colors = useColors()
  const { mode, setMode } = useAppearance()
  const filing = process.env.EXPO_PUBLIC_APP_FILING_NUMBER
  const [user, setUser] = useState<SessionUser | null>(null)
  const [loading, setLoading] = useState(true)
  const hasReview = !!usePausedReview(loading ? undefined : user?.id)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState("")
  const rejectedDeletion = useRef(false)
  const [confirmation, setConfirmation] = useState("")
  const [expanded, setExpanded] = useState(false)
  const [busy, setBusy] = useState<"delete" | "logout">()
  const scroll = useRef<ScrollView>(null)
  const scrollY = useRef(0)
  const [position, setPosition] = useState<RatingsPosition>()

  const resetAccount = useCallback(() => {
    setLoading(true)
    setPosition(undefined)
    setUser(null)
    setConfirmation("")
    setRetry(n => n + 1)
  }, [])

  useFocusEffect(useCallback(() => {
    let active = true
    setLoading(true)
    setFailed(false)
    if (rejectedDeletion.current) {
      rejectedDeletion.current = false
      setError("账号已变更或登录已过期，未执行注销。请重新确认账号。")
    }
    const unsubscribe = onExternalSessionChange(() => {
      active = false
      resetAccount()
    })
    getSession()
      .then(session => {
        if (!active) return
        const previous = ratingsReturn.read()
        ratingsReturn.clear()
        setPosition(previous && previous.owner === session?.id ? previous : undefined)
        setUser(session)
      })
      .catch(() => {
        if (!active) return
        ratingsReturn.clear()
        setPosition(undefined)
        setUser(null)
        setFailed(true)
      })
      .finally(() => { if (active) setLoading(false) })
    return () => {
      active = false
      unsubscribe()
      setExpanded(false)
      setConfirmation("")
      setError("")
      setLoading(true)
    }
  }, [retry, resetAccount]))

  async function leave(action: "delete" | "logout") {
    if (busy || !user || (action === "delete" && confirmation !== "DELETE")) return
    setBusy(action)
    setError("")
    try {
      if (action === "delete") await deleteAccount(user.id)
      else await logout()
      setPosition(undefined)
      setUser(null)
      router.replace(action === "delete" ? "/" : "/login")
    } catch (cause) {
      if (cause instanceof SessionChangedError) {
        setUser(null)
        setConfirmation("")
        setExpanded(false)
        rejectedDeletion.current = true
        setRetry(n => n + 1)
      } else if (cause instanceof SessionVerificationError) {
        setConfirmation("")
        setError("暂时无法核实账号，未执行注销。请检查网络后重试。")
      } else setError(cause instanceof Error ? cause.message : "操作未完成，请再试一次")
    } finally { setBusy(undefined) }
  }

  function legal(path: string) {
    setError("")
    void Linking.openURL(getWebUrl(path)).catch(() => setError("打开页面失败，请稍后再试。"))
  }

  const group = [S.card, { gap: 0, paddingVertical: 4 }]
  return <View style={S.screen}>
    <SolidTopbar title="我的" />
    <ScrollView ref={scroll} scrollEventThrottle={16} onScroll={event => { scrollY.current = event.nativeEvent.contentOffset.y }}
      contentContainerStyle={S.body} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      {loading ? <ActivityIndicator /> : failed ?
        <Action label="无法读取账号，点此重试" onPress={() => setRetry(n => n + 1)} /> :
        <View style={{ gap: 18, paddingVertical: 8 }}>
          <View style={[S.row, { gap: 13 }]}>
            <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceHover }}>
              <UserRound size={28} color={colors.inkSoft} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={S.title}>{user ? user.displayName || "匿名指路人" : "登录在场"}</Text>
              <Text style={S.meta}>{user ? (user.trustLevel ?? 0) > 0 ? "身份已核验" : "身份待核验" : "关注公司，参与讨论，管理你的打分。"}</Text>
            </View>
          </View>
          {!user && <View style={S.row}>
            <Action wide active label="登录" onPress={() => router.push({ pathname: "/login", params: { next: "/me" } })} />
            <Action wide label="注册" onPress={() => router.push({ pathname: "/register", params: { next: "/me" } })} />
          </View>}
        </View>}
      <Link push asChild href="/cbti">
        <Pressable accessibilityRole="link" accessibilityLabel="工位人设" testID="cbti-me-link">
          {({ pressed }) => <View style={[S.card, S.row, { paddingVertical: 6, paddingLeft: 6, opacity: pressed ? 0.65 : 1 }]}>
            <PersonaPlanet code="RPGC" size={64} />
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text style={S.name}>工位人设</Text>
              <Text style={S.meta}>12 道题，领一张你的工牌</Text>
            </View>
            <ChevronRight size={17} color={colors.muted} />
          </View>}
        </Pressable>
      </Link>
      <View style={group}>
        <Row icon={Star} title="给我的公司打分" href={{ pathname: "/search", params: { intent: "rate" } }} />
        {user && <MyRatings key={user.id} owner={user.id} onAccountChange={resetAccount} active={!loading} initial={position}
          rememberOffset={pages => {
            const offset = scrollY.current
            ratingsReturn.save({ owner: user.id, pages, offset })
            return offset
          }}
          restoreOffset={y => scroll.current?.scrollTo({ y, animated: false })} />}
        {user && !loading && <>
          <MessageRow key={"messages-" + user.id} owner={user.id} />
          <Row icon={MessageCircle} title="我的帖子" href={{ pathname: "/community", params: { feed: "mine" } }} />
          <Row icon={ShieldCheck} title="任职认证与同事圈" href="/me/workplaces" />
          <Row icon={UsersRound} title="关注的公司动态" href={{ pathname: "/community", params: { feed: "following" } }} />
          <Row icon={FileText} title="我的长评价" href="/me/reviews" />
          <Row icon={PenLine} title={hasReview ? "继续写匿名评价" : "写匿名评价"} href="/submit" />
        </>}
      </View>
      <View style={group}>
        <View style={[S.row, { minHeight: 52, gap: 12 }]}>
          <Moon size={19} color={colors.inkSoft} />
          <Text style={[S.text, { flex: 1, color: colors.ink }]}>深色模式</Text>
          <Switch {...(Platform.OS === "web" ? { activeThumbColor: colors.bg } : {})} accessibilityLabel="深色模式" value={mode === "dark"} trackColor={{ true: colors.primary, false: colors.border }}
            thumbColor={mode === "dark" ? colors.bg : colors.surface} onValueChange={enabled => setMode(enabled ? "dark" : "light")} />
        </View>
        <Row icon={CircleHelp} title="帮助与内容安全" href="/support" />
        <Row icon={ShieldCheck} title="隐私政策" onPress={() => legal("/legal/privacy")} />
        <Row icon={FileText} title="用户协议" onPress={() => legal("/legal/terms")} />
        {user && !loading && <Row icon={UserRoundCog} title="账号与数据" expanded={expanded} onPress={() => {
          setConfirmation("")
          setError("")
          setExpanded(!expanded)
        }} />}
      </View>
      {user && !loading && <>
        {expanded && <View style={[S.panel, { backgroundColor: colors.dangerSoft }]}>
          <Text style={S.name}>永久注销账号</Text>
          <Text style={S.text}>此操作无法撤销。邮箱、手机号、密码、头像、工作邮箱、匿名画像、私聊和个人功能内容将立即清除。已审核公开评价可能保留，但会解除与账号及匿名身份的关联。</Text>
          <Text style={S.emphasis}>输入 DELETE 确认永久注销</Text>
          <SolidInput accessibilityLabel="确认永久注销" editable={!busy} value={confirmation} onChangeText={setConfirmation}
            autoCorrect={false} autoCapitalize="characters" placeholder="DELETE" />
          <Action disabled={confirmation !== "DELETE" || !!busy} label={busy === "delete" ? "正在注销…" : "永久注销账号"} onPress={() => void leave("delete")} />
        </View>}
        <Action label={busy === "logout" ? "正在退出…" : "退出登录"} disabled={!!busy} onPress={() => void leave("logout")} />
      </>}
      {!!error && <Text accessibilityRole="alert" style={S.error}>{error}</Text>}
      <Text style={[S.meta, { textAlign: "center" }]}>在场 {Constants.expoConfig?.version}{filing ? " · " + filing : ""}</Text>
    </ScrollView>
  </View>
}
