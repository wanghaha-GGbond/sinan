import { useState } from "react"
import { ArrowLeftRight, Check, ChevronDown, Send } from "lucide-react"
import { axes, codes, isCode, planets, trait, type Code } from "@sinan/shared/src/cbti-atlas"
import { compareTypes } from "@sinan/shared/src/cbti-test"
import { planetUrl } from "@sinan/shared/src/cbti-planet"

export function friendFromHash(hash: string) {
  const match = /^#friend=([A-Z]{4})$/.exec(hash)
  return match && isCode(match[1]) ? match[1] : undefined
}

function Orb({ code }: { code: Code }) {
  return <span className="orbit-art" aria-hidden style={{ backgroundImage: 'url("' + planetUrl(code) + '")' }}/>
}

const tips = [
  "一个想马上开干，一个想稳稳交卷。先约好哪天看草稿，剩下的时间各自安排。",
  "开始之前把「交成什么样」说清楚，至于怎么做，给彼此留点空间。",
  "新活儿和拿手活拆开认领，做完交换看一眼。下次你俩都会了。",
  "别冷不丁弹个语音。先发一句「我卡在这儿了」，约十分钟一起拆。",
]

export function Friends({ me, friend, choose, invite, talk }: {
  me: Code; friend?: Code; choose: (code?: Code) => void; invite: () => void; talk: (i: number) => void
}) {
  const [picking, setPicking] = useState(!friend)
  const comparison = friend && compareTypes(me, friend)
  const mismatch = comparison?.same.indexOf(false) ?? -1
  return <section className="orb-friends orb-enter" aria-label="好友对比">
    <div className="orb-row">
      <h2>工位搭子</h2>
      {friend && <button onClick={()=>setPicking(!picking)}>{picking ? "收起" : "换个搭子"} <ArrowLeftRight size={16}/></button>}
    </div>
    {picking && <div className="orb-pick">
      {!friend && <><p>朋友也测过？选一下对方的工牌。</p>
        <button className="orb-action" onClick={invite}>邀请朋友来测 <Send size={16}/></button></>}
      <label>朋友的人格 <span><select value={friend ?? ""} onChange={event=>{
        const code = event.target.value
        if (isCode(code)) { choose(code); setPicking(false) }
      }}>
        <option value="" disabled>选择四字母代码</option>
        {codes.map(code=><option key={code} value={code}>{code} · {planets[code][0]}</option>)}
      </select><ChevronDown size={16}/></span></label>
    </div>}
    {friend && comparison && <div key={friend} className="orb-pair orb-enter">
      <div className="orb-duet">
        <div><Orb code={me}/><span className="orb-meta">我 / {me}</span><strong>{planets[me][0]}</strong></div>
        <div><Orb code={friend}/><span className="orb-meta">好友 / {friend}</span><strong>{planets[friend][0]}</strong></div>
      </div>
      <div className="orb-chemistry" aria-live="polite">
        <b>{["反差拉满","各有一套","一半默契，一半互补","差一点就同步了","同一个工位复制的吧"][comparison.count]}</b>
        <span>{comparison.count} / 4 项一致</span>
      </div>
      <dl>{axes.map(([label],i)=><div key={label}>
        <dt>{label}</dt><dd>{trait(me,i)}</dd>
        <dd>{comparison.same[i] ? <Check size={15} aria-label="相同"/> : <ArrowLeftRight size={14} aria-label="不同"/>}</dd>
        <dd>{trait(friend,i)}</dd>
      </div>)}</dl>
      <p>{mismatch < 0 ? "你俩连干活的路子都一样。开工前记得问一句：这次谁来收尾？" : tips[mismatch]}</p>
      <div className="orb-row"><button className="orb-minor" onClick={()=>talk(mismatch < 0 ? 3 : mismatch)}>去社区聊聊</button>
        <button className="orb-action" onClick={invite}>发回我的工牌 <Send size={16}/></button></div>
    </div>}
  </section>
}
