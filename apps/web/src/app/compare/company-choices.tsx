import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronRight, Search } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { useCompanyFollows, matchesCompany, changedViewer } from "@/components/company/company-follows"
import { CompanyLogo } from "@/components/company/company-logo"
import { isComparisonChoices } from "@sinan/shared/src/company-comparison"

type ChoiceProps = {
  side: string
  selected: string[]
  onPick: (id: string) => void
  onCancel?: () => void
}

export function CompanyChoices(props: ChoiceProps) {
  const { user, loading, sessionUnavailable } = useAuth()
  const owner = !loading && !sessionUnavailable ? user?.id : undefined
  const [source, setSource] = useState<string>()
  const following = !!owner && source === owner
  // A private filter must never turn into a public search after an account change.
  return <Choices key={following ? "following-" + owner : "public"} {...props} owner={following ? owner : undefined}
    switchSource={owner ? () => setSource(following ? undefined : owner) : undefined} />
}

function Choices({ side, selected, onPick, onCancel, owner, switchSource }: ChoiceProps & {
  owner?: string
  switchSource?: () => void
}) {
  const follows = useCompanyFollows(owner, true)
  const { refresh } = useAuth()
  const client = useQueryClient()
  const [text, setText] = useState("")
  const [term, setTerm] = useState("")
  const [composing, setComposing] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const keyword = text.trim()
  const waiting = composing || keyword !== term
  useEffect(() => {
    if (owner || composing || keyword === term) return
    const timer = setTimeout(() => setTerm(keyword), 220)
    return () => clearTimeout(timer)
  }, [composing, keyword, term, owner])

  const search = useQuery({
    queryKey: ["compare-search", owner ? "" : term],
    enabled: !owner && !waiting, networkMode: "always", retry: false, staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/companies/search?picker=1&q=" + encodeURIComponent(term), { signal })
      if (!response.ok) throw Error("search")
      const result: unknown = await response.json()
      if (!isComparisonChoices(result)) throw Error("companies")
      return result.companies.filter(item => item.reviewStatus === undefined || item.reviewStatus === "reviewable")
    },
  })

  const result = owner ? follows : search
  const items = owner
    ? (follows.data?.companies ?? []).filter(item => matchesCompany(item, keyword)).map(item => ({ ...item, city: "" }))
    : search.data ?? []
  const recheck = changedViewer(result.error)
  const busy = !owner && waiting
  function move(index: number) {
    const buttons = results.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")
    if (index < 0 || !buttons?.length) field.current?.focus()
    else buttons[Math.min(index, buttons.length - 1)].focus()
  }

  return <section className="mt-4 min-w-0 lg:mt-0" aria-label={`选择${side}公司`}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229 || composing) return
      if (event.key === "Escape") {
        event.preventDefault()
        if (onCancel) onCancel()
        else { setText(""); setTerm(""); field.current?.focus() }
      }
    }}>
    <div className="flex items-center gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-muted/50 px-3 text-muted-foreground focus-within:border-[var(--orbit)]">
        <Search className="size-4 shrink-0" aria-hidden />
        <input type="search" id="compare-search" aria-label={`搜索${side}公司`} placeholder={owner ? "搜索已关注公司" : "搜索公司名或品牌"} autoComplete="off"
          className="h-11 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-sm"
          maxLength={80} enterKeyHint="search" ref={field} value={text}
          onChange={event => setText(event.target.value)}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={event => { setComposing(false); setText(event.currentTarget.value) }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.keyCode === 229 || composing) return
            if (event.key === "Enter" || event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault()
              if (busy) setTerm(keyword)
              else move(event.key === "ArrowUp" ? Infinity : 0)
            }
          }} />
      </label>
      {onCancel && <button type="button" className="min-h-11 min-w-11 text-sm hover:underline" onClick={onCancel}>取消</button>}
    </div>
    {switchSource && <div className="mt-1 flex gap-4 text-sm">
      <button type="button" className="min-h-11 aria-pressed:font-semibold aria-pressed:text-[var(--orbit)]"
        aria-pressed={!owner} onClick={owner ? switchSource : undefined}>全部公司</button>
      <button type="button" className="min-h-11 aria-pressed:font-semibold aria-pressed:text-[var(--orbit)]"
        aria-pressed={!!owner} onClick={owner ? undefined : switchSource}>我关注的公司</button>
    </div>}
    <div key={term} ref={results} className="mt-2 text-sm" onKeyDown={event => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
      event.preventDefault()
      const buttons = [...event.currentTarget.querySelectorAll("button:not(:disabled)")]
      move(buttons.indexOf(event.target as Element) + (event.key === "ArrowDown" ? 1 : -1))
    }}>
      {busy || result.isPending ? <p role="status" className="py-4 text-muted-foreground">正在查找公司…</p>
        : recheck ? <button className="min-h-11 underline" onClick={() => { client.clear(); void refresh() }}>重新核验账号</button>
        : result.isError ? <div role="alert">暂时无法搜索。<button className="min-h-11 min-w-11 underline" onClick={() => void result.refetch()}>重试搜索</button></div>
        : owner && !follows.data?.companyIds.length ? <p role="status" className="py-4 text-muted-foreground">还没有关注公司，可以在全部公司中查找。</p>
        : !items.length ? <p role="status" className="py-4 text-muted-foreground">没有找到公司，试试全名或简称。</p>
        : <>
          <p role="status" className="sr-only">找到 {items.length} 家公司，按方向键选择</p>
          {items.map(item => {
            const chosen = selected.includes(item.id)
            return <button key={item.id} type="button" disabled={chosen} onClick={() => onPick(item.id)}
              className="flex min-h-14 w-full scroll-m-20 items-center gap-3 border-b border-border py-2 pr-1 text-left last:border-0 enabled:hover:bg-muted focus-visible:bg-muted">
              <CompanyLogo company={item} decorative className="size-9 p-1 text-base sm:size-10" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <strong className="block font-semibold">{item.shortName || item.name}</strong>
                <span className="text-xs leading-5 text-muted-foreground">{[item.city, item.shortName && item.shortName !== item.name && item.name].filter(Boolean).join(" · ")}</span>
              </span>
              {chosen ? <span className="text-xs text-muted-foreground">已选择</span> : <ChevronRight className="size-4 text-muted-foreground" aria-hidden />}
            </button>
          })}
        </>}
    </div>
  </section>
}
