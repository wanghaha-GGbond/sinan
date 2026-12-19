import { Redirect, router, Tabs, useSegments } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { Building2, MessageCircle, UserRound } from "lucide-react-native"
import { Pressable, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { COLORS } from "../theme"

const destinations = [
  { href: "/", title: "社区", Icon: MessageCircle },
  { href: "/search", title: "公司", Icon: Building2 },
  { href: "/me", title: "我的", Icon: UserRound },
] as const

function MainTabs() {
  const { bottom } = useSafeAreaInsets()
  const [root] = useSegments() as string[]
  const selected = !root || root === "community" || root === "index" ? "/"
    : ["me", "support", "login", "register"].includes(root) ? "/me" : "/search"
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: Math.max(bottom, 6) }]}>
      {destinations.map(({ title, href, Icon }) => {
        const active = selected === href
        const color = active ? COLORS.primaryForeground : COLORS.muted
        return <Pressable key={href} accessibilityRole="tab" accessibilityLabel={title}
          accessibilityState={{ selected: active }} style={styles.item} onPress={() => router.navigate(href)}>
          <View style={[styles.icon, active && styles.active]}><Icon size={21} color={color} /></View>
          <Text style={{ color, fontSize: 12, fontWeight: active ? "700" : "500" }}>{title}</Text>
        </Pressable>
      })}
    </View>
  )
}

export default function RootLayout() {
  const [root, , child, detail] = useSegments() as string[]
  if (process.env.EXPO_PUBLIC_LAUNCH_SCOPE_ONLY === "true" && (
    ["rankings", "salaries", "interviews", "jobs", "benefits", "company-portal"].includes(root) ||
    (root === "company" && child === "reviews" && !detail)
  )) return <Redirect href="/" />

  return <>
    <StatusBar style="dark" />
    <Tabs screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true }} tabBar={() => <MainTabs />}>
      <Tabs.Screen name="index" options={{ title: "社区" }} />
      <Tabs.Screen name="search" options={{ title: "公司" }} />
      <Tabs.Screen name="me" options={{ title: "我的" }} />
    </Tabs>
  </>
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", backgroundColor: COLORS.surface, borderTopColor: COLORS.border, borderTopWidth: 1, paddingTop: 5 },
  item: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 3 },
  icon: { width: 48, height: 28, borderRadius: 16, justifyContent: "center", alignItems: "center" },
  active: { backgroundColor: COLORS.primarySoft },
})
