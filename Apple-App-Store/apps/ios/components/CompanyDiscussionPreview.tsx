import { useCallback, useState } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import { Link, router, useFocusEffect } from "expo-router"
import { ArrowRight } from "lucide-react-native"

import {
  ApiError, categories, companyDiscussions, onAccountChange, onExternalSessionChange,
  type CompanyDiscussion,
} from "../lib/api"
import { themed, useColors } from "./Appearance"
import { SolidButton } from "./SolidButton"

type Props = {
  companyId: string
  name: string
  beforeOpen: () => void
  ready: () => void
}

export function CompanyDiscussionPreview({ companyId, name, beforeOpen, ready }: Props) {
  const S = useStyles()
  const colors = useColors()
  const [result, setResult] = useState<CompanyDiscussion[] | "loading" | "denied" | "failed">("loading")
  const [retry, setRetry] = useState(0)

  // The server filters blocked authors for the current bearer. Never display
  // the previous viewer's titles while a new request is in flight.
  useFocusEffect(useCallback(() => {
    let live = true
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10_000)
    setResult("loading")
    companyDiscussions(companyId, controller.signal)
      .then(posts => { if (live) setResult(posts) })
      .catch(error => {
        if (live) setResult(error instanceof ApiError && [401, 403].includes(error.status) ? "denied" : "failed")
      }).finally(() => clearTimeout(timeout))
    function clear() {
      live = false
      clearTimeout(timeout)
      controller.abort()
      setResult("loading")
    }
    function refresh() {
      if (!live) return
      clear()
      setRetry(n => n + 1)
    }
    const account = onAccountChange(refresh)
    const external = onExternalSessionChange(refresh)
    return () => { account(); external(); clear() }
  }, [companyId, retry]))

  function compose() {
    beforeOpen()
    router.push({ pathname: "/community", params: { companyId, name, compose: "1" } })
  }

  return <View style={S.section}>
    <View style={S.header}>
      <Text accessibilityRole="header" style={S.heading}>公司讨论</Text>
      <Link push asChild href={{ pathname: "/company/[id]/community", params: { id: companyId, name } }}>
        <Pressable accessibilityRole="link" onPress={beforeOpen} style={S.link}>
          <Text style={S.action}>全部讨论</Text>
          <ArrowRight color={colors.ink} size={14} accessible={false} />
        </Pressable>
      </Link>
    </View>
    {result === "loading" ? <Text accessibilityLiveRegion="polite" style={S.note}>正在加载讨论…</Text>
      : <View onLayout={ready}>
        {Array.isArray(result) ? result.length === 0
          ? <Text style={S.note}>暂无可查看的公开讨论</Text>
          : result.map(post => <Link key={post.id} push asChild
            href={{ pathname: "/community", params: { companyId, replyTo: post.id } }}>
            <Pressable accessibilityRole="link" accessibilityLabel={categories[post.category] + "，" + post.title}
              onPress={() => beforeOpen()}>
              {({ pressed }) => <View style={[S.item, pressed && S.pressed]}>
                <Text style={S.category}>{categories[post.category]}</Text>
                <Text numberOfLines={2} style={S.title}>{post.title}</Text>
              </View>}
            </Pressable>
          </Link>) : <View style={S.header}>
            <Text accessibilityRole="alert" style={S.note}>
              {result === "denied" ? "当前无权查看讨论" : "讨论暂时无法加载"}
            </Text>
            <SolidButton title="重试加载讨论" variant="secondary" size="sm" onPress={() => setRetry(n => n + 1)} />
          </View>}
      </View>}
    <View style={S.compose}>
      <SolidButton title="发起讨论" variant="secondary" size="sm" onPress={compose} />
    </View>
  </View>
}

const useStyles = themed(colors => StyleSheet.create({
  section: { gap: 0 },
  compose: { alignSelf: "flex-start", marginVertical: 8 },
  link: { minHeight: 44, alignItems: "center", flexDirection: "row", gap: 4 },
  action: { fontSize: 14, lineHeight: 21, color: colors.ink },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  heading: { fontSize: 18, fontWeight: "700", color: colors.ink },
  note: { color: colors.muted, fontSize: 14, lineHeight: 21, paddingVertical: 7 },
  item: { gap: 4, minHeight: 48, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderSoft },
  pressed: { backgroundColor: colors.surfaceHover },
  title: { minWidth: 0, fontSize: 16, fontWeight: "500", lineHeight: 23, color: colors.ink },
  category: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: colors.muted },
}))
