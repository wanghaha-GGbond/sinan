import { useCallback, useRef, useState } from "react"
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native"
import { Bookmark, RefreshCw } from "lucide-react-native"
import { router, useFocusEffect } from "expo-router"
import { followCompany, followedCompanies, getSession, onAccountChange, onExternalSessionChange, SessionChangedError } from "../lib/api"
import { useColors } from "./Appearance"

type FollowState = { owner: string; ids: Set<string> } | "guest" | "failed" | "loading"

// One authenticated read for the page, never one per card. Forget private
// state on blur and ignore receipts that arrive after a change of account.
export function useDirectoryBookmarks() {
  const revision = useRef(0)
  const [signedIn, setSignedIn] = useState(false)
  const [retry, setRetry] = useState(0)
  const [state, setState] = useState<FollowState>("loading")
  useFocusEffect(useCallback(() => {
    async function load() {
      const current = ++revision.current
      setState("loading")
      try {
        const user = await getSession()
        if (current !== revision.current) return
        setSignedIn(Boolean(user))
        if (!user) return setState("guest")
        const result = await followedCompanies(user.id)
        if (current === revision.current) setState({ owner: user.id, ids: new Set(result.companyIds) })
      } catch {
        if (current === revision.current) setState("failed")
      }
    }
    const stop = onAccountChange(load)
    const external = onExternalSessionChange(load)
    void load()
    return () => {
      revision.current++
      stop()
      setSignedIn(false)
      external()
      setState("loading")
    }
  }, [retry]))

  async function toggle(id: string) {
    if (state === "loading") return
    if (state === "guest") return router.push({ pathname: "/login", params: { next: "/search" } })
    if (state === "failed") return setRetry(n => n + 1)
    const current = revision.current
    try {
      const result = await followCompany(id, !state.ids.has(id), state.owner)
      if (current !== revision.current) return
      setState(prev => {
        if (typeof prev === "string" || prev.owner !== state.owner) return prev
        const ids = new Set(prev.ids)
        if (result.following) ids.add(id)
        else ids.delete(id)
        return { owner: prev.owner, ids }
      })
    } catch (error) {
      if (current !== revision.current) return
      if (error instanceof SessionChangedError) return setRetry(n => n + 1)
      throw error
    }
  }
  return { state, signedIn, toggle }
}

export type Bookmarks = ReturnType<typeof useDirectoryBookmarks>

export function DirectoryBookmark({ id, name, bookmarks }: { id: string; name: string; bookmarks: Bookmarks }) {
  const colors = useColors()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const lock = useRef(false)
  const { state, toggle } = bookmarks
  const active = typeof state === "object" && state.ids.has(id)
  const retry = state === "failed"
  const label = retry ? "重试加载关注列表，" : active ? "取消关注" : "关注"
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={label + name} aria-pressed={active}
      disabled={busy || state === "loading"} accessibilityState={{ selected: active, busy }}
      style={({ pressed }) => [styles.button, pressed && { opacity: 0.55 }]}
      onPress={async () => {
        if (lock.current) return
        lock.current = true
        setFailed(false)
        setBusy(true)
        try { await toggle(id) }
        catch { setFailed(true) }
        finally { lock.current = false; setBusy(false) }
      }}>
      {busy ? <ActivityIndicator color={colors.orbit} /> : retry ? <RefreshCw size={16} color={colors.muted} /> :
        <Bookmark size={20} color={active ? colors.orbit : colors.muted} fill={active ? colors.orbit : "none"} />}
    </Pressable>
    {failed && <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 12 }}>关注未保存，请重试</Text>}
  </>
}

const styles = StyleSheet.create({
  button: { position: "absolute", top: 7, right: 6, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
})
