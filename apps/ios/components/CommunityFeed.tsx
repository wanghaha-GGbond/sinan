import { Fragment, useCallback, useContext, useEffect, useRef, useState } from "react"
import { ActivityIndicator, Keyboard, Platform, Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from "react-native"
import { router, useFocusEffect, useScrollToTop, type Href } from "expo-router"
import { comparisonStarter, type ComparisonKey } from "@sinan/shared/company-comparison"
import { createHistoryReturn } from "../lib/historyReturn"
import { authReturnParams } from "../lib/navigation"
import { TabNavigationGuard, type TabGuard } from "../lib/tabNavigation"
import { SolidTopbar } from "./SinanPrimitives"
import { Action, useDirectoryStyles } from "./DirectoryUI"
import { useColors } from "./Appearance"
import { Bell, LayoutGrid, Menu, RefreshCw, Search, X } from "lucide-react-native"
import { ForumExplore, NewDiscussions, type ExploreHandle } from "./ForumExplore"
import { CompanyOrbit, CommunityShortcuts } from "./CompanyOrbit"
import { FeedRating } from "./FeedRating"
import { CommunityWorkplace } from "./CommunityWorkplace"
import { FollowingCompanies, type FollowFilter } from "./FollowingCompanies"
import { ForumComposer, ForumReceipt, type ForumDrafts, type ForumOutcome } from "./ForumComposer"
import type { ForumChange } from "./ForumSafety"
import { ForumDiscussion, type Discussion } from "./ForumDiscussion"
import {
  draftKey, forgetForumDraft, pauseForumDraft, recoveryFor, takeForumDraft,
  type ForumInterruption, type ForumTarget, type RecoveryTarget,
} from "../lib/forumRecovery"
import { ApiError, categories, SessionChangedError, unblockForumAuthor, onAccountChange, onExternalSessionChange, followedCompanies, followCompany, forumFeed, forumThread, getSession, type ForumPost, type ForumView } from "../lib/api"

const labels = { latest: "最新", useful: "最多赞同", following: "关注", mine: "我的帖子" }
const views: ForumView[] = ["latest", "useful", "following"]

function FollowButton({ id, owner, login, denied }: {
  id: string; owner?: string; login?: () => void; denied: (cause: unknown) => boolean
}) {
  const [value, setValue] = useState<boolean>()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const writing = useRef(false)
  const revision = useRef(0)
  const guest = !!login
  useFocusEffect(useCallback(() => {
    if (!owner) return
    const current = ++revision.current
    setValue(undefined)
    setFailed(false)
    followedCompanies(owner).then(data => { if (current === revision.current) setValue(data.companyIds.includes(id)) })
      .catch(cause => { if (current === revision.current && !denied(cause)) setFailed(true) })
    return () => { revision.current++ }
  }, [owner, id, retry, denied]))
  async function toggle() {
    if (login) return login()
    if (!owner || writing.current) return
    if (value === undefined) { setRetry(n => n + 1); return }
    const current = revision.current
    writing.current = true
    setBusy(true)
    setFailed(false)
    try {
      const result = await followCompany(id, !value, owner)
      if (current === revision.current) setValue(result.following)
    } catch (cause) { if (current === revision.current && !denied(cause)) setFailed(true) }
    finally { writing.current = false; setBusy(false) }
  }
  // A failed PUT can be retried with the same desired state. Only repeat the
  // initial GET when there is no confirmed state to act on.
  const label = !failed ? value ? "已关注" : "关注"
    : value === undefined ? "重试关注状态" : value ? "重试取消关注" : "重试关注"
  return <Action label={label} accessibilityState={{ selected: !!value }}
    disabled={busy || (!guest && !failed && value === undefined)} onPress={toggle} />
}

type FeedReturn = {
  view: ForumView; pages: number; offset: number; writing: boolean
  workplaceExpanded: boolean; ratingDismissed: boolean
  editor?: string; orbitId?: string
  expanded: Map<string, boolean>; anchor?: { id: string; top: number }
}
// A second visit to a company from the feed can itself lead to a profile.
// Keep their return positions independent. Never keep server results here.
const homeReturn = createHistoryReturn<FeedReturn>()
const companyReturn = createHistoryReturn<FeedReturn>()
const categoryReturn = createHistoryReturn<FeedReturn>()
const personalReturn = createHistoryReturn<FeedReturn>()
// The navigation record carries no text or identity. Its ephemeral lifetime
// also bounds the draft reference, including when logout clears the records.
const returningDrafts = new WeakMap<FeedReturn, { owner?: string; drafts: ForumDrafts; filter?: FollowFilter }>()

// The in-app back arrow focuses the previous tab before the browser switches
// history entries. Wait for that switch only when returning from a link.
function waitForBack() {
  return new Promise<void>(resolve => {
    const timer = setTimeout(done, 250)
    function done() {
      clearTimeout(timer)
      window.removeEventListener("popstate", done)
      resolve()
    }
    window.addEventListener("popstate", done)
  })
}

type Gate =
  | { kind: "expired" | "confirm"; target: RecoveryTarget }
  | { kind: "verify"; target: ForumTarget }
  | { kind: "changed"; external?: boolean }
  | { kind: "signIn" }
  | { kind: "gone" }

function currentMember() {
  return getSession().catch(cause => {
    if (cause instanceof ApiError && cause.status === 401) return null
    throw cause
  })
}

type Props = {
  category?: ForumPost["category"]; companyId?: string; name?: string; initialView?: "mine" | "following"; compose?: boolean; topic?: number; ask?: ComparisonKey
  replyTo?: string; replyId?: string; quoting?: boolean; previewCompanyId?: string
}

export function CommunityFeed({ category, companyId, name, initialView, compose, topic, ask, replyTo, replyId, quoting, previewCompanyId }: Props) {
  const S = useDirectoryStyles()
  const colors = useColors()
  const [view, setView] = useState<ForumView>(initialView ?? "latest")
  const [posts, setPosts] = useState<ForumPost[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState<"missing" | "failed">()
  const [moreFailed, setMoreFailed] = useState(false)
  const [user, setUser] = useState<string>()
  const [writing, setWriting] = useState(!!compose)
  const [outcome, setOutcome] = useState<ForumOutcome>()
  const [refresh, setRefresh] = useState(0)
  const [change, setChange] = useState<ForumChange>()
  const [undoBusy, setUndoBusy] = useState(false)
  const [undoError, setUndoError] = useState("")
  const undoLock = useRef(false)
  const reopen = useRef<string | undefined>(undefined)
  const request = useRef(0)
  const paging = useRef(false)
  const seenPages = useRef(new Set<string>())
  const validNext = useCallback((next: string | null, after?: string) =>
    next === null || (typeof next === "string" && !!next.trim() && next !== after && !seenPages.current.has(next)), [])
  const explore = useRef<ExploreHandle>(null)
  // An in-flight submission must never erase the next user's work.
  const [drafts, setDrafts] = useState<ForumDrafts>(() => new Map())
  const currentDrafts = useRef(drafts)
  useEffect(() => { currentDrafts.current = drafts }, [drafts])
  const owner = useRef<string | undefined>(undefined)
  const [checking, setChecking] = useState(true)
  const [discussion, setDiscussion] = useState<Discussion>()
  const personal = view === "following" || view === "mine"
  const filtered = !!initialView || !!replyTo || !!category
  const home = !companyId && !filtered
  const compact = useWindowDimensions().height < 610
  const [menu, setMenu] = useState(false)
  const [workplaceExpanded, setWorkplaceExpanded] = useState(true)
  const [ratingDismissed, setRatingDismissed] = useState(false)
  const inlineRating = home && view === "latest" && posts.length > 0
  // Leave a post between the invitation and the footer on short feeds.
  // Never place it early while the next page can still extend this list.
  const ratingAfter = posts.length >= 4 ? 4 : cursor ? 0 : Math.max(1, posts.length - 1)
  const viewportHeight = useRef(0)
  const contentHeight = useRef(0)
  const pauseFill = useRef(false)
  const following = view === "following" && !companyId && !replyTo
  const [followFilter, setFollowFilter] = useState<FollowFilter>()
  const [initialCompany, setInitialCompany] = useState<string>()

  const source = JSON.stringify([companyId, initialView, replyTo, replyId, previewCompanyId, category])
  const [gate, setGate] = useState<Gate>()
  const [recovering, setRecovering] = useState(false)
  const [verificationError, setVerificationError] = useState(false)
  const [resumed, setResumed] = useState<string>()
  const external = useRef(false)
  const confirming = useRef(false)

  const history = category ? categoryReturn : companyId ? companyReturn : filtered ? personalReturn : homeReturn
  const localReturn = useRef<FeedReturn | undefined>(undefined)
  const leftViaLink = useRef(false)
  const requestedView = useRef<ForumView>(initialView ?? "latest")
  const scroll = useRef<ScrollView>(null)
  useScrollToTop(scroll)
  const guard = useContext(TabNavigationGuard)
  const lastEditor = useRef<string | undefined>(undefined)
  const [returnEditor, setReturnEditor] = useState<string>()
  const movement = useRef(0)
  const reveal = useCallback((node: View | null, editor?: string, margin = 6) => {
    const inner = scroll.current?.getInnerViewNode()
    if (!node || !inner) return
    if (editor) lastEditor.current = editor
    const current = ++movement.current
    node.measureLayout(inner, (_x, y) => {
      if (current !== movement.current) return
      scroll.current?.scrollTo({ y: Math.max(0, y - margin), animated: false })
    })
  }, [])
  const offset = useRef(0)
  const pages = useRef(1)
  const expanded = useRef(new Map<string, boolean>())
  const rows = useRef(new Map<string, number>())
  const listTop = useRef<number | undefined>(undefined)
  const restore = useRef<Pick<FeedReturn, "offset" | "anchor"> | undefined>(undefined)
  const retryPosition = useRef<typeof restore.current>(undefined)

  const erasePrivate = useCallback(() => {
    request.current++
    owner.current = undefined
    currentDrafts.current.clear()
    setChange(undefined)
    setRatingDismissed(false)
    setWorkplaceExpanded(true)
    setUndoError("")
    reopen.current = undefined
    setDrafts(new Map())
    setFollowFilter(undefined)
    setInitialCompany(undefined)
    setChecking(true)
    setUser(undefined)
    setPosts([])
    setDiscussion(undefined)
    setOutcome(undefined)
    setWriting(false)
    setResumed(undefined)
    lastEditor.current = undefined
    setReturnEditor(undefined)
    localReturn.current = undefined
    leftViaLink.current = false
    homeReturn.clear()
    categoryReturn.clear()
    personalReturn.clear()
    companyReturn.clear()
  }, [])

  const denyPrivate = useCallback((cause: unknown) => {
    if (!(cause instanceof ApiError) || (cause.status !== 401 && cause.status !== 409)) return false
    erasePrivate()
    setBusy(false)
    setCursor(null)
    const changed = cause.status === 409 || (cause instanceof SessionChangedError && cause.reason === "changed")
    setGate(changed ? { kind: "changed", external: true } : { kind: "signIn" })
    return true
  }, [erasePrivate])

  useEffect(() => onAccountChange(account => {
    if (!account || (owner.current && owner.current !== account)) {
      erasePrivate()
      setGate(undefined)
    }
  }), [erasePrivate])

  useFocusEffect(useCallback(() => onExternalSessionChange(() => {
    request.current++
    external.current = true
    setChecking(true)
    setGate(undefined)
    setRefresh(n => n + 1)
  }), []))

  useEffect(() => {
    if (gate?.kind !== "expired" && gate?.kind !== "confirm") return
    const timer = setTimeout(() => setGate({ kind: "gone" }), Math.max(0, gate.target.until - Date.now()))
    return () => clearTimeout(timer)
  }, [gate])

  const interrupted: ForumInterruption = (reason, target) => {
    if (!user || user !== owner.current) return
    const draft = drafts.get(draftKey(target))
    setVerificationError(false)
    if (reason === "verify") {
      // A failed identity check is not a logout. Keep every editor hidden
      // until a new check succeeds, without retrying a write automatically.
      setGate({ kind: "verify", target })
      return
    }
    if (reason === "expired" && draft) {
      setGate({ kind: "expired", target: pauseForumDraft(user, source, target, draft) })
    } else {
      forgetForumDraft()
      setGate({ kind: "changed" })
    }
    erasePrivate()
  }

  async function confirmAccount() {
    if (confirming.current || (gate?.kind !== "confirm" && gate?.kind !== "verify")) return
    confirming.current = true
    setRecovering(true)
    setVerificationError(false)
    const revision = request.current
    try {
      const viewer = await currentMember()
      if (revision !== request.current) return
      if (!viewer) {
        if (gate.kind === "verify") interrupted("expired", gate.target)
        else { erasePrivate(); setGate({ kind: "expired", target: gate.target }) }
        return
      }
      if (viewer.id !== user) {
        interrupted("changed", gate.target)
        return
      }
      if (gate.kind === "confirm") {
        const recovered = takeForumDraft(viewer.id, gate.target)
        if (!recovered) { setGate({ kind: "gone" }); return }
        setDrafts(recovered)
        setWriting(!gate.target.post)
        setResumed(gate.target.post)
      }
      if (gate.target.post) expanded.current.set(gate.target.post, true)
      setGate(undefined)
    } catch {
      if (revision === request.current) setVerificationError(true)
    } finally {
      confirming.current = false
      setRecovering(false)
    }
  }

  const beforeOpen = useCallback((id?: string, editor?: string, orbitId?: string) => {
    if (checking) return
    const y = id ? rows.current.get(id) : undefined
    const anchor = id && y !== undefined && listTop.current !== undefined
      ? { id, top: listTop.current + y - offset.current } : undefined
    const position = {
      view, writing, workplaceExpanded, ratingDismissed, anchor, editor, orbitId, offset: offset.current, pages: Math.min(4, pages.current),
      expanded: new Map([...expanded.current].slice(-12)),
    }
    returningDrafts.set(position, { owner: user, filter: following ? followFilter : undefined,
      drafts: drafts.size <= 20 ? drafts : new Map([...drafts].slice(-20)) })
    leftViaLink.current = true
    if (Platform.OS === "web") history.save(position)
    else localReturn.current = position
  }, [checking, view, writing, workplaceExpanded, ratingDismissed, user, history, drafts, following, followFilter])

  // Browser Back may recreate the tab. Reuse the existing account-checked
  // memory handoff; never pass text or identity in navigation parameters.
  useFocusEffect(useCallback(() => {
    if (!guard || !user || checking || gate) return
    const leave: TabGuard = navigate => {
      if (drafts.size) beforeOpen(undefined, lastEditor.current)
      navigate()
    }
    guard.current = leave
    return () => { if (guard.current === leave) guard.current = null }
  }, [guard, user, checking, gate, drafts, beforeOpen]))

  function restoreOffset() {
    const saved = restore.current
    if (!saved || listTop.current === undefined) return
    let y = saved.offset
    if (saved.anchor) {
      const row = rows.current.get(saved.anchor.id)
      if (row === undefined) return
      y = listTop.current + row - saved.anchor.top
    }
    restore.current = undefined
    scroll.current?.scrollTo({ y: Math.max(0, y), animated: false })
  }

  useFocusEffect(useCallback(() => {
    const current = ++request.current
    paging.current = false
    seenPages.current = new Set()
    pauseFill.current = false
    setGate(undefined)
    setVerificationError(false)
    setResumed(undefined)
    setChecking(true)
    setBusy(true)
    setOutcome(undefined)
    setMoreFailed(false)
    setFailed(undefined)
    listTop.current = undefined
    rows.current.clear()
    restore.current = undefined
    retryPosition.current = undefined
    let interrupted = false
    let saved: FeedReturn | undefined
    let editor: string | undefined
    const composeCompany = compose && !initialView && !replyTo ? companyId : undefined
    let denied = false
    const returning = leftViaLink.current || !!history.read()
    const transition = Platform.OS === "web" && returning && !history.read() ? waitForBack() : undefined
    // A browser Back can recreate this screen. Confirm the current viewer
    // before using the prior filter, open discussions or in-memory drafts.
    const session = Promise.all([currentMember(), transition]).then(([viewer]) => {
      if (current !== request.current) return null
      if (external.current && owner.current && owner.current !== viewer?.id) {
        // Another window can change accounts after the write was sent.
        // We cannot infer whether that submission reached the server.
        setGate({ kind: "changed", external: true })
      }
      external.current = false
      const candidate = Platform.OS === "web" ? history.read() : localReturn.current
      const prior = candidate && returningDrafts.get(candidate)
      setReturnEditor(undefined)
      lastEditor.current = undefined
      if (candidate && prior && prior.owner === viewer?.id) {
        saved = candidate
        requestedView.current = saved.view
        setView(saved.view)
        setWorkplaceExpanded(saved.workplaceExpanded)
        setRatingDismissed(saved.ratingDismissed)
        setDrafts(prior.drafts)
        setWriting(saved.writing)
        if (saved.editor && prior.drafts.has(saved.editor)) {
          editor = saved.editor
          setReturnEditor(editor)
        }
      } else if (owner.current !== viewer?.id || returning) {
        if (owner.current !== viewer?.id) {
          setRatingDismissed(false)
          setWorkplaceExpanded(true)
          setChange(undefined)
          setUndoError("")
          reopen.current = undefined
        }
        if (returning) {
          requestedView.current = initialView ?? "latest"
          setView(requestedView.current)
          history.clear()
        }
        setDrafts(new Map())
        setWriting(!!compose)
        setPosts([])
      }
      expanded.current = saved?.expanded ?? new Map()
      if (reopen.current) {
        expanded.current.set(reopen.current, true)
        reopen.current = undefined
      }
      setInitialCompany(saved?.orbitId)
      setFollowFilter(saved ? prior?.filter : undefined)
      localReturn.current = undefined
      leftViaLink.current = false
      owner.current = viewer?.id
      setUser(viewer?.id)
      // Once verified, the private company list may load independently of
      // the discussion feed, including when that feed has no posts.
      if (viewer && requestedView.current === "following" && !companyId && !replyTo) setChecking(false)
      // A verified member can compose without waiting for the full public
      // feed. The same owner and draft checks still run on every retry.
      if (composeCompany && !denied) {
        const paused = recoveryFor(viewer?.id, source, { company: composeCompany })
        if (paused) setGate({ kind: viewer ? "confirm" : "expired", target: paused })
        setChecking(false)
      }
      return viewer
    })
    async function loadFeed() {
      if (replyTo) {
        const detail = await forumThread(replyTo, undefined, replyId)
        if ((previewCompanyId && (detail.post?.companyId !== previewCompanyId || detail.post.status !== "visible")) ||
            (detail.post?.status !== "visible" && !detail.post?.isMine)) {
          throw new ApiError("帖子暂不可见", 404)
        }
        if (detail.post?.id !== replyTo || !Array.isArray(detail.replies) || !Array.isArray(detail.myReplies)) {
          throw new Error("帖子加载失败")
        }
        return { posts: [detail.post], nextCursor: null, detail }
      }
      // Fresh public feeds still load in parallel with the session.
      if (returning || requestedView.current === "mine" || requestedView.current === "following") {
        const viewer = await session
        if (current !== request.current || (!viewer && requestedView.current !== "latest" && requestedView.current !== "useful")) return null
      }
      const sort = requestedView.current
      const first = await forumFeed(companyId, undefined, sort, owner.current, category)
      if (current !== request.current) return null
      if (!Array.isArray(first.posts) || !validNext(first.nextCursor)) throw new Error("社区加载失败")
      const entries = new Map(first.posts.map(item => [item.id, item]))
      let cursor = first.nextCursor
      pages.current = 1
      while (cursor && ((saved && pages.current < saved.pages) || (!entries.size && pages.current < 4))) {
        try {
          const next = await forumFeed(companyId, cursor, sort, owner.current, category)
          if (current !== request.current) return null
          if (!Array.isArray(next.posts) || !validNext(next.nextCursor, cursor)) throw new Error("分页加载失败")
          next.posts.forEach(post => { if (!entries.has(post.id)) entries.set(post.id, post) })
          seenPages.current.add(cursor)
          cursor = next.nextCursor
          pages.current++
        } catch (cause) {
          if (current !== request.current) return null
          if (cause instanceof ApiError && (cause.status === 401 || cause.status === 409)) throw cause
          interrupted = true
          setMoreFailed(true)
          break
        }
      }
      pauseFill.current = !entries.size && !!cursor
      return { posts: Array.from(entries.values()), nextCursor: cursor, detail: undefined }
    }
    Promise.all([session, loadFeed()]).then(([viewer, result]) => {
      if (current !== request.current) return
      const loaded = result?.posts ?? []
      const thread = result?.detail?.post
      const destination = thread?.status === "visible" ? { company: thread.companyId, post: thread.id } : undefined
      const paused = composeCompany ? undefined : recoveryFor(viewer?.id, source, destination)
      if (paused) setGate({ kind: viewer ? "confirm" : "expired", target: paused })
      const target = saved?.anchor
      // A long quote can collapse when the screen is recreated. For a
      // verified editor, let its layout reveal it without replaying stale
      // page coordinates over the editor's own scroll.
      if (editor && (composeCompany || loaded.some(item =>
        draftKey({ company: item.companyId, post: item.id }) === editor))) {
        restore.current = undefined
      } else if (saved && target && !loaded.some(item => item.id === target.id)) {
        restore.current = { offset: saved.offset }
        if (interrupted) retryPosition.current = { offset: saved.offset, anchor: target }
      } else restore.current = saved
      setPosts(loaded)
      setDiscussion(result?.detail)
      setCursor(result?.nextCursor ?? null)
      setChecking(false)
    }).catch(cause => {
      if (current !== request.current) return
      if ((requestedView.current === "following" || requestedView.current === "mine") && denyPrivate(cause)) return
      if (composeCompany && cause instanceof ApiError && [400, 401, 403, 404].includes(cause.status)) {
        denied = true
        setChecking(true)
      }
      setFailed(cause instanceof ApiError && cause.status === 404 ? "missing" : "failed")
      setPosts([])
      setCursor(null)
    }).finally(() => { if (current === request.current) setBusy(false) })
    return () => {
      request.current++
      movement.current++
      setChecking(true)
      setPosts([])
      setDiscussion(undefined)
    }
  }, [category, companyId, compose, refresh, history, initialView, replyTo, replyId, previewCompanyId, source, denyPrivate, validNext]))

  function fillViewport() {
    // Short responses can leave no scrollable distance for the next onScroll.
    if (!checking && !busy && !failed && !moreFailed && !restore.current && !pauseFill.current &&
        viewportHeight.current > 0 && contentHeight.current > 0 && contentHeight.current <= viewportHeight.current + 1) {
      void more()
    }
  }

  async function more() {
    if (!cursor || busy || paging.current || seenPages.current.has(cursor)) return
    const current = request.current
    paging.current = true
    setBusy(true)
    setMoreFailed(false)
    try {
      const known = new Set(posts.map(item => item.id))
      let after: string | null = cursor
      pauseFill.current = false
      // Blocked posts, overlapping pages and live reordering can leave no
      // new items. Advance a bounded number of times, preserving the first
      // uncommitted cursor for a manual retry on slow or broken connections.
      for (let tries = 0; tries < 3 && after; tries++) {
        const data: Awaited<ReturnType<typeof forumFeed>> = await forumFeed(companyId, after, view, owner.current, category)
        if (current !== request.current) return
        if (!Array.isArray(data.posts) || !validNext(data.nextCursor, after)) throw new Error("分页加载失败")
        const added = data.posts.filter(item => {
          if (known.has(item.id)) return false
          known.add(item.id)
          return true
        })
        seenPages.current.add(after)
        pages.current++
        after = data.nextCursor
        setCursor(after)
        const pending = retryPosition.current
        if (pending && added.some(item => item.id === pending.anchor?.id)) {
          restore.current = pending
          retryPosition.current = undefined
        } else if (!after) retryPosition.current = undefined
        if (added.length) {
          setPosts(list => [...list, ...added])
          break
        }
        if (tries === 2 && after) pauseFill.current = true
      }
    } catch (cause) {
      if (current === request.current && !(personal && denyPrivate(cause))) setMoreFailed(true)
    }
    finally {
      if (current === request.current) {
        paging.current = false
        setBusy(false)
      }
    }
  }

  function refreshFeed() {
    // Back/Forward may revisit the same entry more than once. A deliberate
    // refresh or sort change starts a new reading position for this entry.
    if (history.read()) history.clear()
    leftViaLink.current = false
    setChecking(true)
    scroll.current?.scrollTo({ y: 0, animated: false })
    setRefresh(n => n + 1)
  }

  // Filtering is server-side: the same anonymous author may appear in many
  // posts, reply previews or quotes. Do not try to identify them on-device.
  function contentChanged(event: ForumChange) {
    if (owner.current !== event.owner || external.current) return
    request.current++
    setPosts([])
    setDiscussion(undefined)
    setCursor(null)
    setChange(event)
    setUndoError("")
    if (event.replyId) reopen.current = event.postId
    else if (event.kind === "deleted") {
      const post = posts.find(p => p.id === event.postId)
      if (post) drafts.delete(draftKey({ company: post.companyId, post: post.id }))
    }
    refreshFeed()
  }

  async function undoBlock() {
    if (!change || change.kind !== "blocked" || owner.current !== change.owner || undoLock.current) return
    const revision = request.current
    undoLock.current = true
    setUndoBusy(true)
    setUndoError("")
    try {
      await unblockForumAuthor(change.postId, change.owner, change.replyId)
      if (revision === request.current) contentChanged({ ...change, kind: "unblocked" })
    } catch (cause) {
      if (revision === request.current && !denyPrivate(cause)) setUndoError("暂未解除屏蔽，请重试。")
    } finally {
      undoLock.current = false
      setUndoBusy(false)
    }
  }

  function login(write = false, postId?: string, quoteId?: string) {
    const params = new URLSearchParams()
    if (postId || replyTo) {
      params.set("replyTo", postId || replyTo || "")
      if (quoteId) {
        params.set("replyId", quoteId)
        params.set("quote", "1")
      } else if (replyId) params.set("replyId", replyId)
      if (previewCompanyId) params.set("companyId", previewCompanyId)
    }
    else if (companyId) {
      params.set("companyId", companyId)
      params.set("name", name || "")
    }
    if (write) params.set("compose", "1")
    if (write && topic !== undefined) params.set("topic", String(topic))
    if (write && ask && !postId) params.set("ask", ask)
    if (personal && !postId) params.set("feed", view)
    const next = params.toString() ? "/community?" + params : "/"
    beforeOpen(postId)
    router.push({ pathname: "/login", params: authReturnParams(next) })
  }

  function composePost() {
    if (!companyId) { beforeOpen(); return router.push({ pathname: "/search", params: { intent: "post" } }) }
    if (!user) return login(true)
    if (writing) Keyboard.dismiss()
    setOutcome(undefined)
    setWriting(v => !v)
  }

  const notice = change && change.owner === user && !external.current ? change : undefined
  const guestQuestion = !checking && !user && compose && companyId && !filtered && topic === undefined ? comparisonStarter(ask) : undefined
  const signIn = user ? undefined : (postId?: string, quoteId?: string) => login(false, postId, quoteId)
  const title = category ? categories[category] : replyTo ? "帖子讨论" : view === "mine" ? labels.mine : filtered ? "关注的公司动态" : companyId ? name || "公司社区" : "在场"
  if (gate) {
    const action = gate.kind === "expired" || gate.kind === "signIn" ? "重新登录" : gate.kind === "changed" ? "刷新当前账号" :
      gate.kind === "verify" ? "重新核验账号" : gate.kind === "confirm" ? "恢复草稿" : "返回讨论"
    const message = verificationError ? "暂时无法核实登录账号，请检查网络后重试。"
      : gate.kind === "expired" ? "登录已过期，本次内容未提交。"
      : gate.kind === "signIn" ? "登录已过期，请重新登录。"
      : gate.kind === "changed" ? gate.external ? "登录账号已变更。" : "账号已变更，本次内容未提交。"
      : gate.kind === "verify" ? "暂时无法核实账号，本次内容未提交。"
      : gate.kind === "confirm" ? "已确认原账号，草稿尚未发布。"
      : "草稿已过期，本次内容未提交。"
    const detail = gate.kind === "expired" ? "仅保留" + (gate.target.post ? "这条回复" : "这篇帖子") + " 15 分钟。请用原账号登录，换号或退出登录将清除草稿。"
      : gate.kind === "changed" ? "已清除原账号的草稿。请刷新后继续。"
      : gate.kind === "verify" ? "草稿已隐藏。核验成功后可以继续编辑。"
      : gate.kind === "confirm" ? "恢复后请核对内容，再手动提交。" : ""
    function leave() {
      forgetForumDraft()
      setGate(undefined)
      refreshFeed()
    }
    return <View style={S.screen}>
      <SolidTopbar title={title} back={!!companyId || filtered} />
      <ScrollView contentContainerStyle={S.body}>
        <View style={[S.panel, { marginTop: 12 }]}>
          <Text accessibilityRole="alert" style={S.name}>{message}</Text>
          {!!detail && <Text style={S.text}>{detail}</Text>}
          <Action active disabled={recovering} label={recovering ? "正在核验…" : action} onPress={() => {
            if (gate.kind === "signIn") login()
            else if (gate.kind === "expired") login(!gate.target.post, gate.target.post)
            else if (gate.kind === "verify" || gate.kind === "confirm") void confirmAccount()
            else leave()
          }} />
          {(gate.kind === "expired" || gate.kind === "confirm") &&
            <Action label="放弃草稿" disabled={recovering} onPress={leave} />}
        </View>
      </ScrollView>
    </View>
  }
  const tabs = <View accessibilityRole="tablist" style={[S.row, { justifyContent: "flex-start", gap: compact ? 6 : 14 }]}>
    {views.filter(key => !companyId || key !== "following").map(key => {
      const active = view === key
      return <Pressable key={key} accessibilityRole="tab" aria-selected={active} accessibilityState={{ selected: active }}
        style={{ minHeight: 48, minWidth: 44, justifyContent: "center", alignItems: "center", borderBottomWidth: 2, borderBottomColor: active ? colors.orbit : "transparent" }}
        onPress={() => {
          if (active) return
          request.current++
          setBusy(true)
          setPosts([])
          setCursor(null)
          requestedView.current = key
          setView(key)
          refreshFeed()
        }}>
        <Text style={{ fontSize: 14, color: active ? colors.orbit : colors.muted, fontWeight: active ? "600" : "500" }}>{labels[key]}</Text>
      </Pressable>
    })}
  </View>
  function go(href: Href) {
    setMenu(false)
    beforeOpen()
    router.push(href)
  }
  const directory = { pathname: "/community", params: { view: "companies" } } as const
  const icon = { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" } as const
  const tools = <View style={[S.row, { gap: 0, marginLeft: "auto" }]}>
    <Pressable accessibilityRole="button" accessibilityLabel="刷新讨论" disabled={busy || checking}
      style={({ pressed }) => [icon, { opacity: pressed || busy ? 0.5 : 1 }]} onPress={refreshFeed}>
      <RefreshCw size={16} color={colors.muted} />
    </Pressable>
    {home && <Pressable accessibilityRole="link" accessibilityLabel="发现公司社区"
      style={({ pressed }) => [icon, { borderLeftWidth: 1, borderColor: colors.borderSoft, opacity: pressed ? 0.5 : 1 }]}
      onPress={() => go(directory)}><LayoutGrid size={17} color={colors.muted} /></Pressable>}
  </View>
  const sortBar = <View style={[S.row, { gap: 0, paddingLeft: compact ? 12 : 0 }]}>{tabs}{tools}</View>
  const headerActions = home ? <View style={[S.row, { gap: 0, marginRight: -6 }]}>
    <Pressable accessibilityRole="link" accessibilityLabel="搜索公司社区" onPress={() => go(directory)}
      style={({ pressed }) => [icon, pressed && { opacity: 0.5 }]}><Search size={19} color={colors.ink} /></Pressable>
    {user ? <Pressable accessibilityRole="link" accessibilityLabel="消息" style={icon} onPress={() => go("/notifications")}>
      <Bell size={18} color={colors.ink} />
    </Pressable> : <Pressable accessibilityRole="link" accessibilityLabel="登录在场" onPress={() => login()} style={icon}>
      <Text style={{ fontSize: 14, color: colors.ink }}>登录</Text>
    </Pressable>}
    <Action accent label="＋ 发帖" accessibilityLabel="发帖" onPress={composePost} />
    <Pressable accessibilityRole="button" accessibilityLabel="社区菜单" aria-expanded={menu} accessibilityState={{ expanded: menu }}
      onPress={() => setMenu(value => !value)} style={icon}>
      {menu ? <X size={19} color={colors.ink} /> : <Menu size={19} color={colors.ink} />}
    </Pressable>
  </View> : undefined
  return <View style={S.screen}>
    <SolidTopbar title={title} back={!!companyId || filtered} right={home ? headerActions : replyTo ? undefined : companyId
      ? <Action label="给公司打分" onPress={() => { beforeOpen(); router.push(`/company/${companyId}/ratings`) }} />
      : <Action accent label="＋ 发帖" accessibilityLabel="发帖" onPress={composePost} />} />
    {home && menu && <View style={[S.row, { flexWrap: "wrap", padding: 12, backgroundColor: colors.surface }]}>
      <Action label="我的帖子" onPress={() => go({ pathname: "/community", params: { feed: "mine" } })} />
      <Action label="任职认证" onPress={() => go("/me/workplaces")} />
      <Action label="工位人设" onPress={() => go("/cbti")} />
    </View>}
    <ScrollView ref={scroll} scrollEventThrottle={16}
      onLayout={event => { viewportHeight.current = event.nativeEvent.layout.height; fillViewport() }}
      onContentSizeChange={(_, height) => { contentHeight.current = height; fillViewport() }}
      onScrollBeginDrag={() => { movement.current++ }} onScroll={event => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent
      const down = contentOffset.y > offset.current
      offset.current = Math.max(0, contentOffset.y)
      if (down && !checking && !busy && !failed && !moreFailed && !restore.current &&
        contentSize.height - layoutMeasurement.height - offset.current < 480) {
        if (cursor) void more()
        else explore.current?.more()
      }
      // An interrupted return lands at the end of the available pages. Do
      // not move the reader again on retry if they have since scrolled away.
      if (!restore.current && retryPosition.current) {
        const end = Math.max(0, contentSize.height - layoutMeasurement.height)
        if (Math.abs(offset.current - Math.min(end, retryPosition.current.offset)) > 12) retryPosition.current = undefined
      }
    }}
      contentContainerStyle={[S.body, { gap: 10 }, home && !following && { gap: 0, paddingTop: 0 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "none"}
      refreshControl={<RefreshControl refreshing={busy && !posts.length} tintColor={colors.muted} onRefresh={refreshFeed} />}>
      {notice && <View style={[S.panel, { marginVertical: 6, paddingVertical: 6 }]}>
        <View style={[S.row, { flexWrap: "wrap" }]}>
          <Text role="status" accessibilityLiveRegion="polite" style={[S.emphasis, { flex: 1, minWidth: 90 }]}>
            {notice.kind === "blocked" ? "已屏蔽作者" : notice.kind === "unblocked" ? "已解除屏蔽" : notice.replyId ? "已删除回复" : "已删除帖子"}
          </Text>
          {notice.kind === "blocked" && <Action disabled={undoBusy || busy} label={undoBusy ? "处理中…" : "撤销屏蔽"} onPress={undoBlock} />}
          <Pressable accessibilityRole="button" accessibilityLabel="关闭提示" disabled={undoBusy} onPress={() => setChange(undefined)} style={icon}>
            <X color={colors.muted} size={18} accessible={false} />
          </Pressable>
        </View>
        {!!undoError && <Text accessibilityRole="alert" style={S.error}>{undoError}</Text>}
      </View>}
      {companyId ? <>
        <View style={S.row}>
          <Text style={[S.name, { flexShrink: 1 }]}>公司社区</Text>
          <View style={S.row}>
            {!checking && <FollowButton key={user} id={companyId} owner={user} login={signIn} denied={denyPrivate} />}
            <Action accent disabled={checking} label={writing && user ? "收起" : !user && compose ? "登录后发帖" : user && drafts.has(draftKey({ company: companyId })) ? "继续发帖" : "＋ 发帖"} onPress={composePost} />
          </View>
        </View>
        {guestQuestion && <View style={{ gap: 3 }}>
          <Text style={S.meta}>登录后可编辑提问</Text>
          <Text style={S.text}>{guestQuestion.title}</Text>
        </View>}
        {!checking && user && <View style={{ display: writing ? "flex" : "none" }}>
          <ForumComposer key={user} topic={topic} ask={ask} owner={user} interrupted={interrupted} company={companyId} drafts={drafts}
            reveal={reveal} returnEditor={writing ? returnEditor : undefined} published={status => {
              if (external.current || owner.current !== user) return
              setWriting(false)
              setOutcome(status)
            }} />
        </View>}
      </> : !filtered && !following && !checking && <CompanyOrbit posts={posts} beforeOpen={() => beforeOpen()} />}
      {!checking && outcome && <View style={{ gap: 8 }}>
        <ForumReceipt status={outcome} reveal={reveal} />
        <Action label="查看我的帖子" onPress={() => go({ pathname: "/community", params: { feed: "mine" } })} />
      </View>}
      {home && !following ? <View style={[S.row, { marginHorizontal: -16, gap: 0, backgroundColor: colors.surface, borderBottomWidth: 1, borderColor: colors.borderSoft }]}>
        <CommunityShortcuts key={checking ? "loading" : "ready"} posts={checking ? [] : posts} initialCompany={initialCompany} beforeOpen={company => beforeOpen(undefined, undefined, company)}>
          {compact ? sortBar : tabs}
        </CommunityShortcuts>
        {!compact && tools}
      </View> : !filtered ? sortBar : null}
      {following && !checking && user && <FollowingCompanies key={user} owner={user} fromPersonal={filtered} filter={followFilter} reveal={reveal}
        change={setFollowFilter} beforeOpen={() => beforeOpen()} denied={denyPrivate} emptyFeed={!busy && !failed && !posts.length} />}
      {!checking && (!following || !busy || !!posts.length) && <View onLayout={event => { listTop.current = event.nativeEvent.layout.y; restoreOffset() }}>
        {posts.map((item, index) => <Fragment key={[item.companyId, item.id, user].join("/")}>
          <ForumDiscussion owner={user} interrupted={interrupted} recovered={resumed === item.id}
          reveal={reveal} returnEditor={returnEditor}
          item={item} inCompany={!!companyId}
          expanded={expanded.current.get(item.id)} onToggle={open => expanded.current.set(item.id, open)}
          beforeOpen={() => beforeOpen(item.id)} measure={y => { rows.current.set(item.id, y); restoreOffset() }}
          changed={contentChanged} denied={cause => owner.current === user && !external.current && denyPrivate(cause)}
          drafts={drafts} initial={discussion} replyId={replyId} quoting={quoting} login={signIn} update={result => {
            if (external.current || owner.current !== user) return
            setPosts(list => list.map(post => post.id === item.id ? { ...post, ...result } : post))
          }} />
          {inlineRating && !ratingDismissed && index + 1 === ratingAfter &&
            <FeedRating dismiss={() => setRatingDismissed(true)} beforeOpen={() => beforeOpen(item.id)} />}
        </Fragment>)}
      </View>}
      {busy ? <ActivityIndicator accessibilityLabel={replyTo ? "正在加载帖子" : "正在加载讨论"} color={colors.muted} /> : failed === "missing" &&
        notice && notice.kind !== "unblocked" && replyTo === notice.postId ? <Action label="返回社区" onPress={() => router.navigate("/")} />
      : failed ? <View style={{ gap: 12 }}>
        <Text accessibilityRole="alert" style={S.text}>{!replyTo ? "讨论暂时加载失败，请重试。" :
          failed === "missing" ? "帖子已删除或暂不可见。" : "帖子暂时加载失败，请重试。"}</Text>
        <Action label={replyTo ? "重试加载帖子" : "重新加载社区"} onPress={() => setRefresh(n => n+1)} />
      </View> :
        personal && !user ? <View style={S.panel}>
          <Text style={S.name}>{view === "following" ? "关注你感兴趣的公司" : "查看自己发布的帖子"}</Text>
          <Text style={S.text}>{view === "following" ? "登录后，在公司社区点「关注」，有新讨论时就能在这里看到。" : "登录后可以查看自己的发帖和审核状态。"}</Text>
          <Action active label="登录" onPress={() => login()} />
        </View> : cursor ? <Action label={moreFailed ? "加载失败，重试" : "更多讨论"} onPress={more} />
        : !posts.length && !following && !outcome && <View style={S.panel}>
          <Text style={S.text}>{companyId ? "还没有公开讨论，来分享你的工作体验吧。" : category ? "这个话题还没有公开讨论。" : "还没有帖子，去公司社区聊聊吧。"}</Text>
          {!companyId && <Action label="找公司讨论" onPress={() => router.navigate("/search")} />}
        </View>}
      {!filtered && !checking && !busy && !failed && !cursor && !personal &&
        (companyId ? !!posts.length && <Action label="接着逛社区 →" onPress={() => router.navigate("/")} />
          : <>
            <CommunityWorkplace includeRating={!posts.length} member={!!user} expanded={workplaceExpanded} toggle={() => setWorkplaceExpanded(value => !value)}
              beforeOpen={() => beforeOpen()} />
            <ForumExplore ref={explore} beforeOpen={beforeOpen} refresh={refreshFeed} />
          </>)}
    </ScrollView>
    {!filtered && !checking && !failed && !writing && view === "latest" && <NewDiscussions key={refresh}
      first={posts[0]?.id} companyId={companyId} refresh={refreshFeed} />}
  </View>
}
