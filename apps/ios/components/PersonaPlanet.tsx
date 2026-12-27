import { memo, useEffect, useId, useMemo, useRef } from "react"
import { AccessibilityInfo, Animated, Easing, Image, Platform, View } from "react-native"
import { SvgXml } from "react-native-svg"
import type { Code } from "@sinan/shared/cbti-atlas"
import { planetSvg, planetUrl } from "@sinan/shared/cbti-planet"

// Keep each illustration in its own image document on the web. Native SVG
// definition names also need to be distinct when the hero appears in the grid.
function NativePlanet({ code, size }: { code: Code; size: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  const xml = useMemo(() => planetSvg(code)
    .replace(/(id="|url\(#)(disk|pit|shade)/g, `$1cbti${id}-$2`)
    .replace(/<stop stop-color/g, '<stop offset="0" stop-color'), [code, id])
  return <SvgXml xml={xml} width={size} height={size} accessible={false} />
}

export const PersonaPlanet = memo(function PersonaPlanet({ code, size }: { code: Code; size: number }) {
  return <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width: size, height: size }}>
    {Platform.OS === "web"
      ? <Image accessible={false} source={{ uri: planetUrl(code) }} resizeMode="contain" style={{ width: size, height: size }} />
      : <NativePlanet code={code} size={size} />}
  </View>
})

export function FloatingPlanet({ code, size }: { code: Code; size: number }) {
  const movement = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const drift = (toValue: number) => Animated.timing(movement, {
      toValue, duration: 4000, easing: Easing.inOut(Easing.sin), isInteraction: false, useNativeDriver: Platform.OS !== "web",
    })
    const animation = Animated.loop(Animated.sequence([drift(1), drift(0)]))
    let live = true
    const update = (reduced: boolean) => {
      if (!live) return
      animation.stop()
      movement.setValue(0)
      if (!reduced) { animation.reset(); animation.start() }
    }
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", update)
    void AccessibilityInfo.isReduceMotionEnabled().then(update).catch(() => {})
    return () => { live = false; subscription?.remove(); animation.stop() }
  }, [movement])
  return <Animated.View style={{ transform: [
    { translateY: movement.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.02] }) },
    { rotate: movement.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-2deg"] }) },
  ] }}>
    <PersonaPlanet code={code} size={size} />
  </Animated.View>
}
