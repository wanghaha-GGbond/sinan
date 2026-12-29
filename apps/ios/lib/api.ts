import { isComparisonResponse, type ComparisonSelection } from "@sinan/shared/company-comparison"
import { isDiscoveryPage, type DiscoveryPage } from "@sinan/shared/forum-discovery"
import { isComparisonChoices } from "@sinan/shared/company-comparison"
import * as SecureStore from "expo-secure-store"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { Platform } from "react-native"
import { clearHistoryReturns } from "./historyReturn"
import {
  isAuthApiResponse,
  isFollowReceipt,
  isForumFollows,
  isForumBadge,
  isForumInbox,
  isForumReadReceipt,
  isRegistrationCodeReceipt,
  registrationRetryAfter,
  isMyRatingsPage,
  isMyReviewPage,
  isCompanyRatingResult,
  confirmsRating,
  type EmployeeRating,
  type CompanyRatingResult as RatingResult,
  type MyRatingsPage,
  type MyReviewPage,
  isCompanyDetailApiResponse,
  isCompanySearchApiResponse,
  isDeleteAccountApiResponse,
  isResearchDetailApiResponse,
  isResearchListApiResponse,
  isReviewDetailApiResponse,
  isReviewListApiResponse,
  isReviewMutationApiResponse,
  isReviewUsefulApiResponse,
  reviewReportOutcome,
  type ReportReasonId,
  type ApiUser,
  type AuthApiResponse,
  type CompanyApiItem,
  type ResearchListItem as SharedResearchListItem,
  type ResearchReport as SharedResearchReport,
  type ReviewApiItem,
} from "@sinan/shared"

export type SessionUser = ApiUser
export type CompanyListItem = CompanyApiItem
export type ReviewListItem = ReviewApiItem
export type ResearchListItem = SharedResearchListItem
export type ResearchReport = SharedResearchReport

const API_URL = (
  process.env.EXPO_PUBLIC_API_URL?.trim() ||
  (process.env.NODE_ENV === "production" ? "https://sinanapp.cn" : "http://localhost:3000")
).replace(/\/$/, "")
const TOKEN_KEY = "sinan.auth.token"
const FINGERPRINT_KEY = "sinan.reporter.fingerprint"

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number, readonly retryAfter?: number) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}

async function getToken() {
  return Platform.OS === "web"
    ? AsyncStorage.getItem(TOKEN_KEY)
    : SecureStore.getItemAsync(TOKEN_KEY)
}

async function setToken(token: string) {
  clearHistoryReturns()
  if (Platform.OS === "web") await AsyncStorage.setItem(TOKEN_KEY, token)
  else await SecureStore.setItemAsync(TOKEN_KEY, token)
}

// Invalidate in-flight sign-ins on logout, a newer attempt or an external
// account switch. Serialize Keychain mutations so a pending write cannot
// resurrect a signed-out account.
let sessionRevision = 0
let mutation = Promise.resolve()
function withCredentials<T>(run: () => Promise<T>): Promise<T> {
  const result = mutation.then(run)
  mutation = result.then(() => {}, () => {})
  return result
}

const accountListeners = new Set<(owner: string | null) => void>()
const externalListeners = new Set<() => void>()

function storageChanged(event: StorageEvent) {
  if (event.key !== null && event.key !== TOKEN_KEY) return
  if (event.storageArea && event.storageArea !== window.localStorage) return
  sessionRevision++
  clearHistoryReturns()
  if (event.newValue === null) accountListeners.forEach(listener => listener(null))
  // Another window changed credentials. Recheck the session without passing
  // a token through UI props or trusting an identity from local storage.
  externalListeners.forEach(listener => listener())
}

function subscribe<T>(listeners: Set<T>, listener: T) {
  const web = Platform.OS === "web" && typeof window !== "undefined"
  if (web && !accountListeners.size && !externalListeners.size) window.addEventListener("storage", storageChanged)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (web && !accountListeners.size && !externalListeners.size) window.removeEventListener("storage", storageChanged)
  }
}

export function onAccountChange(listener: (owner: string | null) => void) {
  return subscribe(accountListeners, listener)
}

