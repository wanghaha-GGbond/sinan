import { useEffect, useRef, useState } from "react"
import { ActivityIndicator, Pressable, Text, View } from "react-native"
import { Link } from "expo-router"
import { ChevronDown, ChevronRight, Star } from "lucide-react-native"
import type { MyRatingsPage } from "@sinan/shared"
import { ApiError, getMyRatings } from "../lib/api"
import { useColors } from "./Appearance"
import { Action, useDirectoryStyles } from "./DirectoryUI"
import { RatingStarIcon } from "./RatingStars"

type Viewer = { owner: string; onAccountChange: () => void }

export function MyRatings({ active, initial, rememberOffset, restoreOffset, owner, onAccountChange }: Viewer & {
  active: boolean
  initial?: { pages: number; offset: number }
  rememberOffset: (pages: number) => number
  restoreOffset: (y: number) => void
}) {
  const S = useDirectoryStyles()
  const colors = useColors()
  // Keep only the view position during a session check. The parent keys it by account.
  const [pages, setPages] = useState(initial?.pages ?? 0)
  const offset = useRef(initial?.offset ?? 0)
  if (!active) return null
  const open = pages > 0
  const Chevron = open ? ChevronDown : ChevronRight

  return <View>
    <Pressable style={[S.row, { gap: 12, minHeight: 50 }]} accessibilityRole="button" aria-expanded={open} accessibilityState={{ expanded: open }}
      onPress={() => { offset.current = 0; setPages(open ? 0 : 1) }}>
      <Star size={19} fill={colors.inkSoft} color={colors.inkSoft} />
      <Text style={[S.text, { color: colors.ink, flex: 1 }]}>我的打分</Text>
      <Chevron size={17} color={colors.muted} />
    </Pressable>
    {open && <RatingPages owner={owner} onAccountChange={onAccountChange} requested={pages} onMore={() => setPages(pages + 1)}
      onOpen={() => { offset.current = rememberOffset(pages) }}
      onLoaded={() => {
        if (offset.current > 0) restoreOffset(offset.current)
        offset.current = 0
      }} />}
  </View>
}

function RatingPages({ requested, onMore, onOpen, onLoaded, owner, onAccountChange }: Viewer & {
  requested: number; onMore: () => void; onOpen: () => void; onLoaded: () => void
}) {
  const S = useDirectoryStyles()
  const colors = useColors()
  const [page, setPage] = useState<MyRatingsPage & { loaded: number }>()
  const [failed, setFailed] = useState(false)
  const busy = !failed && (page?.loaded ?? 0) < requested && page?.nextCursor !== null

  useEffect(() => {
    if (!busy) return
    let live = true
    getMyRatings(owner, page?.nextCursor ?? undefined).then(data => {
      if (!live) return
      if (data.nextCursor && data.nextCursor === page?.nextCursor) throw new Error("Repeated cursor")
      const combined = [...(page?.ratings ?? []), ...data.ratings]
      setPage({
        ratings: Array.from(new Map(combined.map(row => [row.companyId, row])).values()),
        nextCursor: data.nextCursor,
        loaded: (page?.loaded ?? 0) + 1,
      })
    }).catch(cause => {
      if (!live) return
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 409)) onAccountChange()
      else setFailed(true)
    })
    return () => { live = false }
  }, [busy, page, owner, onAccountChange])

  useEffect(() => {
    if (busy || failed) return
    const frame = requestAnimationFrame(onLoaded)
    return () => cancelAnimationFrame(frame)
  }, [busy, failed, onLoaded])

  return <View style={{ gap: 6, paddingBottom: 10 }}>
    <Text style={S.meta}>仅自己可见。点选公司可修改打分。</Text>
    {page?.ratings.map(item =>
      <Link key={item.companyId} push asChild href={`/company/${item.companyId}/ratings`}>
        <Pressable accessibilityRole="link" onPress={onOpen}>
          {({ pressed }) => <View style={[S.row, { minHeight: 56, opacity: pressed ? 0.65 : 1 }]}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <Text style={[S.emphasis, { flexShrink: 1 }]} numberOfLines={1}>{item.companyName}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                  <RatingStarIcon size={14} fill={Number.isInteger(item.stars) ? 1 : 0.5} />
                  <Text style={[S.action, { fontVariant: ["tabular-nums"] }]}>{item.stars} 星</Text>
                </View>
              </View>
              <Text style={S.meta}>{new Date(item.updatedAt).toLocaleDateString("zh-CN")} 更新</Text>
            </View>
            <ChevronRight size={17} color={colors.muted} />
          </View>}
        </Pressable>
      </Link>)}
    {page?.ratings.length === 0 && <Text style={S.text}>你还没有给公司打过分。</Text>}
    {busy ? <ActivityIndicator color={colors.muted} /> : (failed || page?.nextCursor) &&
      <Action label={failed ? "打分记录加载失败，点击重试" : "更多打分"} onPress={failed ? () => setFailed(false) : onMore} />}
  </View>
}
