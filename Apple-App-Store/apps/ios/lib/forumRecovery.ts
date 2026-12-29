import { onAccountChange, type categories } from "./api"

export type ForumDraft = { parentReplyId?: string; photo?: string; title: string; category: keyof typeof categories; content: string; requestId?: string }
export type ForumDrafts = Map<string, ForumDraft>
export type ForumTarget = { company: string; post?: string }
export type ForumInterruption = (reason: "expired" | "changed" | "verify", target: ForumTarget) => void
export type RecoveryTarget = ForumTarget & { until: number }

export function draftKey({ company, post }: ForumTarget) {
  return post ? "reply:" + company + ":" + post : "company:" + company
}

// Only the interrupted editor may survive reauthentication. The new route
// receives ordinary company/thread ids, never the draft or its owner's id.
let pending: { owner: string; source: string; target: RecoveryTarget; draft: ForumDraft } | undefined
let expiry: ReturnType<typeof setTimeout> | undefined

export function forgetForumDraft() {
  clearTimeout(expiry)
  pending = undefined
}

onAccountChange(owner => {
  if (owner !== pending?.owner) forgetForumDraft()
})

export function pauseForumDraft(owner: string, source: string, target: ForumTarget, draft: ForumDraft) {
  forgetForumDraft()
  const lifetime = 15 * 60_000
  const paused = { ...target, until: Date.now() + lifetime }
  pending = { owner, source, target: paused, draft }
  expiry = setTimeout(forgetForumDraft, lifetime)
  return paused
}

export function recoveryFor(owner: string | undefined, source: string, destination?: ForumTarget) {
  if (!pending) return
  if (pending.target.until <= Date.now() || (owner && owner !== pending.owner)) {
    forgetForumDraft()
    return
  }
  // A cancelled login can return to the original feed. Never reveal text
  // there. A confirmed restore is offered only at the exact destination.
  if (!owner && source === pending.source) return pending.target
  if (destination && draftKey(destination) === draftKey(pending.target)) return pending.target
}

export function takeForumDraft(owner: string, target: RecoveryTarget) {
  if (!pending || pending.target !== target || pending.owner !== owner || target.until <= Date.now()) return
  const result: ForumDrafts = new Map([[draftKey(target), pending.draft]])
  forgetForumDraft()
  return result
}
