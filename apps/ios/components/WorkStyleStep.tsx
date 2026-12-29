import { useState } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import { Check, ChevronRight } from "lucide-react-native"
import { isWorkStyle, workStyleQuestions, type WorkStyle } from "@sinan/shared"
import { MyWorkStyle } from "./CompanyCulture"
import { themed, useColors } from "./Appearance"
import { Action } from "./DirectoryUI"
import { feedback, pressStyle } from "../lib/haptics"

type Props = {
  value?: Partial<WorkStyle> | null
  existing?: WorkStyle | null
  skipped?: boolean
  disabled: boolean
  onChange: (next: Partial<WorkStyle> | null | undefined, skipped?: boolean) => void
}

export function WorkStyleStep({ value, existing, skipped, disabled, onChange }: Props) {
  const S = useStyles()
  const colors = useColors()
  const [step, setStep] = useState<number>()
  const ready = isWorkStyle(value)
  const first = workStyleQuestions.findIndex(q => !value?.[q.key])
  const current = step ?? first
  const question = workStyleQuestions[current]
  const previous = isWorkStyle(existing)
  const clearing = value === null
  const count = workStyleQuestions.filter(q => value?.[q.key]).length
  return <View style={S.group}>
    <View style={S.header}>
      <Text accessibilityRole="header" style={S.title}>工作风格 · 选答</Text>
      <Text style={S.caption} accessibilityLiveRegion="polite">{skipped ? "已跳过" : `${count} / 4`}</Text>
    </View>
    {skipped ? <>
      <Text style={S.note}>{clearing ? "提交后将撤回原来的四项回答。" :
        previous ? "这次只更新星评，之前的工作风格回答会保留。" : "只提交星评也可以，之后还能回来补充。"}</Text>
      <Action label={clearing ? "取消撤回" : "继续回答"} disabled={disabled} onPress={() => {
        setStep(undefined)
        onChange(existing || undefined)
      }} />
    </> : <>
      <Text style={S.note}>选更贴近团队日常的一项。四题答完，就能看到你眼中的公司 MBTI。</Text>
      <View style={S.steps}>
        {workStyleQuestions.map((part, i) => {
          const answer = value?.[part.key]
          const active = i === current
          return <Pressable key={part.key} disabled={disabled} accessibilityRole="button"
            accessibilityState={{ selected: active, disabled }} accessibilityLabel={`第 ${i + 7} 题，${part.axis}${answer ? "，已答" : ""}`}
            onPress={() => {
              if (active || disabled) return
              setStep(i)
              feedback("selection")
            }} style={({ pressed }) => [S.step, !!answer && S.answered, active && S.current, pressStyle(pressed, disabled)]}>
            <Text style={[S.stepText, (!!answer || active) && S.active]}>{answer || i + 7}</Text>
            <Text style={[S.stepAxis, (!!answer || active) && S.active]}>{part.axis}</Text>
          </Pressable>
        })}
      </View>
      {question && <View style={S.group}>
        <Text style={S.question} accessibilityLiveRegion="polite">{question.prompt}</Text>
        {/* Stable positions keep keyboard focus when the next two choices replace these. */}
        {question.choices.map((option, index) => {
          const selected = value?.[question.key] === option.value
          return <Pressable accessibilityRole="button" disabled={disabled} key={index}
            accessibilityLabel={option.label} accessibilityHint={option.description} accessibilityState={{ selected, disabled }}
            aria-pressed={selected} style={({ pressed }) => [S.option, selected && S.current, pressStyle(pressed, disabled)]}
            onPress={() => {
              if (disabled) return
              if (!selected) {
                onChange({ ...value, [question.key]: option.value })
                feedback("selection")
              }
              setStep(undefined)
            }}>
            <View style={S.copy}>
              <Text style={[S.label, selected && S.active]}>{option.label}</Text>
              <Text style={S.note}>{option.description}</Text>
            </View>
            {selected ? <Check color={colors.orbit} size={18} /> : <ChevronRight color={colors.muted} size={18} />}
          </Pressable>
        })}
      </View>}
      {ready && <MyWorkStyle value={value} />}
      <View style={S.actions}>
        <Action disabled={disabled} label={previous ? "保留原答案" : "跳过四题"} onPress={() => onChange(undefined, true)} />
        {previous && <Action disabled={disabled} label="撤回原答案" onPress={() => onChange(null, true)} />}
      </View>
    </>}
  </View>
}

const useStyles = themed(colors => StyleSheet.create({
  group: { gap: 10 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 },
  title: { color: colors.ink, fontWeight: "600", fontSize: 16, lineHeight: 23 },
  caption: { color: colors.orbit, fontWeight: "600", fontSize: 13 },
  note: { color: colors.textSecondary, fontSize: 14, lineHeight: 21 },
  steps: { flexDirection: "row", gap: 6 },
  step: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 8,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderSoft, borderRadius: 10 },
  stepText: { fontWeight: "600", color: colors.muted, fontSize: 14, lineHeight: 20 },
  stepAxis: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  answered: { backgroundColor: colors.orbitSoft, borderColor: colors.orbitSoft },
  current: { borderColor: colors.orbit },
  active: { color: colors.orbit, fontWeight: "700" },
  question: { fontSize: 16, lineHeight: 24, color: colors.ink, fontWeight: "600" },
  option: { flexDirection: "row", alignItems: "center", minHeight: 64, borderRadius: 12, borderWidth: 1,
    borderColor: colors.border, padding: 14, gap: 10, backgroundColor: colors.card },
  copy: { flex: 1, gap: 2 },
  label: { fontSize: 15, fontWeight: "600", lineHeight: 22, color: colors.ink },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
}))
