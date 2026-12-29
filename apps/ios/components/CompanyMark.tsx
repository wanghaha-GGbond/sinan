import { useCallback, useState } from "react"
import { Image, Text, View, type ImageSourcePropType } from "react-native"
import { companyMarks } from "../lib/companyMarks.generated"
import { useColors } from "./Appearance"

type CompanyMarkProps = { id: string; name: string; shortName?: string | null; size?: number }

export function CompanyMark({ id, name, shortName, size = 28 }: CompanyMarkProps) {
  // Only the registered ID and full name can authorize a local asset.
  const key = id + "/" + name
  const asset = companyMarks.get(key)
  const initial = Array.from(shortName?.trim() || name.trim())[0]
  return <Mark key={key} size={size} source={asset?.load()} tile={asset?.tile} initial={initial} />
}

function Mark({ source, tile, initial, size }: {
  source?: ImageSourcePropType; tile?: "full" | "dark"; initial?: string; size: number
}) {
  const colors = useColors()
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading")
  const ready = state === "ready"
  const loaded = useCallback(() => setState("ready"), [])
  const failed = useCallback(() => setState("failed"), [])
  const markSize = tile === "full" ? size : Math.round(size * 0.8)
  const background = tile === "full" ? "transparent" : tile === "dark" ? "#17243B" : "#FFFFFF"
  return <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), alignItems: "center", justifyContent: "center",
      overflow: "hidden", backgroundColor: ready ? background : colors.primarySoft }}>
    {!ready && <Text maxFontSizeMultiplier={1.3} style={{ color: colors.primaryForeground, fontWeight: "700", fontSize: Math.round(size / 2) }}>
      {initial}
    </Text>}
    {source && state !== "failed" && <Image accessible={false} source={source} resizeMode="contain"
      style={{ position: "absolute", width: markSize, height: markSize, opacity: ready ? 1 : 0 }}
      onLoad={loaded} onError={failed} />}
  </View>
}
