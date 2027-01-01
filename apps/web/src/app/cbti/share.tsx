import { useEffect, useRef, useState } from "react"
import { Copy, Download, Share2, X } from "lucide-react"
import { badgeRows, planets, type Code } from "@sinan/shared/src/cbti-atlas"
import { planetUrl } from "@sinan/shared/src/cbti-planet"
import { drawShareBrand, loadShareBrand } from "@/lib/share-brand"

async function draw(canvas: HTMLCanvasElement, code: Code) {
  const art = new Image()
  art.src = planetUrl(code)
  const [logo] = await Promise.all([loadShareBrand(), art.decode()])
  const g = canvas.getContext("2d")
  if (!g) throw Error("canvas")
  g.fillStyle = "#111214"
  g.fillRect(0,0,1080,1350)
  g.fillStyle = "#ffffff"
  g.font = "600 40px sans-serif"
  drawShareBrand(g, logo, 74, 54, 60)
  g.fillText("/  CBTI",270,100)
  g.textAlign = "right"
  g.font = "32px monospace"
  g.fillText("zaichang.space/cbti",1006,105)
  g.drawImage(art,288,84,504,504)
  g.textAlign = "center"
  g.font = "46px monospace"
  g.fillText(code.split("").join(" "),540,593)
  g.font = "600 80px sans-serif"
  g.fillText(planets[code][0],540,700,940)
  const [setup, punchline] = planets[code][1]
  g.fillStyle = "#c4c5c8"
  g.font = "44px sans-serif"
  g.fillText(setup,540,792,940)
  g.fillStyle = "#fff"
  g.font = "600 48px sans-serif"
  g.fillText(punchline,540,861,940)
  g.fillStyle = "#48494b"
  g.fillRect(74,916,932,2)
  badgeRows(code).forEach(([label, value], i) => {
    const y = 987 + i * 73
    g.textAlign = "left"
    g.font = "34px sans-serif"
    g.fillStyle = "#bbb"
    g.fillText(label,74,y)
    g.textAlign = "right"
    g.font = "600 38px sans-serif"
    g.fillStyle = "#fff"
    g.fillText(value,1006,y,710)
  })
  return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob ? resolve(blob) : reject(Error("png")),"image/png"))
}

export function ShareCard({ code, close }: { code: Code; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [card, setCard] = useState<{ url: string; file: File; native: boolean }>()
  const [fallback, setFallback] = useState("")
  const [copied, setCopied] = useState(false)
  const localFile = location.protocol === "file:"
  // Retain the deployment prefix without forwarding company, quiz or invite parameters.
  const invite = localFile ? code : location.origin + location.pathname + "#friend=" + code
  async function copyInvite() {
    try { await navigator.clipboard.writeText(invite); setCopied(true); setFallback("") }
    catch { setFallback(invite) }
  }
  async function inviteFriend() {
    try { await navigator.share({title:"在场 · 工位搭子",text:"我测出了「"+planets[code][0]+"」，看看咱俩怎么搭？",url:invite}) }
    catch (e) { if (!(e instanceof Error && e.name === "AbortError")) setFallback(invite) }
  }
  const [error, setError] = useState("")
  useEffect(()=>{
    const modal = dialog.current!
    modal.showModal()
    let url = ""
    let active = true
    draw(canvas.current!,code).then(blob=>{
      if (!active) return
      url = URL.createObjectURL(blob)
      const file = new File([blob],"CBTI-"+code+".png",{type:"image/png"})
      setCard({ url, file, native: !!navigator.canShare?.({files:[file]}) })
    }).catch(()=>{if(active) setError("卡片生成失败，请关闭后重试")})
    return () => { active=false; modal.close(); if(url) URL.revokeObjectURL(url) }
  },[code])
  async function send() {
    if (!card) return
    try { await navigator.share({files:[card.file]}) }
    catch(e) { if (!(e instanceof Error && e.name==="AbortError")) setError("请先保存图片再分享") }
  }
  return <dialog ref={dialog} className="orb-dialog" onCancel={close} aria-label="分享我的工位人设">
    <div className="orb-row">分享我的工位人设<button aria-label="关闭" onClick={close}><X size={21}/></button></div>
    <canvas ref={canvas} width="1080" height="1350" aria-label={planets[code][0]+" 分享卡片"}/>
    <div className="orb-share-actions">
      <button className="orb-action" onClick={copyInvite}><Copy size={16}/><span aria-live="polite">{copied ? "已复制" : localFile ? "复制人格代码" : "复制对比链接"}</span></button>
      {!localFile && typeof navigator.share === "function" && <button onClick={inviteFriend}>邀请好友 <Share2 size={16}/></button>}
    </div>
    {fallback && <label className="orb-manual">长按复制<input readOnly value={fallback} onFocus={e=>e.currentTarget.select()}/></label>}
    <small>{localFile ? "把四字母代码发给朋友，在好友对比里选择。" : "链接只含人格代码，不带公司和答题记录。"}</small>
    {card && <div className="orb-row">
      <a className="orb-action" href={card.url} download={card.file.name}>保存图片 <Download size={16}/></a>
      {card.native && <button onClick={send}>分享图片 <Share2 size={16}/></button>}
    </div>}
    {error && <p role="alert">{error}</p>}
  </dialog>
}
