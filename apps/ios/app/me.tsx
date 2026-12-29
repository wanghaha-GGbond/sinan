import { useLegalReader } from "../components/LegalReader"
import { useCallback, useId, useRef, useState } from "react"
import { ActivityIndicator, AppState, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from "react-native"
import { Link, useFocusEffect, useScrollToTop, router, type Href } from "expo-router"
import Constants from "expo-constants"
import {
  Bell, ChevronDown, ChevronRight, CircleHelp, FileText, MessageCircle, Moon, PenLine, Search, ShieldCheck, Sun,
  UserRound, UserRoundCog, UsersRound, Vibrate, type LucideIcon,
} from "lucide-react-native"

import { useAppearance, useColors } from "../components/Appearance"
import { Action, useDirectoryStyles } from "../components/DirectoryUI"
import { Glass } from "../components/Glass"
import { PersonaPlanet } from "../components/PersonaPlanet"
import { MyRatings } from "../components/MyRatings"
import { SolidInput } from "../components/SolidInput"
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Rect, Stop } from "react-native-svg"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { BrandMark } from "../components/BrandMark"
import { ApiError, SessionChangedError, SessionVerificationError, deleteAccount, onExternalSessionChange, forumUnreadCount, getSession, logout, myWorkplaces, type SessionUser } from "../lib/api"
import { usePausedReview } from "../lib/reviewDraft"
import { createHistoryReturn } from "../lib/historyReturn"
import { feedback, setHapticsEnabled, useHapticsEnabled } from "../lib/haptics"

type RatingsPosition = { owner: string; pages: number; offset: number }
const ratingsReturn = createHistoryReturn<RatingsPosition>()
const chooseCompany = { pathname: "/search", params: { intent: "rate" } } as const

function RatingStar({ size }: { size: number }) {
  const id = "ratingStar" + useId().replace(/[^a-zA-Z0-9]/g, "")
  return <Svg accessible={false} aria-hidden width={size} height={size} viewBox="0 0 64 64">
    <Defs>
      <LinearGradient id={id} x1="10%" y1="0%" x2="75%" y2="100%">
        <Stop offset="0%" stopColor="#FFF9D4" />
        <Stop offset="49%" stopColor="#FFCD58" />
        <Stop offset="100%" stopColor="#DE8322" />
      </LinearGradient>
    </Defs>
    <Ellipse cx={32} cy={33} rx={31} ry={10} rotation={-23} origin="32,33"
      fill="none" stroke="#DB9E46" strokeWidth={1.2} strokeOpacity={0.65} />
    <Path d="M29 12 Q32 6 35 12 L40 22 L51 24 Q57 25 53 30 L45 38 L46.5 49 Q47 55 41.5 52 L32 47 L22.5 52 Q17 55 17.5 49 L19 38 L11 30 Q7 25 13 24 L24 22 Z"
      fill={"url(#" + id + ")"} stroke="#FFDB88" strokeWidth={1.2} />
    <Path d="M32 11 L32 33 L13 26 L25 24 Z" fill="#FFF5C5" fillOpacity={0.55} />
    <Path d="M4 45 C9 53 55 34 60 21" stroke="#FFE7A7" strokeWidth={1.6} strokeLinecap="round" fill="none" />
    <Circle cx={52} cy={13} r={2} fill="#FFCA54" />
  </Svg>
}

