import { useCallback, useState } from "react"
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native"
import { router, useFocusEffect, usePathname } from "expo-router"
import { Bell, ChevronLeft, Moon, Search, Sun } from "lucide-react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { getSession, onAccountChange, onExternalSessionChange } from "../lib/api"
import { authReturnParams } from "../lib/navigation"
import { themed, useAppearance, useColors } from "./Appearance"
import { BrandMark } from "./BrandMark"

const feedback = ({ pressed }: { pressed: boolean }) => pressed && { opacity: 0.62 }

export function AppTopbar({ back = false, signedIn: known }: { back?: boolean; signedIn?: boolean }) {
  const { mode, setMode } = useAppearance()
  const { top } = useSafeAreaInsets()
  const colors = useColors()
  const S = useStyles()
  const path = usePathname()
  const narrow = useWindowDimensions().width < 360
  const [signedIn, setSignedIn] = useState(false)
  const night = mode === "dark"
  const ThemeIcon = night ? Sun : Moon

  useFocusEffect(useCallback(() => {
    if (known !== undefined) return
    let generation = 0
    const refresh = () => {
      const current = ++generation
      getSession().then(user => {
        if (current === generation) setSignedIn(Boolean(user))
      }).catch(() => { if (current === generation) setSignedIn(false) })
    }
    refresh()
    const unsubscribe = onAccountChange(owner => { generation++; setSignedIn(Boolean(owner)) })
    const unsubscribeExternal = onExternalSessionChange(refresh)
    return () => { generation++; unsubscribe(); unsubscribeExternal() }
  }, [known]))

  return <View style={[S.bar, { paddingTop: top, paddingLeft: back ? 0 : 14, paddingRight: narrow ? 8 : 14 }]}>
    <View style={S.row}>
      {back && <Pressable accessibilityRole="button" accessibilityLabel="返回" style={state => [S.icon, feedback(state)]}
        onPress={() => router.canGoBack() ? router.back() : router.replace("/search")}>
        <ChevronLeft size={23} color={colors.ink} />
      </Pressable>}
      <Pressable accessibilityRole="link" accessibilityLabel="在场社区首页" onPress={() => router.navigate("/")}
        style={state => [S.brand, feedback(state)]}>
        <BrandMark size={31} />
        {(!back || !narrow) && <Text style={S.name} numberOfLines={1}>在场</Text>}
      </Pressable>
      {back && <Pressable accessibilityRole="link" accessibilityLabel="找公司" style={state => [S.icon, feedback(state)]}
        onPress={() => router.navigate("/search")}>
        <Search size={16} color={colors.muted} />
      </Pressable>}
      <View style={{ flex: 1 }} />
      <Pressable accessibilityRole="button" accessibilityLabel={night ? "切换到浅色模式" : "切换到深色模式"}
        style={state => [S.icon, feedback(state)]} onPress={() => setMode(night ? "light" : "dark")}>
        <ThemeIcon size={16} color={colors.muted} strokeWidth={1.7} />
      </Pressable>
      {(known ?? signedIn) ? <>
        <Pressable accessibilityRole="link" accessibilityLabel="消息" onPress={() => router.push("/notifications")} style={state => [S.icon, feedback(state)]}>
          <Bell size={18} color={colors.ink} />
        </Pressable>
        <Pressable accessibilityRole="link" onPress={() => router.navigate("/me")} style={state => [S.action, feedback(state)]}>
          <Text style={S.label}>我的</Text>
        </Pressable>
      </> : <>
        <Pressable accessibilityRole="link" style={state => [S.action, feedback(state)]}
          onPress={() => router.push({ pathname: "/login", params: authReturnParams(path) })}>
          <Text style={S.label}>登录</Text>
        </Pressable>
        <Pressable accessibilityRole="link" style={state => [S.register, feedback(state)]}
          onPress={() => router.push({ pathname: "/register", params: authReturnParams(path) })}>
          <Text style={S.registerLabel}>注册</Text>
        </Pressable>
      </>}
    </View>
  </View>
}

const useStyles = themed(c => StyleSheet.create({
  bar: { backgroundColor: c.bg, borderBottomColor: c.borderSoft, borderBottomWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", minHeight: 56, paddingVertical: 6 },
  brand: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: 8, flexShrink: 1 },
  name: { fontSize: 17, fontWeight: "700", color: c.ink, flexShrink: 1 },
  icon: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  action: { minHeight: 44, minWidth: 50, justifyContent: "center", alignItems: "center" },
  label: { fontSize: 14, fontWeight: "600", color: c.muted },
  register: { backgroundColor: c.primaryDark, borderRadius: 11, marginLeft: 6, minHeight: 44, minWidth: 62, alignItems: "center", justifyContent: "center" },
  registerLabel: { fontSize: 14, fontWeight: "600", color: c.onPrimary },
}))
