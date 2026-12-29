import { Link } from "expo-router"
import { BadgeCheck, ChevronDown, ChevronUp, Plus, Star } from "lucide-react-native"
import { Pressable, Text, TouchableOpacity, View } from "react-native"
import { useColors } from "./Appearance"
import { useDirectoryStyles } from "./DirectoryUI"
import { Glass } from "./Glass"

type Props = {
  member: boolean
  includeRating: boolean
  expanded: boolean
  toggle: () => void
  beforeOpen: () => void
}

// Workplace names, proof and membership belong on the private screen. The
// public feed never requests them or assumes the reader works at a nearby post.
export function CommunityWorkplace({ member, expanded, toggle, beforeOpen, includeRating }: Props) {
  const S = useDirectoryStyles(), colors = useColors()
  const heading = includeRating ? "你的公司怎么样？" : "加入同事圈"
  const Chevron = expanded ? ChevronUp : ChevronDown
  const tap = { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 } as const
  const choice = { ...tap, flexGrow: 1, justifyContent: "center", paddingHorizontal: 10, borderRadius: 22 } as const
  return <View testID="community-workplace" style={[S.card, { marginTop: 16, paddingVertical: 5, gap: 0 }]}>
    <Glass kind="board" />
    <Pressable accessibilityRole="button" accessibilityLabel={heading} accessibilityState={{ expanded }}
      aria-expanded={expanded} onPress={toggle} style={({ pressed }) => [S.row, tap, pressed && { opacity: 0.6 }]}>
      <Text style={[S.name, { flex: 1 }]}>{heading}</Text>
      <Chevron size={18} color={colors.muted} accessible={false} />
    </Pressable>
    {expanded && <>
      <Text style={[S.meta, { marginBottom: 12 }]}>{includeRating ? "在职、离职都能打分。认证后可加入同事圈。" : "认证现在或曾经的任职经历，和同事一起聊聊。"}</Text>
      <View style={[S.row, { flexWrap: "wrap" }]}>
        {includeRating && <Link push asChild href={{ pathname: "/search", params: { intent: "rate" } }}>
          <TouchableOpacity activeOpacity={0.65} accessibilityRole="link" accessibilityLabel="给我的公司打分" onPress={beforeOpen}
            style={{ ...choice, backgroundColor: colors.primary }}>
            <Star size={16} fill={colors.onPrimary} color={colors.onPrimary} accessible={false} />
            <Text style={[S.action, S.selectedText]}>给公司打分</Text>
          </TouchableOpacity>
        </Link>}
        <Link push asChild href={{ pathname: "/search", params: { intent: "verify" } }}>
          <TouchableOpacity activeOpacity={0.65} accessibilityRole="link" accessibilityLabel="申请任职认证" onPress={beforeOpen}
            style={{ ...choice, backgroundColor: colors.surface }}>
            <BadgeCheck size={17} color={colors.orbit} accessible={false} />
            <Text style={[S.action, { color: colors.orbit }]}>任职认证</Text>
          </TouchableOpacity>
        </Link>
      </View>
      <View style={[S.row, { flexWrap: "wrap" }]}>
        <Link push asChild href="/add-company">
          <TouchableOpacity activeOpacity={0.65} accessibilityRole="link" accessibilityLabel="补充公司资料" onPress={beforeOpen}
            style={tap}>
            <Plus size={15} color={colors.muted} accessible={false} />
            <Text style={S.meta}>补充公司资料</Text>
          </TouchableOpacity>
        </Link>
        {member && <Link push asChild href="/me/workplaces">
          <TouchableOpacity activeOpacity={0.65} accessibilityRole="link" onPress={beforeOpen} style={tap}>
            <Text style={[S.meta, { color: colors.orbit }]}>我的认证记录</Text>
          </TouchableOpacity>
        </Link>}
      </View>
    </>}
  </View>
}
