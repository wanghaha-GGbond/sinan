import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react"
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { Link, useFocusEffect, useLocalSearchParams, router } from "expo-router"

import { AppFooter } from "../../../components/AppShellBits"
import { CompanyDiscussionPreview } from "../../../components/CompanyDiscussionPreview"
import { CompanyIntelligencePanel } from "../../../components/CompanyIntelligencePanel"
import { MobileReviewCard } from "../../../components/MobileReviewCard"
import { SolidButton } from "../../../components/SolidButton"
import { SolidCard } from "../../../components/SolidCard"
import { SolidTopbar } from "../../../components/SinanPrimitives"
import { getCompany, getCompanyReviews, getSession, onAccountChange, onExternalSessionChange, type CompanyListItem, type CompanyReviewsPage } from "../../../lib/api"
import { companyReviewReading } from "../../../lib/companyReviewReading"
import { companyRecommendation, companyScore } from "../../../lib/company-metrics"
import { themed, useColors } from "../../../components/Appearance"

export default function CompanyScreen() {
  const S = useStyles()
  const colors = useColors()
  const { id } = useLocalSearchParams<{ id: string }>()
  const scroll = useRef<ScrollView>(null)
  const list = useRef<View>(null)
  const reading = useMemo(() => companyReviewReading(id, scroll), [id])
  const [company, setCompany] = useState<CompanyListItem | null>(null)
  const reviewsTop = useRef<number | undefined>(undefined)
  const [reviewsInView, setReviewsInView] = useState(false)
  const [retry, setRetry] = useState(0)
  const [failed, setFailed] = useState(false)

  useFocusEffect(useCallback(() => {
    let active = true
    setFailed(false)
    getCompany(id)
      .then(result => { if (active) setCompany(result) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [id, retry]))

  function showSection(reviews: boolean) {
    reading.stop()
    const position = reviews ? reviewsTop.current : 0
    if (position === undefined) return
    scroll.current?.scrollTo({ y: Math.max(0, position - 12), animated: false })
    setReviewsInView(reviews)
  }

  const active = !failed && company?.id === id ? company : undefined
  return <View style={S.container}>
    <SolidTopbar title="公司详情" back right={
      <View style={S.tools}>
        {active?.reviewStatus === "reviewable" && <Link push asChild href={{ pathname: "/compare", params: { left: id } }}>
          <Pressable accessibilityRole="link" style={S.compare}><Text style={S.compareText}>对比公司</Text></Pressable>
        </Link>}
        <SolidButton title="公司库" size="sm" variant="secondary" onPress={() => router.navigate("/search")} />
      </View>
    } />
    {active && <View style={S.navigation}>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: !reviewsInView }}
        onPress={() => showSection(false)} style={[S.navItem, !reviewsInView && S.selected]}>
        <Text style={[S.navText, !reviewsInView && S.highlight]}>概览</Text>
      </Pressable>
      <Link push asChild href={`/company/${id}/ratings`}>
        <Pressable accessibilityRole="link" style={S.navItem}><Text style={S.navText}>评分</Text></Pressable>
      </Link>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: reviewsInView }}
        onPress={() => showSection(true)} style={[S.navItem, reviewsInView && S.selected]}>
        <Text style={[S.navText, reviewsInView && S.highlight]}>评价</Text>
      </Pressable>
      <Link push asChild href={{ pathname: "/company/[id]/community", params: { id, name: active.shortName || active.name } }}>
        <Pressable accessibilityRole="link" style={S.navItem}><Text style={S.navText}>社区</Text></Pressable>
      </Link>
      <Link push asChild href={{ pathname: "/company/[id]/colleagues", params: { id } }}>
        <Pressable accessibilityRole="link" style={S.navItem}>
          <Text style={S.navText}>同事圈</Text>
        </Pressable>
      </Link>
    </View>}
    <ScrollView ref={scroll} contentContainerStyle={S.content} scrollEventThrottle={16}
      onContentSizeChange={() => {
        // RN Web's onLayout can miss a pure position change when a sibling grows.
        const inner = scroll.current?.getInnerViewNode()
        if (inner) list.current?.measureLayout(inner, (_, y) => {
          reviewsTop.current = y
          reading.list(y)
        })
      }}
      onScroll={event => {
        const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent
        reading.scroll(event.nativeEvent)
        if (reviewsTop.current !== undefined) {
          const threshold = Math.min(reviewsTop.current, contentSize.height - layoutMeasurement.height)
          const inView = contentOffset.y > 0 && contentOffset.y >= threshold - 16
          if (inView !== reviewsInView) setReviewsInView(inView)
        }
      }} onScrollBeginDrag={reading.stop} onTouchMove={reading.stop}
      {...Platform.OS === "web" && { onWheel: reading.stop, onKeyDown: (event: { key: string }) => {
        if (["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", " "].includes(event.key)) reading.stop()
      } }}>
      {failed ? <SolidCard variant="subtle" style={S.card}>
        <Text accessibilityRole="alert" style={S.error}>公司信息暂时无法加载。</Text>
        <SolidButton title="重新加载" variant="secondary" size="sm" onPress={() => setRetry(n => n + 1)} />
      </SolidCard> : !company || company.id !== id ? (
        <ActivityIndicator accessibilityLabel="正在加载公司" style={S.loader} color={colors.muted} />
      ) : <>
        <CompanyIntelligencePanel company={company} />
        <CompanyDiscussionPreview key={"talk:" + company.id} companyId={company.id}
          name={company.shortName || company.name} beforeOpen={reading.openDiscussion} ready={reading.preview} />
        <CompanyReviews key={company.id} company={company} reading={reading} list={list} reviewsTop={reviewsTop} />
        <AppFooter />
      </>}
    </ScrollView>
  </View>
}

