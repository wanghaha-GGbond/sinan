import { useCallback, useState } from "react"
import { Link, useFocusEffect } from "expo-router"
import { Pressable, StyleSheet, Text, View } from "react-native"
import { Bookmark, BookmarkCheck, ChevronRight } from "lucide-react-native"
import { comparisonCaption, comparisonPath, comparisonSelection, type ComparisonActionsProps, type ComparisonSelection } from "@sinan/shared/company-comparison"
import { useSavedComparison } from "@sinan/shared/use-saved-comparison"
import { getComparisonMember, onAccountChange, onExternalSessionChange, savedComparisonRequest } from "../lib/api"
import { authReturnParams } from "../lib/navigation"
import { themed, useColors } from "./Appearance"

type Member = { status: "loading" | "anonymous" | "member" | "failed"; owner?: string }

export function useComparisonMember() {
  const [member, setMember] = useState<Member>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => {
    setMember({ status: "loading" })
    setAttempt(previous => previous + 1)
  }, [])
  useFocusEffect(useCallback(() => {
    let live = true
    const changed = () => { live = false; retry() }
    const unsubscribe = onAccountChange(changed)
    const external = onExternalSessionChange(changed)
    getComparisonMember().then(user => {
      if (live) setMember(user ? { status: "member", owner: user.id } : { status: "anonymous" })
    }).catch(() => { if (live) setMember({ status: "failed" }) })
    return () => {
      live = false
      unsubscribe()
      external()
      setMember({ status: "loading" })
    }
  }, [attempt, retry]))
  return { ...member, retry }
}

type MemberProps = Pick<ComparisonActionsProps, "onOpen"> & { owner: string; current: ComparisonSelection | null }

function MemberActions({ owner, current, onOpen }: MemberProps) {
  const S = useStyles()
  const colors = useColors()
  const state = useSavedComparison(owner, current, savedComparisonRequest)
  const { saved, matches, status } = state
  if (status === "failed") return <Pressable accessibilityRole="button" style={S.action} onPress={state.retry}>
    <Text style={S.link}>未能确认已保存的对比，重试</Text>
  </Pressable>
  if (status !== "ready") return <Text accessibilityLiveRegion="polite" style={S.note}>
    {status === "saving" ? "正在保存更改…" : "正在读取已存对比…"}
  </Text>
  if (state.pending && saved) return <View style={S.confirm}>
    <Text accessibilityLiveRegion="polite" style={S.title}>
      {state.confirm === "确认移除" ? "从账号中移除这组对比？" : "每个账号保留一组，替换已保存的对比？"}
    </Text>
    <Text style={S.note}>{comparisonCaption(saved)}</Text>
    <View style={S.row}>
      <Pressable accessibilityRole="button" style={S.action} onPress={state.cancel}><Text style={S.note}>取消</Text></Pressable>
      <Pressable accessibilityRole="button" style={S.action} onPress={state.accept}><Text style={S.link}>{state.confirm}</Text></Pressable>
    </View>
  </View>
  if (!current && !saved) return null

  const Mark = matches ? BookmarkCheck : Bookmark
  return <View style={S.row}>
    {saved && !matches && <Pressable accessibilityRole="button" style={[S.action, S.grow]}
      accessibilityLabel={"继续对比，" + comparisonCaption(saved)}
      onPress={() => onOpen({ left: saved.left, right: saved.right, focus: saved.focus })}>
      <Text style={S.title}>继续对比</Text>
      <Text numberOfLines={2} style={[S.note, S.grow]}>{comparisonCaption(saved, current)}</Text>
      <ChevronRight size={14} color={colors.muted} accessible={false} />
    </Pressable>}
    {current ? <Pressable accessibilityRole="button" accessibilityLabel={matches ? "已保存，移除这组对比" : "保存对比"}
      accessibilityState={{ selected: matches }} aria-pressed={matches} style={S.action} onPress={state.save}>
      <Mark size={16} color={colors.orbit} accessible={false} />
      <Text style={S.link}>{state.action}</Text>
    </Pressable> : saved && <Pressable accessibilityRole="button" onPress={state.remove} style={S.action}>
      <Text style={S.note}>移除</Text>
    </Pressable>}
  </View>
}

export function ComparisonActions({ member, ...props }: ComparisonActionsProps & { member: ReturnType<typeof useComparisonMember> }) {
  const S = useStyles()
  const colors = useColors()
  if (member.status === "loading") return null
  if (member.status === "failed") return <Pressable accessibilityRole="button" style={S.action} onPress={member.retry}>
    <Text style={S.link}>重新核验账号</Text>
  </Pressable>
  const current = comparisonSelection(props)
  if (member.owner) return <MemberActions key={member.owner} owner={member.owner} current={current} onOpen={props.onOpen} />
  if (!current) return null
  return <Link push asChild href={{ pathname: "/login", params: authReturnParams(comparisonPath(current)) }}>
    <Pressable accessibilityRole="link" style={S.action}>
      <Bookmark size={16} color={colors.orbit} accessible={false} />
      <Text style={S.link}>登录后保存对比</Text>
    </Pressable>
  </Link>
}

const useStyles = themed(c => StyleSheet.create({
  row: { flexDirection: "row", gap: 12, alignItems: "center", justifyContent: "flex-end", marginVertical: -6 },
  action: { flexDirection: "row", alignSelf: "flex-end", alignItems: "center", justifyContent: "center", gap: 5, minHeight: 44, minWidth: 44 },
  grow: { flex: 1, minWidth: 0 },
  title: { fontSize: 13, lineHeight: 20, color: c.ink, fontWeight: "600" },
  note: { fontSize: 12, lineHeight: 18, color: c.muted },
  link: { fontSize: 13, lineHeight: 20, color: c.orbit, fontWeight: "600" },
  confirm: { borderRadius: 14, padding: 12, gap: 4, backgroundColor: c.surfaceMuted },
}))
