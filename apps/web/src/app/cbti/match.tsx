import Link from "next/link"
import { isCBTIProgress } from "@sinan/shared/src/work-style"
import { CbtiUnlock } from "../../components/company/cbti-unlock"
import { WorkStyleInvite } from "../../components/company/work-style-invite"
import { useEffect, useState } from "react"
import { ArrowUpRight, Search } from "lucide-react"
import { axes, planets, trait, type Code } from "@sinan/shared/src/cbti-atlas"
import { comparableCompanyCode, compareTypes } from "@sinan/shared/src/cbti-test"
import type { CBTIProgress, CompanyListItem } from "../../lib/types"

type Choice = Pick<CompanyListItem, "id" | "name" | "shortName">
export type Example = Choice & { code?: Code; progress?: CBTIProgress; tied?: boolean }
type Profile = { id: string; name: string; code?: Code; progress?: CBTIProgress; tied?: boolean }

async function publicProfile(id: string, signal: AbortSignal): Promise<Profile> {
  const res = await fetch("/api/companies/" + encodeURIComponent(id), { signal })
  if (!res.ok) throw Error("company")
  const { company: c }: { company: CompanyListItem } = await res.json()
  if (!c || c.id !== id || typeof c.name !== "string" || !c.name.trim() ||
      (c.shortName != null && typeof c.shortName !== "string") ||
      (c.reviewStatus !== undefined && c.reviewStatus !== "reviewable")) throw Error("company")
  const p = isCBTIProgress(c.cbtiProgress) ? c.cbtiProgress : undefined
  const code = comparableCompanyCode(c.cbti, p)
  return { id, name: c.shortName || c.name, code, progress: p, tied: p?.tied }
}

export function Match({ code, company, examples, active, selected, discuss }: {
  code: Code; company?: string; examples?: Example[]; active: boolean; selected: (company?: Pick<Choice, "id" | "name">)=>void; discuss: (i: number)=>void
}) {
  const [term, setTerm] = useState("")
  const [choices, setChoices] = useState<Choice[]>([])
  const [id, setId] = useState(company || examples?.[0]?.id || "")
  const [profile, setProfile] = useState<Profile>()
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  const [waiting, setWaiting] = useState(true)
  function update(query: string, pick = "") {
    setTerm(query)
    setId(pick)
    selected(undefined)
    setError(false)
    setChoices([])
    setProfile(undefined)
    setWaiting(true)
  }
  const skip = !id && !active
  // A new company scope must not keep the previous company's discussion
  // link while its replacement profile is pending or unavailable.
  useEffect(() => { selected(undefined) }, [selected])
  useEffect(() => {
    if (skip) return
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(async () => {
      try {
        if (id) {
          const found = examples ? examples.find(c=>c.id===id) : await publicProfile(id, signal)
          if (!found) throw Error("unknown")
          if (!signal.aborted) { setProfile(found); selected({ id:found.id, name:found.name }) }
        } else {
          const q = term.trim()
          let items = examples?.filter(c=>c.name.includes(q))
          if (!items) {
            const res = await fetch("/api/companies/search?picker=1&q="+encodeURIComponent(q), { signal })
            if (!res.ok) throw Error("search")
            items = (await res.json()).companies
          }
          if (!Array.isArray(items) || !items.every(item =>
            item && typeof item.id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(item.id) &&
            typeof item.name === "string" && item.name.trim() && (item.shortName == null || typeof item.shortName === "string")
          )) throw Error("search")
          if (!signal.aborted) setChoices(items)
        }
      } catch {
        if (!signal.aborted) setError(true)
      } finally {
        if (!signal.aborted) setWaiting(false)
      }
    }, id || examples ? 0 : 240)
    return () => { clearTimeout(timer); controller.abort() }
  }, [id, term, attempt, examples, selected, skip])
  const other = profile?.code
  const match = other && compareTypes(code, other)
  return <section className="orb-match">
    <div className="orb-row"><h2>{id ? "工作方式" : "想看哪家公司？"}</h2>
      {id && <button onClick={()=>update("")}>换家公司 <Search size={16}/></button>}
    </div>
    {examples && <small>虚构公司 · 仅演示匹配，不计入站内数据</small>}
    {!id && <input type="search" placeholder="搜索公司或品牌" aria-label="搜索公司或品牌" maxLength={80} value={term} onChange={e=>update(e.target.value)}/>}
    <div aria-live="polite">
      {error ? <button onClick={()=>{update(term,id);retry(attempt+1)}}>暂时无法读取，点此重试</button> :
        waiting ? <p>读取中…</p> : !id && (choices.length ?
          <div className="orb-choices">{choices.map(c=><button key={c.id} onClick={()=>update("", c.id)}>{c.shortName || c.name}</button>)}</div> :
          <p>没找到这家公司，试试品牌名或简称。</p>)}
      {profile && (match && other ? <>
        <div className="orb-row"><h3>{profile.name}</h3><strong>{match.count} / 4 项一致</strong></div>
        {!examples && process.env.NEXT_PUBLIC_DEMO_RATINGS === "true" && <small>公司工作方式含示例数据</small>}
        <p>{planets[other][2]}</p>
        <table><thead><tr><th>维度</th><th>我 · {code}</th><th>公司 · {other}</th></tr></thead>
        <tbody>{axes.map(([key],i)=><tr key={key}>
          <th>{key}</th><td>{trait(code,i)}</td><td>{trait(other,i)} {match.same[i] ? "✓" : "≠"}</td>
        </tr>)}</tbody></table>
        <p>面试时可以问：{match.ask[0] ?? "上次大家一起做的那件事，是怎么分工的？"}</p>
        <small>同一家公司的不同团队，做事方式也可能不同。</small>
      </> : <>
        <h3>{profile.name} · {profile.tied ? "意见相持" : "样本征集中"}</h3>
        <CbtiUnlock progress={profile.progress} />
        {!examples && <Link prefetch={false} href={"/submit/review?companyId="+encodeURIComponent(profile.id)+"&questionnaire=1"}>补充工作方式问卷 <ArrowUpRight size={16}/></Link>}
        {!examples && <WorkStyleInvite key={profile.id} companyId={profile.id} />}
      </>)}
      {profile && <button className="orb-discuss" onClick={()=>{
        const different = match?.same.indexOf(false) ?? -1
        discuss(different < 0 ? 0 : different)
      }}>聊聊这里的工作方式 <ArrowUpRight size={16}/></button>}
      {profile && !examples && <div className="orb-links">
        <Link prefetch={false} href={"/company/"+encodeURIComponent(profile.id)+"/ratings"}>给公司打分 <ArrowUpRight size={16}/></Link>
        <Link prefetch={false} href={"/company/"+encodeURIComponent(profile.id)+"/community"}>问问大家 <ArrowUpRight size={16}/></Link>
        <Link prefetch={false} href={"/company/"+encodeURIComponent(profile.id)}>看看公司评价 <ArrowUpRight size={16}/></Link>
      </div>}
    </div>
  </section>
}
