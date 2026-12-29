import { Link } from "expo-router"
import { ArrowUpRight, Star, X } from "lucide-react-native"
import { Pressable, Text, TouchableOpacity, View } from "react-native"
import { useColors } from "./Appearance"
import { useDirectoryStyles } from "./DirectoryUI"
import { Glass } from "./Glass"

// The surrounding post is a reading anchor only. Selecting an employer is
// an explicit step and never inferred from the post, location or profile.
export function FeedRating({ dismiss, beforeOpen }: { dismiss: () => void; beforeOpen: () => void }) {
  const S = useDirectoryStyles(), c = useColors()
  return <View testID="feed-rating" style={[S.card, { marginVertical: 12, paddingTop: 5, gap: 5 }]}>
    <Glass kind="board" />
    <View style={[S.row, { marginRight: -10 }]}>
      <Text accessibilityRole="header" style={[S.name, { flex: 1 }]}>你觉得自己的公司怎么样？</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="关闭评分邀请" onPress={dismiss}
        style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.55 : 1 })}>
        <X size={17} color={c.muted} accessible={false} />
      </Pressable>
    </View>
    <Text style={[S.text, { fontSize: 14, lineHeight: 21 }]}>薪酬、成长、加班体验，匿名说说你的感受。在职和离职都能评。</Text>
    <Link push asChild href={{ pathname: "/search", params: { intent: "rate" } }}>
      <TouchableOpacity onPress={beforeOpen} accessibilityRole="link" accessibilityLabel="给我的公司打分" activeOpacity={0.65}
        style={{ ...S.row, marginTop: 8, flexWrap: "wrap", minHeight: 44 }}>
        <View aria-hidden style={{ flexDirection: "row", gap: 3 }}>
          {[0, 1, 2, 3, 4].map(i => <Star key={i} size={16} color={c.gold} strokeWidth={1.6} accessible={false} />)}
        </View>
        <View style={[S.row, { backgroundColor: c.primary, minHeight: 44, justifyContent: "center", borderRadius: 22, paddingHorizontal: 14, gap: 4 }]}>
          <Text style={[S.action, S.selectedText]}>给我的公司打分</Text>
          <ArrowUpRight color={c.onPrimary} size={16} accessible={false} />
        </View>
      </TouchableOpacity>
    </Link>
  </View>
}