export function onExternalSessionChange(listener: () => void) {
  return subscribe(externalListeners, listener)
}

export function onSignOut(listener: () => void) {
  return onAccountChange(owner => { if (owner === null) listener() })
}

async function deleteToken() {
  if (Platform.OS === "web") await AsyncStorage.removeItem(TOKEN_KEY)
  else await SecureStore.deleteItemAsync(TOKEN_KEY)
  clearHistoryReturns()
  accountListeners.forEach(listener => listener(null))
}

async function getFingerprint() {
  const existing = Platform.OS === "web"
    ? await AsyncStorage.getItem(FINGERPRINT_KEY)
    : await SecureStore.getItemAsync(FINGERPRINT_KEY)
  if (existing) return existing
  const bytes = new Uint8Array(16)
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    // This is only a deduplication hint, never an authentication factor. The
    // server still applies IP limits and stores only a keyed digest.
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }
  const fingerprint = `ios-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`
  if (Platform.OS === "web") await AsyncStorage.setItem(FINGERPRINT_KEY, fingerprint)
  else await SecureStore.setItemAsync(FINGERPRINT_KEY, fingerprint)
  return fingerprint
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  validate?: (value: unknown, status: number) => value is T,
  sessionToken?: string | null,
): Promise<T> {
  const token = sessionToken === undefined ? await getToken() : sessionToken
  const fingerprint = !token && path.endsWith("/reports") ? await getFingerprint() : null
  const controller = !init.signal ? new AbortController() : null
  const writing = !!init.method && init.method !== "GET"
  const timer = controller ? setTimeout(() => controller.abort(), writing ? 30000 : 15000) : undefined
  try {
    const response = await fetch(`${API_URL}${path}`, {
      credentials: "omit", // The app uses its own bearer session, including in Expo web.
      ...init,
      signal: init.signal ?? controller?.signal,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Sinan-Client": "ios",
        ...(fingerprint ? { "X-Sinan-Fingerprint": fingerprint } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      const message = typeof data?.error === "string" ? data.error : ""
      if (response.status === 401 && sessionToken !== undefined && path !== "/api/auth/login" && path !== "/api/auth/register") {
        throw new SessionChangedError(token === await getToken() ? "expired" : "changed")
      }
      if (response.status === 429) {
        const retry = path === "/api/auth/register-code" ? registrationRetryAfter(response.headers.get("Retry-After")) : undefined
        throw new ApiError("操作频繁，请稍后再试", 429, retry)
      }
      if (response.status >= 500 && !/[一-鿿]/.test(message)) throw new ApiError("服务暂时不可用，请稍后重试", response.status)
      if (path === "/api/auth/login" && /credentials/i.test(message)) throw new ApiError("账号或密码不正确，请重新输入", response.status)
      throw new ApiError(message || `请求失败 (${response.status})`, response.status)
    }
    if (!data || (validate && !validate(data, response.status))) throw new ApiError("服务响应格式错误", 502)
    return data as T
  } catch (error) {
    if (controller?.signal.aborted) throw new ApiError(writing ? "请求超时，请先确认是否已保存" : "请求超时，请稍后重试", 408)
    if (error instanceof ApiError || init.signal?.aborted) throw error
    throw new ApiError("网络连接失败，请检查网络后重试", 0)
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

async function authenticate(path: "/api/auth/login" | "/api/auth/register", input: object, signal?: AbortSignal) {
  const revision = ++sessionRevision
  const result = await request<AuthApiResponse>(path, {
    method: "POST", body: JSON.stringify(input),
  }, isAuthApiResponse, null)
  const { user, token } = result
  if (!user?.id.trim() || !token || /\s/.test(token) || "error" in result) {
    throw new ApiError("服务端未返回有效 iOS 会话", 502)
  }
  return withCredentials(async () => {
    if (signal?.aborted || revision !== sessionRevision) throw new SessionChangedError("changed")
    await setToken(token)
    if (signal?.aborted || revision !== sessionRevision) {
      if (await getToken() === token) await deleteToken()
      throw new SessionChangedError("changed")
    }
    accountListeners.forEach(listener => listener(user.id))
    return user
  })
}

export function login(input: { email?: string; phone?: string; password: string }, signal?: AbortSignal) {
  return authenticate("/api/auth/login", input, signal)
}

export function requestPasswordReset(email: string) {
  return request<{ message: string }>("/api/auth/forgot-password", {
    method: "POST", body: JSON.stringify({ email }),
  }, (value): value is { message: string } => !!value && typeof value === "object"
    && "message" in value && typeof value.message === "string" && !!value.message.trim())
}

export type RegistrationConfig = { emailDeliveryAvailable: boolean; inviteRequired: boolean }

export function registrationConfig() {
  return request<RegistrationConfig>("/api/config/register", {}, (data): data is RegistrationConfig =>
    !!data && typeof data === "object"
    && "emailDeliveryAvailable" in data && typeof data.emailDeliveryAvailable === "boolean"
    && "inviteRequired" in data && typeof data.inviteRequired === "boolean")
}

export function getMyRatings(owner: string, cursor?: string) {
  return privateRead<MyRatingsPage>("/api/me/ratings" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""), owner, isMyRatingsPage)
}

export async function getMyReviews(owner: string, cursor?: string) {
  const path = "/api/me/reviews" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : "")
  const page = await privateRead<MyReviewPage>(path, owner, isMyReviewPage)
  if (cursor && page.nextCursor === cursor) throw new ApiError("评价分页暂不可用，请重试", 502)
  return page
}

export async function requestRegistrationCode(email: string, inviteCode?: string) {
  return request("/api/auth/register-code", {
    method: "POST", body: JSON.stringify({ email, inviteCode }),
  }, isRegistrationCodeReceipt)
}

export function register(input: { email: string; verificationCode: string; password: string; inviteCode?: string }, signal?: AbortSignal) {
  return authenticate("/api/auth/register", input, signal)
}

export function getSession() {
  return readSession()
}

async function readSession(token?: string | null) {
  try {
    const result = await request<AuthApiResponse>("/api/auth/me", {}, isAuthApiResponse, token)
    return result.user
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 401) return null
    throw cause
  }
}

export async function logout() {
  sessionRevision++
  await withCredentials(deleteToken)
}

export function getWebUrl(path: string) {
  return `${API_URL}${path.startsWith("/") ? path : `/${path}`}`
}

export async function deleteAccount(owner: string) {
  const token = await verifiedToken(owner)
  await request(
    "/api/me/account",
    { method: "DELETE", headers: { "X-Sinan-Form-Owner": encodeURIComponent(owner) }, body: JSON.stringify({ confirmation: "DELETE" }) },
    isDeleteAccountApiResponse,
    token,
  )
  // A different account may have signed in while the request was in flight.
  await withCredentials(async () => {
    if (token === await getToken()) {
      sessionRevision++
      await deleteToken()
    }
  })
}

export async function searchCompanies(query = "") {
  const params = new URLSearchParams()
  if (query.trim()) params.set("q", query.trim())
  const result = await request(`/api/companies/search?${params}`, {}, isCompanySearchApiResponse)
  return result.companies
}

export async function getCompany(companyId: string, view?: "compare") {
  const suffix = view === "compare" ? "?view=compare" : ""
  const result = await request(`/api/companies/${encodeURIComponent(companyId)}${suffix}`, {}, isCompanyDetailApiResponse)
  return result.company
}

export async function searchComparisonCompanies(query: string) {
  const params = new URLSearchParams({ picker: "1" })
  if (query.trim()) params.set("q", query.trim())
  const result = await request(`/api/companies/search?${params}`, {}, isComparisonChoices)
  return result.companies.filter(item => item.reviewStatus === undefined || item.reviewStatus === "reviewable")
}

// Bind each response object to the exact session that read it. Weak keys
// keep credentials out of serializable data, navigation params and storage.
// No additional identity lookup is needed per visible card.
const reviewReaders = new WeakMap<ReviewListItem, string | null>()

async function reviewWrite<T>(review: ReviewListItem, write: (token: string | null) => Promise<T>): Promise<T> {
  const token = reviewReaders.get(review)
  if (token === undefined || token !== await getToken()) throw new SessionChangedError("changed")
  return inSession(token, () => write(token))
}

async function inSession<T>(token: string | null, action: () => Promise<T>): Promise<T> {
  const result = await action().catch(async error => {
    if (token !== await getToken()) throw new SessionChangedError("changed")
    throw error
  })
  if (token !== await getToken()) throw new SessionChangedError("changed")
  return result
}

export type CompanyReviewsPage = { reviews: ReviewListItem[]; nextCursor: string | null }

export async function getCompanyReviews(companyId: string, cursor?: string): Promise<CompanyReviewsPage> {
  const query = cursor ? "?cursor=" + encodeURIComponent(cursor) : ""
  const token = await getToken()
  const result = await request(`/api/companies/${encodeURIComponent(companyId)}/reviews${query}`, {}, isReviewListApiResponse, token)
  if (token !== await getToken()) throw new SessionChangedError("changed")
  // Use the server cursor: only the server knows the reader's visible rows.
  const nextCursor = "nextCursor" in result ? result.nextCursor : null
  if (nextCursor !== null && (typeof nextCursor !== "string" || !nextCursor.trim() || nextCursor === cursor)) {
    throw new ApiError("评价分页信息无效", 502)
  }
  const reviews = result.reviews.filter(review => review.companyId === companyId)
  for (const item of reviews) reviewReaders.set(item, token)
  return { reviews, nextCursor }
}

export async function getReview(reviewId: string) {
  const token = await getToken()
  const result = await request(
    `/api/reviews/${encodeURIComponent(reviewId)}`, {}, isReviewDetailApiResponse, token,
  )
  if (result.review.id !== reviewId) throw new ApiError("评价不匹配", 502)
  if (token !== await getToken()) throw new SessionChangedError("changed")
  reviewReaders.set(result.review, token)
  return result.review
}

export async function setReviewUseful(review: ReviewListItem, useful: boolean) {
  return reviewWrite(review, async token => {
    const data = await request(
      `/api/reviews/${encodeURIComponent(review.id)}/useful`,
      { method: "POST", body: JSON.stringify({ useful }) }, isReviewUsefulApiResponse, token,
    )
    if (data.isUsefulByCurrentUser !== useful) throw new ApiError("未能确认标记结果", 502)
    return data
  })
}

export async function submitReviewReport(input: {
  review: ReviewListItem
  reason: ReportReasonId
  note: string
}) {
  const { review, reason } = input
  await reviewWrite(review, token => request(
    `/api/reviews/${encodeURIComponent(review.id)}/reports`, {
      method: "POST",
      body: JSON.stringify({ reason, note: input.note.trim() || undefined }),
    }, (value, status): value is object =>
      reviewReportOutcome(value, status, { reviewId: review.id, reason, anonymous: !token }) !== null, token,
  ))
}

export async function blockReviewAuthor(review: ReviewListItem) {
  return reviewWrite(review, token => request(
    `/api/reviews/${encodeURIComponent(review.id)}/block-author`,
    { method: "POST" }, (data): data is { blocked: true } => !!data && typeof data === "object"
      && !("error" in data) && "blocked" in data && data.blocked === true, token,
  ))
}

export async function unblockReviewAuthor(reviewId: string) {
  return request<{ blocked: false; removed: boolean }>(
    `/api/reviews/${encodeURIComponent(reviewId)}/block-author`,
    { method: "DELETE" },
  )
}

export async function getResearchReports() {
  return request("/api/research", {}, isResearchListApiResponse)
}

export async function getResearchReport(slug: string) {
  return request(`/api/research/${encodeURIComponent(slug)}`, {}, isResearchDetailApiResponse)
}

export class SessionChangedError extends ApiError {
  constructor(readonly reason: "expired" | "changed") {
    super(reason === "expired" ? "登录已过期，本次内容未提交。" : "登录账号已变更，本次内容未提交。请重新确认账号。", 401)
  }
}

export class SessionVerificationError extends ApiError {
  constructor(status: number) {
    super("暂时无法核实登录账号，本次内容未提交。请检查网络后重试。", status)
  }
}

async function verifiedToken(owner: string) {
  // Verify and send with the same bearer, even if another tab changes accounts.
  try {
    const token = await getToken()
    const session = await request("/api/auth/me", {}, isAuthApiResponse, token)
    if (token !== await getToken()) throw new SessionChangedError("changed")
    if (!session.user) throw new SessionChangedError("expired")
    if (session.user.id !== owner) throw new SessionChangedError("changed")
    return token
  } catch (cause) {
    if (cause instanceof SessionChangedError) throw cause
    throw new SessionVerificationError(cause instanceof ApiError ? cause.status : 0)
  }
}

export async function submitReview(input: {
  companyId: string
  authorRole: string
  title: string
  content: string
  directionScore: number
  jobTitle: string
  city?: string
  employmentStatus?: string
  recommendToJoin?: boolean
  questionnaire?: Record<string, unknown>
  ratingDimensions: Partial<{
    pay_worth: number
    growth: number
    leader: number
    overtime_truth: number
    promise_delivery: number
  }>
}, owner: string) {
  const token = await verifiedToken(owner)
  return inSession(token, () => request(
    "/api/reviews",
    { method: "POST", headers: { "X-Sinan-Form-Owner": encodeURIComponent(owner) }, body: JSON.stringify(input) },
    isReviewMutationApiResponse,
    token,
  ))
}

export type CompanyPreview = Pick<CompanyListItem, "id" | "name" | "shortName" | "industry" | "city" | "employeeStars" | "ratingCount" | "description" | "cbti" | "cbtiProgress">
export type DirectoryPage = { total: number; companies: CompanyPreview[]; cities: string[]; nextPage: number | null }
type Leader = Pick<CompanyPreview, "id" | "name" | "industry" | "city" | "cbti" | "cbtiProgress"> & { fullName?: string; score: number; reviewCount: number }
export type Leaderboard = Record<"year" | "month", { label: string; leaders: Leader[] }>
export function getLeaderboard() {
  return request<Leaderboard>("/api/companies/leaderboard")
}
export function getDirectory(q: string, page: number, sort: string, city: string, rated = false) {
  const params = new URLSearchParams({ q, page: String(page), sort, city })
  if (rated) params.set("rated", "1")
  return request<DirectoryPage>("/api/companies/search?" + params)
}

export type CompanySubmission = { registeredName: string; city: string; industry: string }

export async function submitCompany(input: CompanySubmission, owner: string) {
  const token = await verifiedToken(owner)
  type Receipt = { company: { id: string; registeredName: string; reviewStatus: "pending_review" } }
  const confirmsSubmission = (data: unknown, status: number): data is Receipt => {
    const company = (data as Partial<Receipt> | null)?.company
    return status === 201 && typeof company?.id === "string" && !!company.id &&
      company.registeredName === input.registeredName && company.reviewStatus === "pending_review"
  }
  return inSession(token, () => request("/api/companies/community-submissions",
    { method: "POST", body: JSON.stringify(input) }, confirmsSubmission, token))
}

export type { EmployeeRating, RatingResult }
// The company overview needs only aggregate scores. Only the editor may request
// personal answers, with the very same bearer used for its session lookup.
export function companyRating(id: string, token: string | null = null) {
  return request("/api/companies/" + encodeURIComponent(id) + "/ratings", {}, isCompanyRatingResult, token)
}

export async function loadRatingForViewer(id: string) {
  const token = await getToken()
  return inSession(token, async () => {
    const [user, result] = await Promise.all([readSession(token), companyRating(id, token)])
    return { user, result }
  })
}

export async function saveCompanyRating(id: string, rating: EmployeeRating, owner: string) {
  const token = await verifiedToken(owner)
  const result = await inSession(token, () => request<unknown>("/api/companies/" + encodeURIComponent(id) + "/ratings",
    { method: "PUT", headers: { "X-Sinan-Form-Owner": encodeURIComponent(owner) }, body: JSON.stringify(rating) }, undefined, token))
  if (!confirmsRating(result, rating)) throw new ApiError("未能确认打分结果，请先核对我的打分。", 502)
  return result
}

export const categories = { question: "提问", experience: "工作体验", interview: "面试交流", career: "职业发展" }
export type ForumPost = {
  latestReply?: string
  hasPhoto?: boolean
  id: string; companyId: string; companyName: string; title: string; content: string
  authorLabel: string; usefulCount: number; replyCount: number; createdAt: string
  category: keyof typeof categories; status: string; isUseful: boolean; isMine: boolean
}
export type ForumReply = Pick<ForumPost, "id" | "authorLabel" | "content" | "status" | "isMine"> & {
  isPostAuthor: boolean
  parent?: { id: string; excerpt: string; isPostAuthor: boolean } | null
}

export type ForumView = "latest" | "useful" | "following" | "mine"

export type CompanyDiscussion = Pick<ForumPost, "id" | "title" | "category">

export async function companyDiscussions(companyId: string, signal: AbortSignal) {
  const params = new URLSearchParams({ preview: "company", companyId })
  const response = await request<{ posts: unknown }>("/api/forum/posts?" + params, { signal })
  if (!Array.isArray(response.posts)) throw new ApiError("讨论预览格式错误", 502)
  const titles = new Map<string, CompanyDiscussion>()
  for (const post of response.posts) {
    // The preview is already public and scoped by the server. Do not keep a
    // body or an identity, even if an older server sends the full post shape.
    if (!post || typeof post.id !== "string" || !post.id.trim() ||
        typeof post.title !== "string" || !post.title.trim() ||
        typeof post.category !== "string" || !Object.hasOwn(categories, post.category)) {
      throw new ApiError("讨论预览格式错误", 502)
    }
    if (("status" in post && post.status !== "visible") ||
        ("companyId" in post && post.companyId !== companyId) || titles.has(post.id)) continue
    titles.set(post.id, { id: post.id, category: post.category, title: post.title.trim() })
    if (titles.size === 3) break
  }
  return Array.from(titles.values())
}

// Private reads are bound to the account that opened the screen. The server
// checks the header against the authenticated user, never as a credential.
async function privateRead<T>(path: string, owner?: string, validate?: (value: unknown) => value is T) {
  if (!owner) throw new SessionChangedError("expired")
  const token = await getToken()
  const headers = { "X-Sinan-Form-Owner": encodeURIComponent(owner) }
  return inSession(token, () => request<T>(path, { headers }, validate, token))
}

export function forumExplore(after: string, signal: AbortSignal) {
  return request<DiscoveryPage>("/api/forum/explore" + (after ? "?after=" + encodeURIComponent(after) : ""), { signal }, isDiscoveryPage)
}
export function forumHead(companyId: string | undefined, signal: AbortSignal) {
  const params = new URLSearchParams({ preview: "latest" })
  if (companyId) params.set("companyId", companyId)
  return request<{ id: string | null }>("/api/forum/posts?" + params, { signal })
}
// Share only the public permalink after an anonymous visibility check. Never
// include the current route (it can hold private filters or a reply target).
export async function publicPostLink(id: string) {
  const path = encodeURIComponent(id)
  const card = await request<{ title: string; company: string }>("/api/forum/posts/" + path + "/share", {}, undefined, null)
  if (!card?.title?.trim() || !card.company?.trim()) throw new ApiError("帖子暂不可分享", 404)
  return getWebUrl("/community/" + path)
}

export function forumFeed(companyId?: string, cursor?: string, view: ForumView = "latest", owner?: string, category?: ForumPost["category"]) {
  const params = new URLSearchParams()
  if (companyId) params.set("companyId", companyId)
  if (cursor) params.set("cursor", cursor)
  if (category) params.set("category", category)
  const personal = view === "following" || view === "mine"
  params.set(personal ? "feed" : "sort", view)
  const path = "/api/forum/posts?" + params
  type Page = { posts: ForumPost[]; nextCursor: string | null }
  return personal ? privateRead<Page>(path, owner) : request<Page>(path)
}
export function forumThread(id: string, cursor?: string, replyId?: string) {
  const query = new URLSearchParams()
  if (cursor) query.set("cursor", cursor)
  if (replyId) query.set("replyId", replyId)
  const suffix = query.toString()
  return request<{ post: ForumPost; replies: ForumReply[]; myReplies: ForumReply[]; nextCursor: string | null; focusedReply?: ForumReply | null }>(
    "/api/forum/posts/" + encodeURIComponent(id) + (suffix ? "?" + suffix : ""))
}
async function forumMutation<T = unknown>(path: string, method: "POST" | "DELETE" | "PUT", body: object,
  owner: string, validate?: (data: unknown, status: number) => data is T) {
  const token = await verifiedToken(owner)
  return inSession(token, () => request<T>("/api/forum/" + path, {
    method, body: JSON.stringify(body), headers: { "X-Sinan-Form-Owner": encodeURIComponent(owner) },
  }, validate, token))
}

export function forumWrite(path: "posts" | `posts/${string}/replies`, input: Record<string, string>, owner: string) {
  return forumMutation(path + (input.photo ? "?photo=1" : ""), "POST", input, owner)
}

export function votePost(id: string, useful: boolean, owner: string) {
  return forumMutation("posts/" + encodeURIComponent(id) + "/useful", "PUT", { useful }, owner,
    (data): data is { isUseful: boolean; usefulCount: number } => !!data && typeof data === "object"
      && !("error" in data) && "isUseful" in data && data.isUseful === useful
      && "usefulCount" in data && typeof data.usefulCount === "number" && Number.isSafeInteger(data.usefulCount) && data.usefulCount >= 0)
}

function confirms<K extends string, V extends boolean>(key: K, value: V) {
  return (data: unknown, status: number): data is Record<K, V> =>
    (status === 200 || status === 201) && !!data && typeof data === "object" && !("error" in data)
    && Object.prototype.hasOwnProperty.call(data, key) && (data as Record<string, unknown>)[key] === value
}

export function reportForum(postId: string, reason: "privacy" | "attack" | "spam" | "other", owner: string, replyId?: string) {
  return forumMutation("posts/" + encodeURIComponent(postId) + "/report", "POST", { reason, replyId }, owner, confirms("received", true))
}

export function blockForumAuthor(postId: string, owner: string, replyId?: string) {
  return forumMutation("posts/" + encodeURIComponent(postId) + "/block-author", "POST", { replyId }, owner, confirms("blocked", true))
}

export function unblockForumAuthor(postId: string, owner: string, replyId?: string) {
  return forumMutation("posts/" + encodeURIComponent(postId) + "/block-author", "DELETE", { replyId }, owner, confirms("blocked", false))
}

export function deleteForumContent(postId: string, owner: string, replyId?: string) {
  return forumMutation("posts/" + encodeURIComponent(postId), "DELETE", { replyId }, owner, confirms("deleted", true))
}
export function followedCompanies(owner: string, includeCompanies = false) {
  return privateRead("/api/forum/follows" + (includeCompanies ? "?include=companies" : ""), owner, isForumFollows)
}
export async function followCompany(companyId: string, following: boolean, owner: string) {
  const token = await verifiedToken(owner)
  return inSession(token, async () => {
    const result = await request<unknown>("/api/forum/follows", {
      method: "PUT", headers: { "X-Sinan-Form-Owner": encodeURIComponent(owner) },
      body: JSON.stringify({ companyId, following }),
    }, undefined, token)
    if (!isFollowReceipt(result, companyId, following)) throw new ApiError("关注状态未确认", 502)
    return result
  })
}

export { feedbackLabels, type ForumNotice, type ForumInbox } from "@sinan/shared"

const inboxPath = "/api/forum/notifications"
// Reading a notice must never block navigation indefinitely on a poor connection.
async function inboxRequest<T>(owner: string, suffix: string, init: RequestInit, validate: (value: unknown) => value is T) {
  const token = await getToken()
  const headers = { "X-Sinan-Form-Owner": encodeURIComponent(owner) }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), init.method === "PATCH" ? 6000 : 10000)
  try {
    return await inSession(token, () => request<T>(inboxPath + suffix, { ...init, headers, signal: controller.signal }, validate, token))
  } catch (error) {
    if (controller.signal.aborted) throw new ApiError("消息请求超时，请重试", 408)
    throw error
  } finally { clearTimeout(timer) }
}

