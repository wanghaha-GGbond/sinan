import { useCallback, useState } from "react"
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native"
import { router, useFocusEffect } from "expo-router"
import { uuid } from "expo-modules-core"
import { SolidTopbar } from "./SinanPrimitives"
import { Action, S } from "./DirectoryUI"
import { forumFeed, forumThread, forumWrite, getSession, type ForumPost, type ForumReply } from "../lib/api"

function Composer({ post, company, published }: { post?: string; company: string; published: () => void }) {
  const [title, setTitle] = useState("")
  const [content, setContent] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [requestId, setRequestId] = useState("")
  async function submit() {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      const id = requestId || uuid.v4()
      setRequestId(id)
      if (post) await forumWrite(`posts/${post}/replies`, { content, requestId: id })
      else await forumWrite("posts", { companyId: company, category: "experience", title, content, requestId: id })
      setTitle("")
      setContent("")
      setRequestId("")
      published()
    } catch (cause) { setError(cause instanceof Error ? cause.message : "发布未成功，请重试") }
    finally { setBusy(false) }
  }
  return <View style={{ gap: 10 }}>
    {!post && <TextInput style={S.input} placeholder="标题（至少 4 个字）" maxLength={100}
      value={title} onChangeText={value => { setTitle(value); setRequestId("") }} />}
    <TextInput multiline maxLength={post ? 1000 : 3000} style={[S.input, { minHeight: 80, textAlignVertical: "top" }]}
      placeholder={post ? "写下回复…" : "分享你的工作体验（至少 10 个字）"}
      value={content} onChangeText={value => { setContent(value); setRequestId("") }} />
    <Text style={S.meta}>请勿透露真实姓名或联系方式。内容通过审核后公开。</Text>
    {!!error && <Text style={S.error}>{error}</Text>}
    <Action active label={post ? "提交回复" : "发布讨论"} disabled={busy} onPress={submit} />
  </View>
}

function Discussion({ item, signedIn, login }: { item: ForumPost; signedIn: boolean; login: () => void }) {
  const [open, setOpen] = useState(false)
  const [replies, setReplies] = useState<ForumReply[]>()
  const [note, setNote] = useState("")
  const [error, setError] = useState(false)
  function load() {
    setError(false)
    forumThread(item.id).then(data => setReplies(data.replies)).catch(() => setError(true))
  }
  return <View style={S.card}>
    <View style={S.row}>
      <Pressable style={{ flex: 1 }} accessibilityRole="link" hitSlop={8}
        onPress={() => router.push(`/company/${item.companyId}`)}>
        <Text style={S.green}>{item.companyName} ›</Text>
      </Pressable>
      <Text style={S.meta}>{item.authorLabel} · {new Date(item.createdAt).toLocaleDateString("zh-CN")}</Text>
    </View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      style={{ gap: 8 }} onPress={() => { if (!open) load(); setOpen(!open) }}>
      <Text style={S.name}>{item.title}</Text>
      <Text style={S.text} numberOfLines={open ? undefined : 4}>{item.content}</Text>
      <View style={S.row}><Text style={S.meta}>{item.usefulCount} 人赞同</Text>
        <Text style={S.green}>{open ? "收起讨论" : `${item.replyCount} 条回复  ›`}</Text></View>
    </Pressable>
    {open && <>
      {error ? <Action label="重新加载讨论" onPress={load} /> : !replies ? <ActivityIndicator /> :
        replies.map(reply => <View style={S.panel} key={reply.id}>
          <Text style={S.meta}>{reply.authorLabel}</Text><Text style={S.text}>{reply.content}</Text>
        </View>)}
      {!!note && <Text style={S.green}>{note}</Text>}
      {signedIn ? <Composer post={item.id} company={item.companyId} published={() => { setNote("回复已提交"); load() }} />
        : <Action label="登录后回复" onPress={login} />}
    </>}
  </View>
}

export function CommunityFeed({ companyId, name }: { companyId?: string; name?: string }) {
  const [posts, setPosts] = useState<ForumPost[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)
  const [user, setUser] = useState<string>()
  const [writing, setWriting] = useState(false)
  const [note, setNote] = useState("")
  const [refresh, setRefresh] = useState(0)
  useFocusEffect(useCallback(() => {
    let live = true
    setBusy(true)
    setFailed(false)
    getSession().then(data => { if (live) setUser(data?.id) }).catch(() => { if (live) setUser(undefined) })
    forumFeed(companyId).then(data => {
      if (live) { setPosts(data.posts); setCursor(data.nextCursor) }
    }).catch(() => { if (live) setFailed(true) }).finally(() => { if (live) setBusy(false) })
    return () => { live = false }
  }, [companyId, refresh]))

  async function more() {
    if (!cursor || busy) return
    setBusy(true)
    try {
      const data = await forumFeed(companyId, cursor)
      setPosts(list => [...list, ...data.posts])
      setCursor(data.nextCursor)
    } catch { setFailed(true) }
    finally { setBusy(false) }
  }
  function login() {
    const next = companyId ? "/community?" + new URLSearchParams({ companyId, name: name || "" }) : "/"
    router.push({ pathname: "/login", params: { next } })
  }
  return <View style={S.screen}>
    <SolidTopbar title={name || "在场"} back={!!companyId} right={companyId
      ? <Action label="给公司打分" onPress={() => router.push(`/company/${companyId}/ratings`)} />
      : <Action label={user ? "我的" : "登录"} onPress={() => user ? router.navigate("/me") : login()} />} />
    <ScrollView contentContainerStyle={S.body} keyboardShouldPersistTaps="handled">
      <View style={S.row}><Text style={S.title}>{companyId ? "公司社区" : "社区"}</Text>
        {companyId ? <Action active label={writing ? "收起" : "＋ 发帖"} onPress={() => user ? setWriting(v => !v) : login()} />
          : <Action label="找公司讨论" onPress={() => router.navigate("/search")} />}
      </View>
      {writing && user && companyId && <Composer key={user} company={companyId} published={() => {
        setWriting(false); setNote("讨论已提交"); setRefresh(n => n + 1)
      }} />}
      {!!note && <Text style={S.green}>{note}</Text>}
      {posts.map(item => <Discussion key={item.id + (user || "")} item={item} signedIn={!!user} login={login} />)}
      {busy ? <ActivityIndicator /> : failed ? <Action label="重新加载社区" onPress={() => setRefresh(n => n+1)} /> :
        !posts.length ? <Text style={S.meta}>还没有公开讨论。分享你在公司的工作体验吧。</Text> :
        cursor && <Action label="更多讨论" onPress={more} />}
    </ScrollView>
  </View>
}
