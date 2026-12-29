import { useCallback, useRef, useState } from "react"
import { ActivityIndicator, AppState, Platform, Pressable, ScrollView, Text, View } from "react-native"
import { Link, router, useFocusEffect } from "expo-router"
import { myReviewPresentation, type MyReview, type MyReviewPage } from "@sinan/shared"
import { useColors } from "../../components/Appearance"
import { Action, useDirectoryStyles } from "../../components/DirectoryUI"
import { SolidTopbar } from "../../components/SinanPrimitives"
import { ApiError, getMyReviews, getSession, onAccountChange, onExternalSessionChange } from "../../lib/api"
import { createHistoryReturn } from "../../lib/historyReturn"

type List = MyReviewPage & { owner: string; pages: number }
type Position = { owner: string; pages: number; id: string; top: number; expires: number }
const history = createHistoryReturn<Position>()
const web = Platform.OS === "web"

function ReviewCard({ review, beforeOpen }: { review: MyReview; beforeOpen: () => void }) {
  const S = useDirectoryStyles()
  const colors = useColors()
  const { title, summary, label, canOpen, approved } = myReviewPresentation(review)
  const meta = [S.meta, { fontSize: 12, lineHeight: 18 }]
  const content = <>
    <View style={[S.row, { alignItems: "flex-start" }]}>
      <Text style={[S.meta, { flex: 1 }]}>{review.companyName}</Text>
      <Text style={[meta, { backgroundColor: colors.surfaceHover, color: colors.inkSoft, borderRadius: 12,
        overflow: "hidden", paddingHorizontal: 8, paddingVertical: 2 }]}>{label}</Text>
    </View>
    <Text style={S.name}>{title}</Text>
    {!!summary && <Text numberOfLines={2} style={S.text}>{summary}</Text>}
    <View style={[S.row, { justifyContent: "flex-start", flexWrap: "wrap", gap: 6, marginTop: 2 }]}>
      <Text style={meta}>{new Date(review.createdAt).toLocaleDateString("zh-CN")}</Text>
      <Text style={meta}>方向分 {review.score}/10</Text>
      {review.helpful > 0 && <Text style={meta}>有用 {review.helpful}</Text>}
      {canOpen ? <Text style={[meta, { color: colors.primaryForeground, fontWeight: "600", marginLeft: "auto" }]}>查看公开版</Text>
        : approved ? <Text style={meta}>公开版暂不可查看</Text> : null}
    </View>
  </>
  const card = [S.card, { padding: 13, gap: 5 }]
  if (!canOpen) return <View style={card}>{content}</View>
  return <Link push asChild href={{ pathname: "/company/[id]/reviews/[reviewId]", params: { id: review.companyId, reviewId: review.id } }}>
    <Pressable accessibilityRole="link" onPress={beforeOpen}>
      {({ pressed }) => <View style={[card, pressed && { opacity: 0.65 }]}>{content}</View>}
    </Pressable>
  </Link>
}