export function forumInbox(owner: string, cursor?: string) {
  return inboxRequest(owner, cursor ? "?cursor=" + encodeURIComponent(cursor) : "", {}, isForumInbox)
}
export async function forumUnreadCount(owner: string) {
  const { unreadCount } = await inboxRequest(owner, "?count=1", {}, isForumBadge)
  return unreadCount
}
export function markForumRead(owner: string, id?: string) {
  return inboxRequest(owner, "", {
    method: "PATCH", body: JSON.stringify(id === undefined ? { all: true } : { id }),
  }, (data): data is { ok: true } => isForumReadReceipt(data, id))
}

export async function forumPhoto(id: string) {
  const token = await getToken()
  return inSession(token, () => request<{ image: string }>("/api/forum/posts/" + encodeURIComponent(id) + "/photo", {}, undefined, token))
}

export function myWorkplaces(owner: string) {
  return privateRead<{ workplaces: import("@sinan/shared").WorkPass[] }>("/api/workplaces", owner)
}
export function readColleagues(id: string, owner: string, before?: string) {
  return privateRead<import("@sinan/shared").ColleagueRoom>("/api/workplaces/" + encodeURIComponent(id) +
    (before ? "?before=" + encodeURIComponent(before) : ""), owner)
}
export async function writeColleagues(id: string, owner: string, data: import("@sinan/shared").WorkplaceAction) {
  const token = await verifiedToken(owner)
  return inSession(token, () => request<{ done: string }>("/api/workplaces/" + encodeURIComponent(id),
    { method: "POST", headers: { "X-Sinan-Form-Owner": encodeURIComponent(owner) }, body: JSON.stringify(data) }, undefined, token))
}