// A slow or failed review request must not block the rating and community links.
function CompanyReviews({ company, reading, list, reviewsTop }: {
  reviewsTop: RefObject<number | undefined>
  company: CompanyListItem; reading: ReturnType<typeof companyReviewReading>; list: RefObject<View | null>
}) {
  const S = useStyles()
  const colors = useColors()
  const [page, setPage] = useState<CompanyReviewsPage>()
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading")
  const pending = useRef<symbol | null>(null)

  const load = useCallback(async (previous?: CompanyReviewsPage) => {
    if (previous && pending.current) return
    if (!previous) {
      reading.reset()
      setPage(undefined)
    }
    setStatus("loading")
    const request = Symbol()
    pending.current = request
    let cursor = previous?.nextCursor ?? undefined
    const rows = new Map(previous?.reviews.map(review => [review.id, review]))
    try {
      const returning = !previous && await reading.returning()
      if (pending.current !== request) return
      if (returning) {
        const user = await getSession()
        if (pending.current !== request) return
        reading.start(user?.id ?? null)
      }
      do {
        const batch = await getCompanyReviews(company.id, cursor)
        if (pending.current !== request) return
        if (!returning && !cursor && (batch.reviews.length || batch.nextCursor)) reading.identify(getSession())
        for (const review of batch.reviews) {
          if (!rows.has(review.id)) rows.set(review.id, review)
        }
        cursor = batch.nextCursor ?? undefined
        setPage({ reviews: Array.from(rows.values()), nextCursor: batch.nextCursor })
      } while (reading.next(new Set(rows.keys()), !!cursor))
      setStatus("ready")
    } catch {
      if (pending.current === request) setStatus("failed")
    } finally {
      if (pending.current === request) pending.current = null
    }
  }, [company.id, reading])

  // Author blocks are account-specific. Refresh the server-filtered feed on
  // return, account changes or a block, ignoring any older in-flight page.
  const refresh = useCallback(() => { reading.forget(); void load() }, [reading, load])
  useEffect(() => onAccountChange(reading.forget), [reading])
  useFocusEffect(useCallback(() => {
    void load()
    const unsubscribe = onExternalSessionChange(refresh)
    const account = onAccountChange(refresh)
    return () => {
      account()
      unsubscribe()
      pending.current = null
      reading.reset()
      setPage(undefined)
    }
  }, [load, refresh, reading]))

  const count = company.reviewCount
  const loaded = page?.reviews.length ?? 0
  const more = page?.nextCursor
  const samples = company.ratingSampleCount ?? company.reviewCount ?? 0
  const score = companyScore(company)
  const recommendation = companyRecommendation(company)
  const write = () => router.push({ pathname: "/submit", params: { companyId: company.id } })

  return <View ref={list} collapsable={false} style={S.reviews} onLayout={event => {
    reviewsTop.current = event.nativeEvent.layout.y
    reading.list(event.nativeEvent.layout.y)
  }}>
    <View style={S.sectionHeader}>
      <View style={S.heading}>
        <Text accessibilityRole="header" style={S.sectionTitle}>公开长评价</Text>
        {count != null && count > 0 && count >= loaded && <Text style={S.meta}>共 {count} 条</Text>}
      </View>
      <SolidButton title="写匿名评价" variant="secondary" size="sm" onPress={write} />
    </View>
    {samples > 0 && score !== "—" && <View style={S.summary}>
      <Text style={S.label}>长评价 {score} / 10</Text>
      <Text style={S.meta}>{samples} 份样本</Text>
      {recommendation !== "—" && <Text style={S.meta}>{recommendation} 推荐入职</Text>}
    </View>}
    {page?.reviews.map(review =>
      <View key={review.id} onLayout={event => reading.row(review.id, event.nativeEvent.layout)}>
        <MobileReviewCard review={review} companyId={company.id} showDetailLink={false}
          showDiscussionAction={false} onBlocked={refresh} onSessionChanged={refresh} />
      </View>
    )}
    {page && !loaded && !more && <SolidCard variant="subtle" style={S.card}>
      <Text style={S.label}>{count ? "暂无可查看的长评价" : "还没有公开的长评价"}</Text>
      <Text style={S.meta}>你可以单独打分，也可以写下自己的工作经历。</Text>
    </SolidCard>}
    {page && (more || (loaded > 0 && loaded !== count)) && <Text accessibilityLiveRegion="polite" style={S.progress}>
      {!loaded ? "这一页暂无可见评价" : more ? `已加载 ${loaded} 条` : `当前可见 ${loaded} 条`}
    </Text>}
    {status === "failed" ? <SolidCard variant="subtle" style={S.card}>
      <Text accessibilityRole="alert" style={S.error}>{more ? "更多评价暂时无法加载。" : "长评价暂时无法加载。"}</Text>
      <SolidButton title="重试加载评价" variant="secondary" size="sm" onPress={() => void load(page)} />
    </SolidCard> : status === "loading" ? <ActivityIndicator accessibilityLabel="正在加载评价" color={colors.muted} />
      : more && <SolidButton title="加载更多评价" variant="secondary" onPress={() => void load(page)} />}
  </View>
}

