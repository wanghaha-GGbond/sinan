"use client"

import { useState } from "react"
import { Copy } from "lucide-react"

// Editorial examples only. Never hand them to the composer, ratings or CBTI model.
const examples = [
  ["节奏", "说是周五交，周三突然问能不能今天就给。上个月碰上两次。"],
  ["协作", "我们组不太开会。写一页文档，大家直接在旁边吵。"],
  ["休假", "上次休了五天，群里没一个人找我。挺好，回来也没欠一堆活。"],
]

export function WorkStyleInvite({ companyId }: { companyId: string }) {
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState("")
  async function copy() {
    // Share just the company, never the visitor's answers, result or current URL.
    const url = new URL("/company/" + encodeURIComponent(companyId) + "#cbti", window.location.origin).href
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setManual("")
    } catch {
      setCopied(false)
      setManual(url)
    }
  }
  return <div className="mt-2 border-t border-border pt-2 text-sm">
    <div className="flex flex-wrap items-start justify-between gap-x-3">
      <button type="button" onClick={copy} className="inline-flex min-h-11 items-center gap-2 font-medium hover:underline">
        <Copy size={15} aria-hidden="true" /><span aria-live="polite">{copied ? "已复制邀请链接" : "复制链接，问问同事"}</span>
      </button>
      <details className="min-w-0 open:w-full">
        <summary className="min-h-11 cursor-pointer content-center text-muted-foreground">怎么写？看示例</summary>
        <p className="text-xs text-muted-foreground">在场编写 · 虚构示例，不是该公司的评价，不计分</p>
        <ul className="space-y-3 py-3">{examples.map(([label, text]) =>
          <li key={label} className="leading-relaxed"><span className="mr-2 text-muted-foreground">{label}</span>{text}</li>)}</ul>
      </details>
    </div>
    {manual && <label className="block">长按复制邀请链接
      <input className="block w-full rounded-lg border border-border p-2 text-base" readOnly value={manual}
        onFocus={event => event.currentTarget.select()} />
    </label>}
  </div>
}
