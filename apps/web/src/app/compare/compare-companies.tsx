"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeftRight, ArrowUpRight, Plus } from "lucide-react"
import { comparisonScore, isComparisonKey, isComparisonChoices, type ComparisonKey } from "@sinan/shared/src/company-comparison"
import { CompanyLogo } from "@/components/company/company-logo"
import { CompanyRating } from "@/components/company/star-rating"
import { useUrlSearchParams, replaceUrlSearchParams } from "@/lib/use-url-search-params"
import type { CompanyListItem } from "@/lib/types"
import glass from "@/components/company/company-experience.module.css"
import { CompanyChoices } from "./company-choices"
import { ComparisonActions } from "./comparison-actions"
import { ComparisonDetails, type Priority } from "./comparison-details"
import styles from "./compare.module.css"

const sides = { left: "左侧", right: "右侧" }
type Side = keyof typeof sides

function usePublicCompany(id: string) {
  return useQuery({
    queryKey: ["compare-company", id],
    enabled: !!id, networkMode: "always", retry: false, staleTime: 60_000,
    queryFn: async ({ signal }) => {
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return null
      const response = await fetch("/api/companies/" + encodeURIComponent(id) + "?view=compare", { signal })
      if (response.status === 404) return null
      if (!response.ok) throw Error("company")
      const { company }: { company: CompanyListItem } = await response.json()
      if (!isComparisonChoices({ companies: [company] }) || company.id !== id) throw Error("company")
      return company.reviewStatus === "reviewable" ? company : null
    },
  })
}

function Slot({ side, id, query, name, active, edit }: {
  side: Side
  id: string
  query: ReturnType<typeof usePublicCompany>
  name: string
  active: boolean
  edit: () => void
}) {
  const company = query.data
  const action = {
    type: "button" as const, id: "compare-" + side, onClick: edit,
    "aria-label": id ? `更换${sides[side]}公司${name}` : `添加公司，${sides[side]}`,
  }
  const { score, count } = comparisonScore(company)
  return <div className={`${glass.row} ${styles.slot}`} data-active={active}>
    {!id ? <button {...action} className={styles.empty}>
      <Plus className="size-6" aria-hidden />添加公司
    </button> : <>
      {company ? <>
        <Link className={styles.name} href={"/company/" + company.id} prefetch={false} title={company.name}
          aria-label={`查看${company.name}详情`}>
          <CompanyLogo company={company} decorative className="size-8 rounded-lg p-1 text-base sm:size-9" />
          <span>{name}<ArrowUpRight className="ml-0.5 inline size-3 text-muted-foreground" aria-hidden /></span>
        </Link>
        <div className={styles.overall}>
          <CompanyRating score={score} />
          {count !== null ? <span>{count.toLocaleString("zh-CN")} 份评分</span> :
            <Link href={`/company/${company.id}/ratings`} prefetch={false} aria-label={`给${company.name}打分`}
              className="inline-flex min-h-11 items-center px-1 text-[var(--orbit)] hover:underline">给公司打分</Link>}
        </div>
      </> : <div role="status" className="row-span-2 flex flex-col items-center justify-center px-1 pt-2 text-center text-xs leading-5 text-muted-foreground">
        {query.isFetching || query.isPending ? "正在读取公司…" : query.isError
          ? <>公司加载失败<button className="min-h-11 min-w-11 text-foreground underline" type="button" onClick={() => void query.refetch()}>重试</button></>
          : "公司暂不可用"}
      </div>}
      <button {...action} className="min-h-11 text-[13px] font-medium text-[var(--orbit)] hover:underline">更换</button>
    </>}
  </div>
}

function Pair({ left, right, duplicate, update, priority }: {
  priority: Priority
  left: string
  right: string
  duplicate: boolean
  update: (left: string, right: string, target: string, topic?: ComparisonKey) => void
}) {
  const [editing, setEditing] = useState<Side | null>(null)
  const a = usePublicCompany(left)
  const b = usePublicCompany(right)
  const first = a.data ?? undefined
  const second = b.data ?? undefined
  const sameAlias = first?.shortName && first.shortName === second?.shortName
  const leftName = (!sameAlias && first?.shortName) || first?.name || ""
  const rightName = (!sameAlias && second?.shortName) || second?.name || ""
  const picking = editing ?? (!left ? "left" : !right ? "right" : null)
  function edit(side: Side) {
    setEditing(side)
    requestAnimationFrame(() => document.getElementById("compare-search")?.focus())
  }
  function pick(id: string) {
    if (!picking || id === left || id === right) return
    const nextLeft = picking === "left" ? id : left
    const nextRight = picking === "right" ? id : right
    update(nextLeft, nextRight, nextLeft && nextRight ? "compare-" + picking : "compare-search")
  }
  return <div className={styles.layout}>
    <div className={styles.selection}>
      <div className={`${glass.board} ${styles.pair}`}>
        <Slot id={left} side="left" query={a} name={leftName} active={picking === "left"} edit={() => edit("left")} />
        <Slot id={right} side="right" query={b} name={rightName} active={picking === "right"} edit={() => edit("right")} />
        {first && second && <button type="button" aria-label="交换两家公司" id="compare-swap" className={styles.swap}
          onClick={() => update(right, left, "compare-swap")}><ArrowLeftRight aria-hidden className="size-4" /></button>}
      </div>
      <p className="sr-only" role="status">{leftName && `左侧为${leftName}。`}{rightName && `右侧为${rightName}。`}</p>
      <ComparisonActions left={first} right={second} focus={priority.key} onOpen={selection => {
        setEditing(null)
        update(selection.left, selection.right, "compare-left", selection.focus)
      }} />
      {duplicate && <p className="mt-2 text-sm" role="alert">已经选过这家公司，请选另一家。</p>}
    </div>
    {picking ? <CompanyChoices key={picking} selected={[left, right]} side={sides[picking]} onPick={pick}
      onCancel={editing ? () => { setEditing(null); document.getElementById("compare-" + editing)?.focus() } : undefined} />
      : first && second && <ComparisonDetails priority={priority} left={first} right={second} leftName={leftName} rightName={rightName} />}
  </div>
}

export function CompareCompanies() {
  const params = useUrlSearchParams()
  const raw = params.getAll("focus")
  const priority = raw.length === 1 && isComparisonKey(raw[0]) ? raw[0] : undefined
  const left = params.get("left") || ""
  const right = params.get("right") || ""
  const duplicate = !!left && left === right
  const focusNext = useRef("")
  // A history traversal resets the transient search panel, never the chosen companies.
  useEffect(() => {
    if (focusNext.current) document.getElementById(focusNext.current)?.focus()
    focusNext.current = ""
  }, [left, right, priority])
  return <Pair key={JSON.stringify([left, right])} left={left} right={duplicate ? "" : right} duplicate={duplicate}
    priority={{ key: priority, choose: focus => {
      replaceUrlSearchParams(new URLSearchParams({ left, right, focus }))
    } }}
    update={(a, b, target, topic = priority) => {
      const next = new URLSearchParams()
      if (a) next.set("left", a)
      if (b) next.set("right", b)
      if (topic) next.set("focus", topic)
      focusNext.current = target
      if (a === left && b === right) {
        replaceUrlSearchParams(next)
        document.getElementById(target)?.focus()
        focusNext.current = ""
      } else replaceUrlSearchParams(next, "push")
    }} />
}
