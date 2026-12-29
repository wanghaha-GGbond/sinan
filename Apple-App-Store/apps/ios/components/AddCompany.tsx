import { router } from "expo-router"
import { Plus } from "lucide-react-native"
import { Pressable, Text } from "react-native"
import { useColors } from "./Appearance"

export function AddCompany({ initialName }: { initialName: string }) {
  const colors = useColors()
  return <Pressable accessibilityRole="button" accessibilityLabel="添加公司"
    style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", minHeight: 44, gap: 4, opacity: pressed ? 0.58 : 1 })}
    onPress={() => router.push({ pathname: "/add-company", params: { name: initialName.slice(0, 80) } })}>
    <Plus size={14} color={colors.muted} />
    <Text style={{ fontSize: 13, fontWeight: "500", color: colors.muted }}>添加公司</Text>
  </Pressable>
}
