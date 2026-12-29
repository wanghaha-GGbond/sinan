import { useCallback, useEffect, useRef, useState } from "react"
import type { ColleagueMessage, ColleagueRoom, Employment, WorkplaceAction } from "./workplace"

type Transport = {
  read: (id: string, owner: string, before?: string) => Promise<ColleagueRoom>
  send: (id: string, owner: string, data: WorkplaceAction) => Promise<{ done: string; id?: string; blocked?: boolean }>
  uuid: () => string
}

// Mount once per owner + company. Keep proofs, drafts and private conversations
// out of browser storage, query caches and navigation parameters.
export function useWorkplace(id: string, owner: string, api: Transport) {
  const [room, setRoom] = useState<ColleagueRoom>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [role, setRole] = useState<Employment>("current")
  const [proof, setProof] = useState<string>()
  const [text, updateText] = useState("")
  const [quote, updateQuote] = useState<ColleagueMessage>()
  const [blockNotice, setBlockNotice] = useState<{ id: string; blocked: boolean }>()
  const sending = useRef(false)
  const sequence = useRef(0)
  const request = useRef("")
  function edit(value: string) { request.current = ""; updateText(value) }
  function reply(message?: ColleagueMessage) { request.current = ""; updateQuote(message) }
  const refresh = useCallback(async (before?: string, action?: WorkplaceAction) => {
    if (sending.current) return
    const tick = ++sequence.current
    setBusy(true)
    setError("")
    sending.current = !!action
    let submitted = false
    try {
      if (action) {
        const receipt = await api.send(id, owner, action)
        if (tick !== sequence.current) return
        if (receipt.done !== action.action || (action.action === "block" &&
          (receipt.id !== action.id || receipt.blocked !== action.blocked))) throw new Error("未能确认提交，请刷新查看")
        submitted = true
        if (action.action === "block") {
          // Discard every cached page and any active quote before re-reading.
          // The server never exposes author IDs for local filtering.
          setRoom(undefined)
          reply()
          setBlockNotice({ id: action.id, blocked: action.blocked })
        }
        if (action.action === "apply") setProof(undefined)
        if (["leave", "withdraw", "write"].includes(action.action)) { edit(""); reply() }
        if (action.action === "leave" || action.action === "withdraw") setRoom(undefined)
      }
      const data = await api.read(id, owner, before)
      if (tick !== sequence.current) return
      if (!data.pass?.joined) { edit(""); reply(); setBlockNotice(undefined) }
      if (data.pass?.status === "pending" || data.pass?.status === "verified") {
        setRole(data.pass.relationship)
        setProof(undefined)
      }
      setRoom(old => before && data.pass?.joined && old?.pass?.id === data.pass.id
        ? { ...data, messages: [...old.messages, ...data.messages] } : data)
      updateQuote(old => old && !before && !data.messages.some(m => m.id === old.id) ? undefined : old)
    } catch (e) {
      if (tick !== sequence.current) return
      const status = e instanceof Error && "status" in e ? Number(e.status) : 0
      const accessLost = [401, 403, 404, 409].includes(status)
      if (accessLost) { setProof(undefined); edit(""); reply(); setBlockNotice(undefined) }
      if (accessLost || !action || submitted || action.action === "block") setRoom(undefined)
      setError(submitted ? "操作已提交，刷新查看最新状态" : e instanceof Error ? e.message : "请稍后重试")
    } finally {
      if (tick === sequence.current) { sending.current = false; setBusy(false) }
    }
  }, [api, id, owner])
  useEffect(() => {
    void refresh()
    return () => { ++sequence.current }
  }, [refresh])
  function send(data: WorkplaceAction) { void refresh(undefined, data) }
  function publish() {
    if (text.trim().length < 2) return
    request.current ||= api.uuid()
    send({ action: "write", content: text.trim(), parentId: quote?.id, requestId: request.current })
  }
  return { room, busy, error, role, setRole, proof, setProof, text, edit, quote, reply, publish, send, refresh, blockNotice }
}