const useStyles = themed(colors => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  tools: { flexDirection: "row", alignItems: "center", gap: 12 },
  compare: { minHeight: 44, justifyContent: "center" },
  compareText: { color: colors.orbit, fontSize: 13, fontWeight: "600" },
  navigation: { width: "100%", maxWidth: 760, alignSelf: "center", flexDirection: "row", paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  navItem: { minHeight: 46, flex: 1, minWidth: 44, alignItems: "center", justifyContent: "center",
    borderBottomWidth: 2, borderBottomColor: "transparent" },
  navText: { fontSize: 14, lineHeight: 21, fontWeight: "500", color: colors.muted },
  selected: { borderBottomColor: colors.orbit },
  highlight: { color: colors.orbit, fontWeight: "600" },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", padding: 16, gap: 13, paddingBottom: 40 },
  loader: { marginTop: 64 },
  card: { padding: 16, gap: 8 },
  error: { color: colors.danger, fontWeight: "700", lineHeight: 21 },
  reviews: { gap: 12 },
  sectionHeader: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  heading: { flexDirection: "row", gap: 8, alignItems: "baseline", flexWrap: "wrap" },
  sectionTitle: { fontSize: 17, fontWeight: "700", color: colors.ink },
  label: { color: colors.ink, fontSize: 14, fontWeight: "700", lineHeight: 21 },
  meta: { fontSize: 13, color: colors.muted, lineHeight: 20 },
  progress: { color: colors.muted, fontSize: 13, lineHeight: 20, textAlign: "center" },
  summary: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 12, rowGap: 4 },
}))