function ProfileActions({ owner }: { owner?: string }) {
  const S = useDirectoryStyles()
  const colors = useColors()
  const { width } = useWindowDimensions()
  const gradient = "persona" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const size = width < 360 ? 52 : 64
  const card = [S.card, S.row, { overflow: "hidden" as const, paddingVertical: 8, paddingHorizontal: 12, gap: width < 360 ? 8 : 12 }]
  const [checking, setChecking] = useState(false)
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useFocusEffect(useCallback(() => {
    setChecking(false)
    return () => {
      clearTimeout(pending.current)
      pending.current = undefined
    }
  }, [owner]))

  // Only look up private employment on tap. A slow or inconclusive lookup
  // should still let the member choose a company. Ignore late results on blur.
  function rate() {
    if (!owner || pending.current != null) return
    setChecking(true)
    const open = (href: Href) => {
      if (pending.current !== timeout) return
      clearTimeout(timeout)
      pending.current = undefined
      setChecking(false)
      router.push(href)
    }
    const timeout = setTimeout(() => open(chooseCompany), 1800)
    pending.current = timeout
    void myWorkplaces(owner).then(({ workplaces }) => {
      const current = workplaces.filter(pass => pass.status === "verified" && pass.relationship === "current")
      const id = current.length === 1 && current[0].companyId
      if (id && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
        open({ pathname: "/company/[id]/ratings", params: { id } })
      } else open(chooseCompany)
    }).catch(() => open(chooseCompany))
  }

  const rating = <Pressable accessibilityRole="link" accessibilityLabel="给我的公司打分" testID="rate-me-link"
    disabled={checking} accessibilityState={{ busy: checking }} onPress={owner ? rate : undefined}>
    {({ pressed }) => <View style={[...card, { opacity: pressed ? 0.7 : 1 }]}>
      <Glass kind="gold" />
      <View testID="rating-star"><RatingStar size={size} /></View>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Text style={[S.name, { fontSize: 16, fontWeight: "600" }]}>给我的公司打分</Text>
        <Text accessibilityLiveRegion="polite" style={[S.meta, { fontSize: 12, lineHeight: 20, color: colors.textSecondary }]}>
          {checking ? "正在确认在职公司…" : "6 项星评 · 4 道工作风格选答"}
        </Text>
      </View>
      <View>{checking ? <ActivityIndicator color={colors.gold} /> : <ChevronRight size={19} color={colors.gold} />}</View>
    </View>}
  </Pressable>
  return <View style={{ gap: 12 }}>
    {owner ? rating : <Link push asChild href={chooseCompany}>{rating}</Link>}
    <Link push asChild href="/cbti">
      <Pressable accessibilityRole="link" accessibilityLabel="测测我的工位人设" testID="cbti-me-link">
        {({ pressed }) => <View style={[...card, { borderColor: "#FFFFFF1A", backgroundColor: "#17181B", opacity: pressed ? 0.7 : 1 }]}>
          <Svg pointerEvents="none" accessible={false} aria-hidden width="100%" height="100%" style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id={gradient} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#303237" />
                <Stop offset="50%" stopColor="#1C1D21" />
                <Stop offset="100%" stopColor="#0D0E10" />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" rx={17} fill={"url(#" + gradient + ")"} />
          </Svg>
          <PersonaPlanet code="RPGC" size={size} />
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Text style={[S.name, { fontSize: 16, fontWeight: "600", color: "#FFF" }]}>测测我的工位人设</Text>
            <Text style={[S.meta, { fontSize: 12, lineHeight: 20, color: "#FFFFFFBF" }]}>12 道题 · 约 2 分钟 · 16 种人设</Text>
          </View>
          <View><ChevronRight size={19} color="#FFF" /></View>
        </View>}
      </Pressable>
    </Link>
  </View>
}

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
    {({ pressed }) => <View style={[S.row, { minHeight: 56, gap: 12, opacity: pressed ? 0.55 : 1 }]}>
      <Icon size={18} strokeWidth={1.75} color={colors.inkSoft} />
      <Text style={[S.text, { flex: 1, fontSize: 14, color: colors.ink }]}>{title}</Text>
      {!!unread && <View style={{ minWidth: 23, paddingHorizontal: 6, minHeight: 23, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary }}>
        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.onPrimary }} accessibilityLabel={unread + " 条未读"}>{unread > 99 ? "99+" : unread}</Text>
      </View>}
      <Arrow size={17} color={colors.muted} />
    </View>}
  </Pressable>
  return href ? <Link push asChild href={href}>{row}</Link> : row
}

