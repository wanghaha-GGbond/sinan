import { clearLegacyReviewReports } from "../lib/storage"
import { useContext, useEffect, useRef } from "react"
import { TabNavigationGuard, type TabGuard } from "../lib/tabNavigation"
import { Redirect, router, Tabs, useGlobalSearchParams, useSegments } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { Building2, MessageCircle, UserRound } from "lucide-react-native"
import { Pressable, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { themed, useColors, AppearanceProvider, useAppearance } from "../components/Appearance"

const destinations = [
  { href: "/", title: "社区", Icon: MessageCircle },
  { href: "/search", title: "公司", Icon: Building2 },
  { href: "/me", title: "我的", Icon: UserRound },
] as const

function MainTabs({ reselect }: { reselect: () => void }) {
  const guard = useContext(TabNavigationGuard)
  const styles = useStyles()
  const COLORS = useColors()
  const { bottom } = useSafeAreaInsets()
  const [root, sub, child] = useSegments() as string[]
  const { company, intent } = useGlobalSearchParams<{ company?: string; intent?: string }>()
  if (root === "login" || root === "register") return null
  const selected = !root || root === "community" || root === "index" || (root === "company" && (child === "community" || child === "colleagues")) ? "/"
    : root === "cbti" ? company ? "/search" : "/me"
    : ["me", "support", "notifications", "login", "register"].includes(root) ? "/me" : "/search"
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: Math.max(bottom, 6) }]}>
      {destinations.map(({ title, href, Icon }) => {
        const active = selected === href
        const color = active ? COLORS.orbit : COLORS.muted
        return <Pressable key={href} accessibilityRole="tab" accessibilityLabel={title}
          aria-selected={active} accessibilityState={{ selected: active }} style={({ pressed }) => [styles.item, pressed && styles.pressed]} onPress={() => {
            if (active && (!root || root === "index" || (root === "me" && !sub) || (root === "search" && !intent))) {
              reselect()
              return
            }
            const navigate = () => router.navigate(href === "/search" ? { pathname: href, params: { intent: "" } } : href)
            if (guard?.current) guard.current(navigate)
            else navigate()
          }}>
          <View style={[styles.icon, active && styles.active]}><Icon size={19} strokeWidth={1.9} color={color} /></View>
          <Text style={{ color, fontSize: 12, fontWeight: active ? "700" : "500" }}>{title}</Text>
        </Pressable>
      })}
    </View>
  )
}

export default function RootLayout() {
  useEffect(() => { void clearLegacyReviewReports() }, [])
  return <AppearanceProvider><Navigation /></AppearanceProvider>
}

function Navigation() {
  const guard = useRef<TabGuard | null>(null)
  const { mode } = useAppearance()
  const colors = useColors()
  const [root, , child, detail] = useSegments() as string[]
  if (process.env.EXPO_PUBLIC_LAUNCH_SCOPE_ONLY === "true" && (
    ["rankings", "salaries", "interviews", "jobs", "benefits", "company-portal"].includes(root) ||
    (root === "company" && child === "reviews" && !detail)
  )) return <Redirect href="/" />

  return <TabNavigationGuard.Provider value={guard}>
    <StatusBar style={mode === "dark" ? "light" : "dark"} />
    <Tabs backBehavior="history" screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true, sceneStyle: { backgroundColor: colors.bg } }} tabBar={({ navigation, state }) =>
      <MainTabs reselect={() => navigation.emit({ type: "tabPress", target: state.routes[state.index].key, canPreventDefault: true })} />
    }>
      <Tabs.Screen name="index" options={{ title: "社区" }} />
      <Tabs.Screen name="search" options={{ title: "公司" }} />
      <Tabs.Screen name="me" options={{ title: "我的" }} />
      <Tabs.Screen name="compare" options={{ title: "公司对比", href: null }} />
      <Tabs.Screen name="cbti" options={{ title: "工位人设", href: null }} />
    </Tabs>
  </TabNavigationGuard.Provider>
}

const useStyles = themed(COLORS => StyleSheet.create({
  bar: { flexDirection: "row", backgroundColor: COLORS.surface, borderTopColor: COLORS.borderSoft, borderTopWidth: 1, paddingTop: 6 },
  item: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", gap: 3 },
  pressed: { opacity: 0.65 },
  icon: { width: 48, height: 28, borderRadius: 16, justifyContent: "center", alignItems: "center" },
  active: { backgroundColor: COLORS.orbitSoft, borderWidth: 1, borderColor: COLORS.orbit + "33" },
}))
