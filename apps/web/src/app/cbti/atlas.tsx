"use client"

import Link from "next/link"
import Image from "next/image"
import { useState, useRef, useSyncExternalStore } from "react"
import { ArrowLeft, ArrowRight, ArrowUpRight, RotateCcw, Share2 } from "lucide-react"
import { axes, badgeRows, codes, planets, trait, type Code } from "@sinan/shared/src/cbti-atlas"
import { measure, questions } from "@sinan/shared/src/cbti-test"
import { planetUrl } from "@sinan/shared/src/cbti-planet"
import { Match, type Example } from "./match"
import { Friends, friendFromHash } from "./friends"
import { Topics } from "./topics"
import { ShareCard } from "./share"

// Keep the hero in the initial HTML, but don't duplicate 16 encoded SVGs
// below the fold. Keep their space reserved while the page hydrates.
const subscribe = () => () => {}
function listenHash(change: () => void) {
  window.addEventListener("hashchange",change)
  return () => window.removeEventListener("hashchange",change)
}
const panels = ["公司匹配","好友对比","聊一聊"] as const
type Panel = typeof panels[number]
function Planet({ code }: { code: Code }) {
  return <span aria-hidden="true" className="orbit-art" style={{ backgroundImage: `url("${planetUrl(code)}")` }} />
}