function HapticsRow() {
  const S = useDirectoryStyles()
  const colors = useColors()
  const enabled = useHapticsEnabled()
  const hint = Platform.OS === "ios" ? "切换页面、打分和提交时轻触提醒" : "在支持触感的 iPhone 上生效"
  function change(value: boolean) {
    setHapticsEnabled(value)
    if (value) feedback("selection")
  }
  return <View style={[S.row, { minHeight: 68, gap: 10 }]}>
    <Pressable accessible={false} aria-hidden focusable={false} onPress={() => change(!enabled)}
      style={({ pressed }) => [S.row, { flex: 1, minHeight: 64, gap: 12, opacity: pressed ? 0.6 : 1 }]}>
      <Vibrate size={18} strokeWidth={1.75} color={colors.inkSoft} />
      <View style={{ flex: 1, gap: 2, paddingVertical: 8 }}>
        <Text style={[S.text, { fontSize: 14, color: colors.ink }]}>触感反馈</Text>
        <Text style={S.meta}>{hint}</Text>
      </View>
    </Pressable>
    <Switch testID="me-haptics" accessibilityLabel="触感反馈" accessibilityHint={hint} hitSlop={8}
      value={enabled} onValueChange={change} trackColor={{ true: "#3478DF", false: colors.border }}
      ios_backgroundColor={colors.border} />
  </View>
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
  const { openPolicy, reader } = useLegalReader()
  const S = useDirectoryStyles()
  const colors = useColors()
  const { mode, setMode } = useAppearance()
  const { top } = useSafeAreaInsets()
  const ThemeIcon = mode === "dark" ? Sun : Moon
  const filing = process.env.EXPO_PUBLIC_APP_FILING_NUMBER
  const build = Constants.platform?.ios?.buildNumber ?? Constants.expoConfig?.ios?.buildNumber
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
  const leaving = useRef(false)
  const visit = useRef(0)
  const scroll = useRef<ScrollView>(null)
  useScrollToTop(scroll)
  const scrollY = useRef(0)
  const [position, setPosition] = useState<RatingsPosition>()

  const resetAccount = useCallback(() => {
    visit.current++
    setLoading(true)
    setPosition(undefined)
    setUser(null)
    setConfirmation("")
    setExpanded(false)
    setRetry(n => n + 1)
  }, [])

  useFocusEffect(useCallback(() => {
    let suspended = AppState.currentState === "background"
    let active = !suspended
    setLoading(true)
    setFailed(false)
    if (rejectedDeletion.current) {
      rejectedDeletion.current = false
      setError("账号已变更或登录已过期，未执行注销。请重新确认账号。")
    }
    const unsubscribe = onExternalSessionChange(() => {
      active = false
      if (!suspended) resetAccount()
    })
    // iOS keeps the current tab focused in the app switcher. Hide personal
    // ratings and discard any deletion confirmation before rechecking identity.
    const app = AppState.addEventListener("change", state => {
      if (state === "active") {
        if (suspended) resetAccount()
        suspended = false
      } else if (!suspended) {
        suspended = true
        active = false
        visit.current++
        setLoading(true)
        setExpanded(false)
        setConfirmation("")
        setError("")
      }
    })
    if (active) void getSession()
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
      visit.current++
      app.remove()
      unsubscribe()
      setExpanded(false)
      setConfirmation("")
      setError("")
      setLoading(true)
    }
  }, [retry, resetAccount]))

  async function leave(action: "delete" | "logout") {
    if (leaving.current || !user || (action === "delete" && confirmation !== "DELETE")) return
    const current = visit.current
    leaving.current = true
    setBusy(action)
    setError("")
    try {
      if (action === "delete") await deleteAccount(user.id)
      else await logout()
      if (current !== visit.current) return
      setPosition(undefined)
      setUser(null)
      router.replace(action === "delete" ? "/" : "/login")
    } catch (cause) {
      if (current !== visit.current) return
      setConfirmation("")
      if (cause instanceof SessionChangedError || (cause instanceof ApiError && cause.status === 409)) {
        setUser(null)
        setExpanded(false)
        rejectedDeletion.current = true
        setRetry(n => n + 1)
      } else if (cause instanceof SessionVerificationError) {
        setError("暂时无法核实账号，未执行注销。请检查网络后重试。")
      } else if (action === "delete") {
        setError("未能确认注销结果，请检查网络和登录状态后再试。")
      } else setError("未能退出登录，请再试一次。")
    } finally {
      leaving.current = false
      setBusy(undefined)
    }
  }

  const group = [S.card, { gap: 0, paddingVertical: 4, paddingHorizontal: 16, backgroundColor: colors.surface }]
  const icon = { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" } as const
  return <View style={S.screen}>
    <View style={[S.row, { paddingTop: top + 6, paddingBottom: 6, paddingHorizontal: 14, borderBottomWidth: 1, borderColor: colors.borderSoft }]}>
      <Pressable accessibilityRole="link" accessibilityLabel="在场社区首页" style={[S.row, { minHeight: 44 }]} onPress={() => router.navigate("/")}>
        <BrandMark size={31} />
        <Text style={S.name}>在场</Text>
      </Pressable>
      <Pressable accessibilityRole="link" accessibilityLabel="找公司" style={icon} onPress={() => router.navigate("/search")}>
        <Search size={15} color={colors.muted} />
      </Pressable>
      <View style={{ flex: 1 }} />
      <Pressable accessibilityRole="switch" accessibilityLabel="深色模式" accessibilityState={{ checked: mode === "dark" }}
        aria-checked={mode === "dark"} onPress={() => {
          setMode(mode === "dark" ? "light" : "dark")
          feedback("selection")
        }} style={icon}>
        <ThemeIcon size={16} color={colors.muted} strokeWidth={1.7} />
      </Pressable>
    </View>
    <ScrollView ref={scroll} scrollEventThrottle={16} onScroll={event => { scrollY.current = event.nativeEvent.contentOffset.y }}
      contentContainerStyle={[S.body, { paddingTop: 24, gap: 24 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Text accessibilityRole="header" style={[S.title, { fontSize: 26, lineHeight: 36 }]}>我的</Text>
      {loading ? <ActivityIndicator /> : failed ?
        <Action label="无法读取账号，点此重试" onPress={() => setRetry(n => n + 1)} /> :
        <View style={{ gap: 24 }}>
          <View style={[S.row, { gap: 16 }]}>
            <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceMuted }}>
              <UserRound size={28} strokeWidth={1.65} color={colors.inkSoft} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[S.title, { fontSize: 23, lineHeight: 32 }]}>{user ? user.displayName || "匿名指路人" : "登录在场"}</Text>
              <Text style={[S.meta, { fontSize: 14, lineHeight: 24 }]}>{user ? (user.trustLevel ?? 0) > 0 ? "身份已核验" : "身份待核验" : "关注公司，参与讨论，管理你的打分。"}</Text>
            </View>
          </View>
          {!user && <View style={[S.row, { gap: 12 }]}>
            {(["/login", "/register"] as const).map(path => <Pressable key={path} accessibilityRole="button"
              style={({ pressed }) => [icon, { flex: 1, borderRadius: 24, backgroundColor: path === "/login" ? mode === "dark" ? "#DEDEDE" : colors.primaryDark : colors.surface,
                borderColor: colors.border, borderWidth: path === "/login" ? 0 : 1, opacity: pressed ? 0.65 : 1 }]}
              onPress={() => router.push({ pathname: path, params: { next: "/me" } })}>
              <Text style={[S.action, { color: path === "/login" ? colors.onPrimary : colors.ink }]}>{path === "/login" ? "登录" : "注册"}</Text>
            </Pressable>)}
          </View>}
        </View>}
      <ProfileActions owner={loading ? undefined : user?.id} />
      <View style={group}>
        {!user && <Row icon={MessageCircle} title="发现公司社区" href={{ pathname: "/community", params: { view: "companies" } }} />}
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
        <HapticsRow />
        <Row icon={CircleHelp} title="帮助与内容安全" href="/support" />
        <Row icon={ShieldCheck} title="了解匿名与隐私" onPress={() => openPolicy("privacy")} />
        {user && !loading && <Row icon={UserRoundCog} title="账号与数据" expanded={expanded} onPress={() => {
          setConfirmation("")
          setError("")
          setExpanded(!expanded)
        }} />}
      </View>
      {user && !loading && <>
        {expanded && <View style={[S.panel, { backgroundColor: colors.dangerSoft }]}>
          <Text style={S.name}>永久注销账号</Text>
          <Text style={S.text}>此操作无法撤销。邮箱、手机号、密码、头像、工作邮箱、匿名画像、私聊和个人打分将被清除。已公开的评价、帖子和回复可能保留，但会解除与账号及匿名身份的关联。</Text>
          <Text style={S.emphasis}>输入 DELETE 确认永久注销</Text>
          <SolidInput accessibilityLabel="确认永久注销" editable={!busy} value={confirmation} onChangeText={setConfirmation}
            autoCorrect={false} autoCapitalize="characters" placeholder="DELETE" />
          <Action disabled={confirmation !== "DELETE" || !!busy} label={busy === "delete" ? "正在注销…" : "永久注销账号"} onPress={() => void leave("delete")} />
        </View>}
        <Action label={busy === "logout" ? "正在退出…" : "退出登录"} disabled={!!busy} onPress={() => void leave("logout")} />
      </>}
      {!!error && <Text accessibilityRole="alert" style={S.error}>{error}</Text>}
      <View style={{ borderTopWidth: 1, borderColor: colors.borderSoft, marginHorizontal: -16, paddingHorizontal: 16, paddingTop: 20, gap: 8 }}>
        <Text style={S.meta}>在场 {Constants.expoConfig?.version}{build ? " (" + build + ")" : ""}{filing ? " · " + filing : ""}</Text>
        <View style={[S.row, { justifyContent: "flex-start", flexWrap: "wrap", gap: 16 }]}>
          <Pressable accessibilityRole="link" style={icon} onPress={() => router.push("/support")}><Text style={S.meta}>帮助与反馈</Text></Pressable>
          <Pressable accessibilityRole="button" style={icon} onPress={() => openPolicy("privacy")}><Text style={S.meta}>隐私政策</Text></Pressable>
          <Pressable accessibilityRole="button" style={icon} onPress={() => openPolicy("terms")}><Text style={S.meta}>用户协议</Text></Pressable>
        </View>
      </View>
    </ScrollView>
    {reader}
  </View>
}
