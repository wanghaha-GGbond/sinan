"use client"

import { useRef, useState } from "react"
import { Check, ChevronRight, Compass } from "lucide-react"
import { describeWorkStyle, isWorkStyle, workStyleQuestions, type WorkStyle } from "@sinan/shared"
import type { Rating } from "./rating-summary"

export function PersonalStyle({ value }: { value: WorkStyle }) {
  const { code, title, summary } = describeWorkStyle(value)
  return <div className="mt-3 rounded-xl bg-[var(--orbit-soft)] p-4" data-testid="personal-work-style">
    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--orbit)]">
      <Compass aria-hidden className="size-4" />你感受到的工作风格
    </div>
    <p className="mt-1 flex flex-wrap items-baseline gap-x-2 font-semibold">
      <strong className="text-xl font-semibold tracking-wide">{code}</strong>{title}
    </p>
    <p className="mt-1 text-sm leading-6">{summary}</p>
    <p className="mt-2 text-xs leading-5 text-muted-foreground">仅反映你的感受，公司 MBTI 由多人回答汇总。</p>
  </div>
}

type Props = {
  form: Rating
  previous?: WorkStyle | null
  update: (value: Rating) => void
  error: boolean
}

export function WorkStyleSteps({ form, previous, update, error }: Props) {
  const { workStyle, skipStyle } = form
  const [editing, setEditing] = useState<number>()
  const [confirmRemove, setConfirmRemove] = useState(false)
  const prompt = useRef<HTMLHeadingElement>(null)
  const firstMissing = workStyleQuestions.findIndex(({ key }) => !workStyle?.[key])
  const active = editing ?? firstMissing
  const question = workStyleQuestions[active]
  const complete = isWorkStyle(workStyle)
  const removing = previous && workStyle === null && !skipStyle
  const action = "inline-flex min-h-11 items-center justify-center text-sm font-semibold text-[var(--orbit)] hover:underline"

  function change(next: Rating["workStyle"], skip = false) {
    setEditing(undefined)
    setConfirmRemove(false)
    update({ ...form, workStyle: next, skipStyle: skip })
    requestAnimationFrame(() => prompt.current?.focus({ preventScroll: true }))
  }

  return <section className="mt-4 scroll-mt-20 border-t border-border pt-4" id="work-style" data-rating="workStyle" aria-labelledby="work-style-title">
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <h3 id="work-style-title" className="text-base font-semibold">公司 MBTI</h3>
      <span className="text-[13px] text-muted-foreground">第 7–10 题 · 选答</span>
    </div>
    {skipStyle || removing ? <>
      <p role="status" className="mt-2 text-sm leading-6 text-muted-foreground">
        {removing ? "提交后会移除上次的四题回答。" : previous ? "本次只更新评分，保留上次的四题回答。" : "已跳过四题，你仍可提交评分。"}
      </p>
      <button type="button" className={action} onClick={() => change(previous ?? undefined)}>
        {removing ? "撤销移除" : "继续回答"}<ChevronRight aria-hidden className="size-4" />
      </button>
    </> : <>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">选出更像你所在团队的做法。四题答完就能看到结果。</p>
      <div className="mt-3 grid grid-cols-4 gap-1" role="group" aria-label="切换工作风格问题">
        {workStyleQuestions.map(({ axis, key }, i) =>
          <button key={key} type="button" aria-current={active === i ? "step" : undefined}
            aria-label={`第 ${i + 7} 题，${axis}${workStyle?.[key] ? "，已答" : ""}`}
            onClick={() => { setEditing(i); setConfirmRemove(false) }}
            className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl border border-transparent bg-muted text-sm aria-[current=step]:border-[var(--orbit)] aria-[current=step]:bg-[var(--orbit-soft)] aria-[current=step]:text-[var(--orbit)]">
            <span className="text-xs font-semibold text-[var(--orbit)]">{workStyle?.[key] ?? i + 7}</span>
            {axis}
          </button>)}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-destructive-bright">请答完四题，或选择跳过这组问题。</p>}
      {question && <div key={question.key} className="mt-3" role="group" aria-labelledby="work-style-prompt">
        <h4 id="work-style-prompt" ref={prompt} tabIndex={-1} aria-live="polite" className="font-semibold leading-6 outline-none">
          {question.prompt}
        </h4>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {question.choices.map(choice => {
            const selected = workStyle?.[question.key] === choice.value
            return <button key={choice.value} type="button" aria-pressed={selected}
              className="flex min-h-16 items-center justify-between gap-2 rounded-xl border border-border p-3 text-left hover:bg-muted aria-pressed:border-[var(--orbit)] aria-pressed:bg-[var(--orbit-soft)]"
              onClick={() => change({ ...workStyle, [question.key]: choice.value })}>
              <span>
                <span className="block text-[15px] font-semibold">{choice.label}</span>
                <span className="mt-1 block text-[13px] leading-5 text-muted-foreground">{choice.description}</span>
              </span>
              {selected ? <Check aria-hidden className="size-5 shrink-0 text-[var(--orbit)]" />
                : <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
            </button>
          })}
        </div>
      </div>}
      {complete && <div aria-live="polite"><PersonalStyle value={workStyle} /></div>}
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
        <button type="button" className={action} onClick={() => change(undefined, true)}>跳过这 4 题</button>
        {previous && !confirmRemove && <button type="button" className="min-h-11 text-sm text-muted-foreground hover:underline" onClick={() => setConfirmRemove(true)}>移除旧回答</button>}
      </div>
      {previous && confirmRemove && <div className="rounded-xl bg-muted p-3 text-sm">
        <p role="status">移除上次的四题回答？提交后生效，星级评分会保留。</p>
        <div className="flex gap-4">
          <button className={action} type="button" onClick={() => setConfirmRemove(false)}>取消</button>
          <button className="min-h-11 font-semibold text-destructive" type="button" onClick={() => change(null)}>确认移除</button>
        </div>
      </div>}
    </>}
  </section>
}