export function Atlas({ company, examples }: { company?: string; examples?: Example[] }) {
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false)
  const invitation = useSyncExternalStore(listenHash, () => friendFromHash(location.hash), () => undefined)
  const [picked, pick] = useState<Code>()
  const [panel, setPanel] = useState<Panel>("公司匹配")
  const [topic, setTopic] = useState(0)
  const [target, setTarget] = useState<{ id: string; name: string }>()
  const dock = useRef<HTMLDivElement>(null)
  const moveToPanel = (to: Panel) => {
    setPanel(to)
    requestAnimationFrame(() => {
      dock.current?.querySelector<HTMLButtonElement>('nav button[aria-pressed="true"]')?.focus({ preventScroll: true })
      dock.current?.scrollIntoView({ block: "start", behavior: "instant" })
    })
  }
  const [current, setCurrent] = useState<Code>("RPGC")
  const [answers, setAnswers] = useState<number[]>([])
  const [step, setStep] = useState<number | null>(null)
  const [showCard, setShowCard] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  const done = step === questions.length
  const result = done ? measure(answers) : null
  const code = result?.code ?? invitation ?? current
  const number = codes.indexOf(code)
  const go = (i: number | null) => {
    setStep(i)
    requestAnimationFrame(() => {
      top.current?.focus({ preventScroll: true })
      top.current?.scrollIntoView({ block: "start" })
    })
  }
  const start = () => {
    setAnswers([])
    setTarget(undefined)
    pick(undefined)
    setPanel(invitation ? "好友对比" : "公司匹配")
    go(0)
  }
  function openInvite() { setShowCard(true) }
  function select(c: Code) {
    if (invitation) location.hash = ""
    setCurrent(c)
    setTarget(undefined)
    go(null)
  }
  const q = step !== null && !done ? questions[step] : null
  const button = <button className="orb-action" onClick={start}>{invitation ? "测一测，看看多合拍" : "开始测试"} <ArrowRight size={18}/></button>
  return <div className="orb-atlas" ref={top} tabIndex={-1}>
    <div className="orb-top"><span className="inline-flex items-center gap-2">
      <Image src="/brand-nav.svg" alt="在场" width={70} height={24} className="brand-orbit" unoptimized /> / CBTI
    </span>
      {/* Let the browser resolve this fragment. Reusing a cached App Router
          entry after /company/:id#cbti can otherwise append the hash twice. */}
      {examples ? <span>本地预览 · 0.0.19</span> : company ? (
        <a href={`/company/${encodeURIComponent(company)}#cbti`}>返回公司 <ArrowUpRight size={16}/></a>
      ) : (
        <Link prefetch={false} href="/me">返回我的 <ArrowUpRight size={16}/></Link>
      )}
    </div>
    {q && step !== null ? <section className="orb-quiz">
      <div className="orb-row">
        <button onClick={() => go(step ? step - 1 : null)}><ArrowLeft size={17}/>{step ? "上一题" : "返回"}</button>
        <span className="orb-meta">{String(step + 1).padStart(2,"0")} / {questions.length}</span>
      </div>
      <progress aria-label="答题进度" value={step+1} max={questions.length}/>
      <div key={step} className="orb-enter" aria-live="polite">
        <Planet code={codes[step]}/>
        <h1>{q[2]}</h1>
        {[0,1].map(i => <button className="orb-option" key={i} aria-pressed={answers[step] === i} onClick={() => {
          setAnswers([...answers.slice(0, step), i])
          go(step + 1)
          if (step + 1 === questions.length && invitation) moveToPanel("好友对比")
        }}><span>{i ? "B" : "A"}</span>{q[3+i]}<ArrowRight size={17}/></button>)}
      </div>
      <button className="orb-minor" onClick={()=> go(null)}>退出测试</button>
    </section> : <>
      <section className={done ? "orb-hero orb-result" : "orb-hero"}>
        <div className="orb-stage">
          <div className="orb-enter" key={code}><Planet code={code}/></div>
          {!done && !invitation && <div className="orb-controls">
            <button aria-label="上一个人格" onClick={()=>select(codes[(number+15)%16])}><ArrowLeft size={17}/></button>
            <span className="orb-meta">{String(number+1).padStart(2,"0")} / 16</span>
            <button aria-label="下一个人格" onClick={()=>select(codes[(number+1)%16])}><ArrowRight size={17}/></button>
          </div>}
        </div>
        <div className="orb-copy" aria-live="polite">
          <span className="orb-meta">{done ? "你的工位人设" : invitation ? "朋友发来了一张工牌" : "工位人设图鉴"}　/　{code}</span>
          <h1>{planets[code][0]}</h1>
          <p className="orb-joke" key={code}>{planets[code][1][0]}<br/><strong>{planets[code][1][1]}</strong></p>
          <div className="orb-traits">{axes.map(([name], i)=><span key={name}>{trait(code,i)}</span>)}</div>
          {result ? <>
            <details className="orb-breakdown"><summary>看看我的工牌</summary><dl>{badgeRows(code).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            <div className="orb-scores">{axes.map(([name],i)=><div key={name}>
              <span>{name} · {trait(code,i)}</span>
              <span>{Math.max(result.votes[i],3-result.votes[i])} / 3</span>
            </div>)}</div></details>
            <div className="orb-row orb-result-row"><button className="orb-action" onClick={openInvite}>分享卡片 <Share2 size={17}/></button>
              <button className="orb-minor" onClick={start}><RotateCcw size={15}/>重测</button></div>
          </> : <>
            {answers.length === questions.length ? <button className="orb-action" onClick={()=>go(questions.length)}>查看我的结果 <ArrowRight size={18}/></button> : button}
            {examples && <button className="orb-demo" onClick={()=>{
              setAnswers(questions.map((_,i)=>i%2))
              pick(invitation ?? "SPGI")
              setPanel("好友对比")
              go(questions.length)
              moveToPanel("好友对比")
            }}>跳过答题，体验示例结果 <ArrowRight size={15}/></button>}
            <small>12 道题 · 约 2 分钟 · 答案仅在本页使用</small>
          </>}
        </div>
      </section>
      {result && <div ref={dock} className="orb-dock">
        <nav aria-label="测试之后">{panels.map(tab=><button key={tab} aria-pressed={tab === panel}
          onClick={()=>moveToPanel(tab)}>{tab}</button>)}</nav>
        <div hidden={panel !== "公司匹配"}><Match key={company} code={code} company={company} examples={examples} active={panel === "公司匹配"} selected={setTarget}
          discuss={i=>{ setTopic(i); moveToPanel("聊一聊") }}/></div>
        {panel === "好友对比" && <Friends me={code} friend={picked ?? invitation} choose={pick} invite={openInvite}
          talk={i=>{ setTopic(i); moveToPanel("聊一聊") }}/>}
        {panel === "聊一聊" && <Topics company={target} initial={topic} preview={!!examples}/>}
      </div>}
      {showCard && <ShareCard code={code} close={()=>setShowCard(false)}/>}
      <section className="orb-library">
        <div className="orb-row"><h2>16 种打工人</h2>
        {answers.length === questions.length && !done ? <button onClick={()=>go(questions.length)}>回到我的结果 <ArrowRight size={16}/></button> : <span className="orb-meta">01 — 16</span>}</div>
        <div className="orb-grid">{codes.map(c=><button key={c} aria-pressed={code===c} onClick={()=>select(c)}>
          {hydrated ? <Planet code={c}/> : <span className="orbit-art" aria-hidden="true"/>}
          <strong>{planets[c][0]}</strong><span className="orb-meta">{c}</span>
        </button>)}</div>
        <small>CBTI 只描述你喜欢怎么工作，不评价能力。</small>
      </section>
    </>}
  </div>
}
