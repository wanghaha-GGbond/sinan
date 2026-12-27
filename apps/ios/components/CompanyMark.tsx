import { useCallback, useState } from "react"
import { Image, Text, View, type ImageSourcePropType } from "react-native"
import { useColors } from "./Appearance"

// Only the reviewed, small PNGs in company-logo-sources.json. Metro requires
// static asset paths. Neither a matching name alone nor a URL from a post
// authorizes a logo.
const marks = new Map<string, ImageSourcePropType>([
  ["10000000-0000-4000-8000-000000000001/字节跳动", require("../../web/public/company-logos/1-2b523fa8b75d.png")],
  ["10000000-0000-4000-8000-000000000002/腾讯", require("../../web/public/company-logos/2-a4f9bdeedcbc.png")],
  ["10000000-0000-4000-8000-000000000005/拼多多", require("../../web/public/company-logos/5-b4f29e73875c.png")],
  ["10000000-0000-4000-8000-000000000009/华为", require("../../web/public/company-logos/9-f56e1f0616fe.png")],
  ["10000000-0000-4000-8000-000000000013/蚂蚁集团", require("../../web/public/company-logos/13-67e25a97c4c0.png")],
  ["10000000-0000-4000-8000-000000000014/小红书", require("../../web/public/company-logos/14-2912c4df1ab4.png")],
  ["10000000-0000-4000-8000-000000000016/携程集团", require("../../web/public/company-logos/16-caf0c7b4963f.png")],
])

export function CompanyMark({ id, name, size = 28 }: { id: string; name: string; size?: number }) {
  const key = id + "/" + name
  return <Mark key={key} size={size} source={marks.get(key)} initial={Array.from(name.trim())[0]} />
}

function Mark({ source, initial, size }: { source?: ImageSourcePropType; initial?: string; size: number }) {
  const colors = useColors()
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading")
  const ready = state === "ready"
  const loaded = useCallback(() => setState("ready"), [])
  const failed = useCallback(() => setState("failed"), [])
  return <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), alignItems: "center", justifyContent: "center",
      backgroundColor: ready ? "#FFFFFF" : colors.primarySoft }}>
    {!ready && <Text maxFontSizeMultiplier={1.3} style={{ color: colors.primaryForeground, fontWeight: "700", fontSize: Math.round(size / 2) }}>
      {initial}
    </Text>}
    {source && state !== "failed" && <Image accessible={false} source={source} resizeMode="contain"
      style={{ position: "absolute", width: Math.round(size * 0.8), height: Math.round(size * 0.8), opacity: ready ? 1 : 0 }}
      onLoad={loaded} onError={failed} />}
  </View>
}
