import { useCallback, useEffect, useRef, useState } from "react"
import { isComparisonResponse, sameComparison, type ComparisonSelection, type SavedComparison } from "./company-comparison"

type Selection = ComparisonSelection | null
type Transport = (owner: string, desired?: Selection) => Promise<unknown>
type State =
  | { status: "reading" | "failed" | "saving" }
  | { status: "ready"; saved: SavedComparison | null }

// Mount for one authenticated owner. A write with an uncertain outcome must
// be checked with GET, never replayed or reported as a successful change.
export function useSavedComparison(owner: string, current: Selection, request: Transport) {
  const [state, setState] = useState<State>({ status: "reading" })
  const [confirmation, setConfirmation] = useState<Selection>()
  const sequence = useRef(0)
  const writing = useRef(false)

  const send = useCallback(async (desired?: Selection) => {
    if (writing.current) return
    const revision = ++sequence.current
    writing.current = desired !== undefined
    try {
      const response = await request(owner, desired)
      if (revision !== sequence.current) return
      if (!isComparisonResponse(response) || (desired !== undefined && !sameComparison(response.comparison, desired))) {
        throw Error("comparison")
      }
      setState({ status: "ready", saved: response.comparison })
    } catch {
      if (revision === sequence.current) setState({ status: "failed" })
    } finally {
      if (revision === sequence.current) writing.current = false
    }
  }, [request, owner])

  useEffect(() => {
    void send()
    return () => { ++sequence.current }
  }, [send])

  const saved = state.status === "ready" ? state.saved : null
  const matches = !!saved && sameComparison(saved, current)
  const pending = confirmation !== undefined && (confirmation === null || sameComparison(confirmation, current))
  const confirm = confirmation === null ? "确认移除" : "确认替换"

  function change(desired: Selection) {
    if (state.status !== "ready" || writing.current) return
    if (saved && (!pending || !sameComparison(confirmation, desired))) {
      setConfirmation(desired)
      return
    }
    setConfirmation(undefined)
    setState({ status: "saving" })
    void send(desired)
  }
  function retry() {
    setState({ status: "reading" })
    void send()
  }
  function cancel() { setConfirmation(undefined) }

  return {
    status: state.status, saved, matches, pending, confirm, retry, cancel,
    action: matches ? "已保存" : "保存对比",
    save() { change(matches ? null : current) },
    remove() { change(null) },
    accept() { if (pending) change(confirmation) },
  }
}