export async function getComparisonMember() {
  const token = await getToken()
  if (!token) return null
  return inSession(token, () => readSession(token))
}

export async function savedComparisonRequest(owner: string, desired?: ComparisonSelection | null) {
  const path = "/api/me/comparison"
  if (desired === undefined) return privateRead(path, owner, isComparisonResponse)
  const token = await verifiedToken(owner)
  return inSession(token, () => request(path, {
    method: desired === null ? "DELETE" : "PUT",
    headers: { "X-Sinan-Form-Owner": encodeURIComponent(owner) },
    body: desired === null ? undefined : JSON.stringify(desired),
  }, isComparisonResponse, token))
}

type CompanyPromise = {
  id: string
  promiseCategory: string
  promiseDate: string
  promiseText: string
  outcomeStatus: "kept" | "partial" | "broken"
  outcomeText: string
}

// The public endpoint returns moderated text only. Never use the viewer's
// bearer token for this read, or carry through evidence or author metadata.
export async function getCompanyPromises(companyId: string, signal: AbortSignal): Promise<CompanyPromise[]> {
  const result = await request<{ records?: unknown }>(
    "/api/promise-records?companyId=" + encodeURIComponent(companyId), { signal }, undefined, null,
  )
  if (!Array.isArray(result.records)) throw new ApiError("承诺记录暂时无法加载", 502)
  return result.records.map(item => {
    if (!item || item.companyId !== companyId || typeof item.id !== "string" ||
      typeof item.promiseCategory !== "string" || typeof item.promiseText !== "string" ||
      typeof item.promiseDate !== "string" || typeof item.outcomeText !== "string" ||
      !["kept", "partial", "broken"].includes(item.outcomeStatus)) throw new ApiError("承诺记录格式错误", 502)
    const { id, promiseCategory, promiseDate, promiseText, outcomeStatus, outcomeText } = item
    return { id, promiseCategory, promiseDate, promiseText, outcomeStatus, outcomeText }
  })
}
