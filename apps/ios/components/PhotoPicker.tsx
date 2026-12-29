import { useEffect, useRef, useState } from "react"
import { Image, Platform, Pressable, Text, View } from "react-native"
import { launchImageLibraryAsync } from "expo-image-picker"
import { maxPhotoBytes } from "@sinan/shared"
import { Action, useDirectoryStyles } from "./DirectoryUI"
import { forumPhoto } from "../lib/api"

type Props = { proof?: boolean; value?: string; change: (s?: string) => void; disabled?: boolean; onReadingChange?: (reading: boolean) => void }

export function PhotoPicker({ proof, value, change, disabled, onReadingChange }: Props) {
  const S = useDirectoryStyles()
  const [error, setError] = useState("")
  const [expanded, setExpanded] = useState(false)
  const [reading, setReading] = useState(false)
  const generation = useRef(0)
  useEffect(() => () => { generation.current++ }, [])
  async function select() {
    if (disabled || reading) return
    const active = ++generation.current
    setError("")
    setReading(true)
    onReadingChange?.(true)
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.8, selectionLimit: 1 })
      if (result.canceled) return
      const asset = result.assets[0]
      if (Platform.OS === "web" && asset.uri.startsWith("blob:")) URL.revokeObjectURL(asset.uri)
      if (active !== generation.current) return
      const data = asset.base64
      // Native pickers may convert an HEIC selection to JPEG. Use the
      // encoded bytes instead of the original file's extension.
      const mime = data?.startsWith("/9j/") ? "jpeg" : data?.startsWith("iVBORw0") ? "png" : data?.startsWith("UklGR") ? "webp" : ""
      const bytes = data ? data.length * 3 / 4 - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0) : 0
      if (!mime || !data || bytes > maxPhotoBytes) {
        change()
        setError("请选择 4 MB 以内的 JPG、PNG 或 WebP 图片")
        return
      }
      if (asset.width * asset.height > 24_000_000) {
        change()
        setError("图片分辨率过高，请缩小到 2400 万像素以内")
        return
      }
      setExpanded(false)
      change("data:image/" + mime + ";base64," + data)
    } catch {
      if (active === generation.current) setError("图片读取失败，请检查相册权限或重试")
    } finally {
      if (active === generation.current) {
        setReading(false)
        onReadingChange?.(false)
      }
    }
  }
  return <View style={{ gap: 8 }}>
    {value && <Pressable accessibilityRole="button" accessibilityLabel={expanded ? "收起预览" : "放大预览"}
      accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}>
      <Image source={{ uri: value }} accessibilityLabel={proof ? "任职证明预览" : "帖子配图预览"} resizeMode="contain"
        style={{ width: "100%", height: expanded ? 400 : 172, borderRadius: 14 }} />
      <Text style={[S.meta, { textAlign: "center" }]}>{expanded ? "收起预览" : "轻点放大，检查隐私遮挡"}</Text>
    </Pressable>}
    <View style={[S.row, { flexWrap: "wrap" }]}>
      <Action label={reading ? "正在读取…" : value ? "更换图片" : proof ? "选择证明图片" : "添加图片"} disabled={disabled || reading} onPress={select} />
      {value ? <Action label="移除图片" disabled={disabled || reading} onPress={() => { setError(""); change() }} /> : <Text style={S.meta}>1 张 · 最大 4 MB</Text>}
    </View>
    {!!value && !proof && <Text style={S.meta}>图片将随帖子公开，请遮挡人脸、姓名和工牌。</Text>}
    {!!error && <Text accessibilityRole="alert" style={S.error}>{error}</Text>}
  </View>
}

export function ForumPhoto({ id }: { id: string }) {
  const S = useDirectoryStyles()
  const [uri, setUri] = useState("")
  const [full, setFull] = useState(false)
  const [retry, setRetry] = useState(0)
  const [ratio, setRatio] = useState(1.5)
  useEffect(() => {
    let active = true
    forumPhoto(id).then(photo => { if (active) setUri(photo.image) })
      .catch(() => { if (active) setUri("error") })
    return () => { active = false }
  }, [id, retry])
  if (uri === "error") return <Action label="图片暂不可用，重试" onPress={() => { setUri(""); setRetry(n => n + 1) }} />
  if (!uri) return <Text style={S.meta}>正在读取配图…</Text>
  return <Pressable accessibilityRole="button" accessibilityLabel={full ? "收起配图" : "展开配图"} accessibilityState={{ expanded: full }} onPress={() => setFull(!full)}>
    <Image resizeMode="contain" source={{ uri }} accessibilityLabel="帖子配图"
      onLoad={e => {
        // React Native Web sends the underlying image as target, without source.
        const event = e.nativeEvent as { source?: { width: number; height: number }; target?: { naturalWidth?: number; naturalHeight?: number } }
        const width = event.source?.width ?? event.target?.naturalWidth
        const height = event.source?.height ?? event.target?.naturalHeight
        if (height && width) setRatio(Math.max(0.3, width / height))
      }}
      style={{ width: "100%", borderRadius: 14, ...(full ? { aspectRatio: ratio } : { height: 195 }) }} />
  </Pressable>
}