export default function MyReviewsScreen() {
  const S = useDirectoryStyles()
  const colors = useColors()
  const [list, setList] = useState<List>()
  const [status, setStatus] = useState<"loading" | "guest" | "failed" | "ready">("loading")
  const [more, setMore] = useState<"loading" | "failed">()
  const revision = useRef(0)
  const busy = useRef(false)
  const scroll = useRef<ScrollView>(null)
  const offset = useRef(0)
  const rows = useRef(new Map<string, number>())
  const local = useRef<Position | undefined>(undefined)
  const restore = useRef<Position | undefined>(undefined)

  function remember(id: string) {
    const y = rows.current.get(id)
    if (!list || y === undefined || list.pages > 5) return
    // Keep only an anchor on a public card. Re-fetch every private record on return.
    const position = { owner: list.owner, pages: list.pages, id, top: y - offset.current, expires: Date.now() + 900_000 }
    local.current = position
    if (web) history.save(position)
  }

  function stopRestoring() { restore.current = undefined }

  function restorePosition() {
    const target = restore.current
    if (!target) return
    const y = rows.current.get(target.id)
    if (y === undefined) return
    stopRestoring()
    scroll.current?.scrollTo({ y: Math.max(0, y - target.top), animated: false })
  }

  const clear = useCallback((forget = false) => {
    ++revision.current
    busy.current = false
    rows.current.clear()
    offset.current = 0
    restore.current = undefined
    if (forget) {
      local.current = undefined
      history.clear()
    }
    setList(undefined)
    setMore(undefined)
    setStatus("loading")
  }, [])

  const load = useCallback(async function read(previous?: List, checkingAgain = false) {
    if (previous && (busy.current || !previous.nextCursor)) return
    if (!previous) clear()
    const current = ++revision.current
    busy.current = true
    if (previous) setMore("loading")
    let page = previous
    try {
      if (!page) {
        const user = await getSession()
        if (current !== revision.current) return
        if (!user) {
          clear(true)
          setStatus("guest")
          return
        }
        const saved = web ? history.read() : local.current
        restore.current = saved?.owner === user.id && saved.expires > Date.now() ? saved : undefined
        local.current = undefined
        history.clear()
        page = { owner: user.id, pages: 0, reviews: [], nextCursor: null }
      }
      const rows = new Map(page.reviews.map(review => [review.id, review]))
      do {
        const result = await getMyReviews(page.owner, page.nextCursor ?? undefined)
        if (current !== revision.current) return
        for (const review of result.reviews) rows.set(review.id, review)
        page = { owner: page.owner, pages: page.pages + 1, reviews: [...rows.values()], nextCursor: result.nextCursor }
      } while (page.nextCursor && page.pages < (restore.current?.pages ?? 1))
      if (restore.current && !rows.has(restore.current.id)) restore.current = undefined
      setList(page)
      setStatus("ready")
      setMore(undefined)
    } catch (cause) {
      if (current !== revision.current) return
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 409)) {
        clear(true)
        if (!checkingAgain) return void read(undefined, true)
        setStatus(cause.status === 401 ? "guest" : "failed")
      } else if (page?.pages) {
        setList(page)
        setStatus("ready")
        setMore("failed")
      } else setStatus("failed")
    } finally {
      if (current === revision.current) busy.current = false
    }
  }, [clear])

  useFocusEffect(useCallback(() => {
    void load()
    const changed = () => { clear(true); void load() }
    const external = onExternalSessionChange(changed)
    const account = onAccountChange(owner => {
      if (owner) changed()
      else { clear(true); setStatus("guest") }
    })
    const app = AppState.addEventListener("change", state => {
      if (state === "background") clear()
      if (state === "active") void load()
    })
    return () => {
      app.remove()
      external()
      account()
      clear()
    }
  }, [load, clear]))

  const write = () => router.push("/submit")
  return <View style={S.screen}>
    <SolidTopbar back title="我的长评价" right={list?.reviews.length ? <Action label="写评价" onPress={write} /> : undefined} />
    {status === "loading" ? <ActivityIndicator accessibilityLabel="正在加载我的长评价" color={colors.muted} style={{ marginTop: 48 }} /> :
      <ScrollView ref={scroll} contentContainerStyle={[S.body, { gap: 12 }]} scrollEventThrottle={16}
        onScroll={event => { offset.current = event.nativeEvent.contentOffset.y }}
        onScrollBeginDrag={stopRestoring} onTouchMove={stopRestoring}
        {...web && { onWheel: stopRestoring, onKeyDown: (event: { key: string }) => {
          if (["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", " "].includes(event.key)) stopRestoring()
        } }}>
        {status === "guest" ? <>
          <Text style={S.text}>登录后查看我的长评价</Text>
          <Action active label="登录" onPress={() => router.push({ pathname: "/login", params: { next: "/me/reviews" } })} />
        </> : status === "failed" ? <>
          <Text accessibilityRole="alert" style={S.error}>长评价加载失败，请稍后重试。</Text>
          <Action label="重新加载" onPress={() => void load()} />
        </> : !list?.reviews.length ? <>
          <Text style={S.text}>你还没有提交过长评价。</Text>
          <Action active label="写匿名评价" onPress={write} />
        </> : <>
          {list.reviews.map(review => <View key={review.id} onLayout={event => {
            rows.current.set(review.id, event.nativeEvent.layout.y)
            restorePosition()
          }}>
            <ReviewCard review={review} beforeOpen={() => remember(review.id)} />
          </View>)}
          {more === "failed" && <Text accessibilityRole="alert" style={S.error}>更多评价加载失败，请重试。</Text>}
          {list.nextCursor && <Action label={more === "failed" ? "重试加载更多" : more === "loading" ? "正在加载…" : "加载更多评价"}
            disabled={more === "loading"} onPress={() => void load(list)} />}
        </>}
      </ScrollView>}
  </View>
}
