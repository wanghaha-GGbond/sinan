"use client"

import Image from "next/image"
import { useEffect, useRef, useState } from "react"
import { ImagePlus, X } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { maxPhotoBytes } from "@sinan/shared"
import { useAuth } from "@/lib/auth-context"
import { forumFetch } from "./forum-client"

type Props = { proof?: boolean; value?: string; change: (s?: string) => void; disabled?: boolean }
export function PhotoPicker({ proof, value, change, disabled }: Props) {
  const [error, setError] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const reader = useRef<FileReader | null>(null)
  useEffect(() => () => reader.current?.abort(), [])
  function pick(file?: File) {
    if (!file) return
    reader.current?.abort()
    change()
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > maxPhotoBytes) {
      setError("请选择 4 MB 以内的 JPG、PNG 或 WebP 图片")
      return
    }
    setError("")
    const next = new FileReader()
    reader.current = next
    next.onload = () => change(String(next.result))
    next.onerror = () => setError("图片无法读取，请重新选择")
    next.readAsDataURL(file)
  }
  return <div>
    {value && <Image unoptimized width={580} height={360} src={value} alt={proof ? "任职证明预览" : "帖子配图预览"}
      className="my-2 max-h-60 w-full rounded-xl bg-muted object-contain" />}
    <input hidden ref={input} type="file" aria-label={proof ? "任职证明" : "帖子配图"} accept="image/jpeg,image/png,image/webp"
      disabled={disabled} onChange={e => { pick(e.target.files?.[0]); e.target.value = "" }} />
    <div className="flex flex-wrap items-center gap-x-4 text-sm">
      <button type="button" disabled={disabled} onClick={() => input.current?.click()}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--orbit-soft)] px-4 font-medium text-[var(--orbit)]">
        <ImagePlus size={17} aria-hidden />{value ? "更换图片" : proof ? "选择证明图片" : "添加图片"}</button>
      {value ? <button type="button" disabled={disabled} className="inline-flex min-h-11 items-center gap-1" onClick={() => change()}>
        <X size={16} aria-hidden />移除图片</button> : <span className="text-xs text-muted-foreground">1 张 · 最大 4 MB</span>}
    </div>
    {value && !proof && <p className="mt-2 text-xs text-muted-foreground">图片将随帖子公开，请遮挡人脸、姓名和工牌。</p>}
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
  </div>
}

export function PostPhoto({ id, moderation = false, onViewed }: { id: string; moderation?: boolean; onViewed?: () => void }) {
  const { user } = useAuth()
  const [full, setFull] = useState(false)
  const [ready, setReady] = useState(moderation)
  const frame = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (ready || !frame.current) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(item => item.isIntersecting)) setReady(true)
    }, { rootMargin: "320px" })
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [ready])
  const photo = useQuery({
    queryKey: ["post-photo", id, user?.id ?? "guest", moderation], enabled: ready, gcTime: 0, retry: false,
    queryFn: ({ signal }) => forumFetch<{ image: string }>("/api/forum/posts/" + id + "/photo" + (moderation ? "?moderation=1" : ""), { signal }),
  })
  return <div ref={frame} className="my-3">
    {photo.isError ? <button type="button" onClick={() => void photo.refetch()} className="min-h-11 text-sm underline">图片不可用，重新加载</button>
      : photo.data ? <button type="button" aria-expanded={full} aria-label={full ? "收起配图" : "展开配图"} className="block w-full overflow-hidden rounded-2xl bg-muted" onClick={() => setFull(!full)}>
        <Image unoptimized onLoad={onViewed} src={photo.data.image} width={960} height={640} alt="帖子配图" className={full ? "h-auto w-full" : "h-auto max-h-72 w-full object-contain"} />
      </button> : <div className="h-36 rounded-2xl bg-muted" aria-label="加载配图" />}
  </div>
}
