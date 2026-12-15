"use client"

import { useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { toQR } from "toqr"
import { WebButton } from "@/components/ui/web-button"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { forumFetch } from "./forum-client"

type Card = { title: string; company: string }

function renderCard(canvas: HTMLCanvasElement, card: Card, url: string) {
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("图片生成失败")
  ctx.fillStyle = "#113b33"
  ctx.fillRect(0, 0, 1080, 900)
  ctx.fillStyle = "#c5f3bd"
  ctx.beginPath()
  ctx.roundRect(64, 54, 74, 74, 19)
  ctx.fill()
  ctx.fillStyle = "#113b33"
  ctx.font = "bold 52px sans-serif"
  ctx.fillText("Z", 84, 110)
  ctx.font = "bold 44px sans-serif"
  ctx.fillStyle = "#f2fff4"
  ctx.fillText("在场", 160, 107)
  ctx.textAlign = "right"
  ctx.font = "32px sans-serif"
  ctx.fillText("公司讨论", 1010, 102)
  ctx.textAlign = "left"
  ctx.fillStyle = "#f5f8ef"
  ctx.beginPath()
  ctx.roundRect(52, 180, 976, 665, 40)
  ctx.fill()
  ctx.fillStyle = "#2e6853"
  ctx.font = "bold 38px sans-serif"
  ctx.fillText(card.company, 110, 279, 860)
  ctx.fillStyle = "#142e24"
  ctx.font = "bold 58px sans-serif"
  let line = "", y = 391
  for (const ch of Array.from(card.title.replace(/\s+/g, " "))) {
    if (ctx.measureText(line + ch).width > 856) {
      if (y >= 550) { line = Array.from(line).slice(0, -2).join("") + "…"; break }
      ctx.fillText(line, 110, y)
      y += 81
      line = ""
    }
    line += ch
  }
  ctx.fillText(line, 110, y)
  ctx.fillStyle = "#2e6853"
  ctx.font = "bold 36px sans-serif"
  ctx.fillText("扫码参与讨论 ↗", 110, 713)
  ctx.font = "28px sans-serif"
  ctx.fillText(new URL(url).host, 110, 764)
  const code = toQR(url), size = Math.sqrt(code.length)
  const unit = Math.floor(206 / (size + 8))
  const offset = Math.floor((206 - size * unit) / 2)
  ctx.fillStyle = "white"
  ctx.fillRect(767, 605, 206, 206)
  ctx.fillStyle = "#113b33"
  code.forEach((cell, i) => {
    if (cell) ctx.fillRect(767 + offset + (i % size) * unit, 605 + offset + Math.floor(i / size) * unit, unit, unit)
  })
}

export function ShareDialog({ postId, close }: { postId: string; close: () => void }) {
  const url = new URL("/community/" + postId, window.location.origin).href
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const [feedback, setFeedback] = useState("")
  const card = useQuery({
    queryKey: ["forum", "share", postId], gcTime: 0, retry: false,
    queryFn: async ({ signal }) => {
      const value = await forumFetch<Card>(`/api/forum/posts/${postId}/share`, { signal })
      if (!value.title || !value.company) throw new Error("无法确认公开状态")
      return value
    },
  })
  const available = card.data && !card.isError && !card.isFetching
  async function copy() {
    try { await navigator.clipboard.writeText(url); setFeedback("链接已复制") }
    catch { setFeedback("请长按下方链接复制") }
  }
  async function save() {
    const fresh = await card.refetch()
    if (fresh.isError || !canvas.current) return
    try {
      const link = document.createElement("a")
      link.href = canvas.current.toDataURL("image/png")
      link.download = "在场-公司讨论.png"
      link.click()
    } catch { setFeedback("无法保存，请复制链接") }
  }
  return <Dialog open onOpenChange={open => { if (!open) close() }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
      <DialogTitle>分享讨论</DialogTitle>
      {card.isError ? <p role="alert">{card.error.message}</p> : card.data ? <>
        <DialogDescription className="sr-only">{card.data.company} · {card.data.title}</DialogDescription>
        <canvas width={1080} height={900} className="w-full rounded-xl" role="img" aria-label={card.data.company + " · " + card.data.title}
          ref={node => {
            canvas.current = node
            if (node && card.data) {
              try { renderCard(node, card.data, url) } catch { setFeedback("图片生成失败，请复制链接") }
            }
          }} />
        <div className="grid grid-cols-2 gap-2">
          <WebButton variant="secondary" disabled={!available} onClick={() => void copy()}>复制链接</WebButton>
          <WebButton disabled={!available} onClick={() => void save()}>保存图片</WebButton>
        </div>
        {feedback && <div role="status" className="text-sm">{feedback}
          <input aria-label="帖子链接" readOnly onFocus={e => e.target.select()} className="mt-2 w-full bg-muted p-2" value={url} />
        </div>}
      </> : <p role="status">正在生成卡片…</p>}
    </DialogContent>
  </Dialog>
}
