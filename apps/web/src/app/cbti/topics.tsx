import Link from "next/link"
import { useState } from "react"
import { ArrowUpRight, PenLine } from "lucide-react"
import { topics } from "../../lib/cbti-topics"

export function Topics({ company, initial, preview }: { company?: { id:string; name:string }; initial: number; preview: boolean }) {
  const [axis, setAxis] = useState(initial)
  const [draft, setDraft] = useState(false)
  const [notes, setNotes] = useState<Record<string,string>>({})
  const topic = topics[axis]
  const scope = company ? "/company/" + encodeURIComponent(company.id) + "/community" : "/community"
  return <section className="orb-talk orb-enter" aria-label="工作话题">
    <h2>换你来说</h2>
    <div className="orb-topics">{topics.map((t,i)=><button key={t.id} aria-pressed={axis === i}
      onClick={()=>{setAxis(i); setDraft(false)}}>{t.label}</button>)}</div>
    <div className="orb-question orb-enter" key={axis}>
      <span className="orb-meta">在场发起　/　{company ? company.name + " · 公司讨论" : "社区"}</span>
      <h3>{topic.title}</h3>
      {preview ? <button className="orb-action" onClick={()=>setDraft(true)}>聊这个 <PenLine size={16}/></button> :
        <div className="orb-row">
          <Link prefetch={false} className="orb-action" href={scope+"?compose=1&cbtiTopic="+topic.id+"#forum-composer"}>聊这个 <PenLine size={16}/></Link>
          <Link prefetch={false} href={scope+"?q="+encodeURIComponent(topic.query)}>看相关讨论 <ArrowUpRight size={16}/></Link>
        </div>}
    </div>
    {draft && <label>本地草稿 · 不会发布<textarea value={notes[topic.id] ?? ""} onChange={e=>setNotes({...notes,[topic.id]:e.target.value})} placeholder="说说你碰到过的事…" /></label>}
  </section>
}
