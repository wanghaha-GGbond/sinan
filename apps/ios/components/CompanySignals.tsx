import { useEffect, useState, type ReactNode } from "react"
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native"
import { router } from "expo-router"
import { ChartNoAxesCombined, ChevronDown, UsersRound } from "lucide-react-native"
import { getCompanySignals } from "../lib/api"
import { metricKeys, metrics, type Department, type Signals } from "../lib/companySignals"
import { Action, useDirectoryStyles } from "./DirectoryUI"
import { themed, useColors } from "./Appearance"

function Load<K extends keyof Signals>({ id, kind, children }: {
  id: string; kind: K; children: (data: Signals[K]) => ReactNode
}) {
  const S = useDirectoryStyles()
  const [attempt, retry] = useState(0)
  const [result, setResult] = useState<Signals[K] | null>()
  useEffect(() => {
    let live = true
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15_000)
    getCompanySignals(id, kind, controller.signal).then(
      data => { if (live) setResult(data) },
      () => { if (live) setResult(null) },
    ).finally(() => clearTimeout(timeout))
    return () => { live = false; clearTimeout(timeout); controller.abort() }
  }, [id, kind, attempt])
  if (result === undefined) return <ActivityIndicator accessibilityLabel="加载中" />
  if (result === null) return <>
    <Text accessibilityRole="alert" style={S.meta}>暂时无法读取，请稍后重试。</Text>
    <Action label="重新加载" onPress={() => { setResult(undefined); retry(n => n + 1) }} />
  </>
  return <>{children(result)}</>
}

export function DepartmentPicker({ id, selected, onChange }: {
  id: string; selected?: Department; onChange: (value?: Department) => void
}) {
  const [open, setOpen] = useState(false)
  const S = useDirectoryStyles()
  return <View style={{ gap: 10 }}>
    <View style={[S.row, { flexWrap: "wrap" }]}>
      <Action label={selected ? "部门 · " + selected.name : "选择部门（选填）"} wide
        accessibilityState={{ expanded: open }} aria-expanded={open} onPress={() => setOpen(!open)} />
      {!!selected && <Action label="移除部门" onPress={() => { onChange(); setOpen(false) }} />}
    </View>
    {(open || !!selected) && <Text style={S.meta}>部门不会显示在单条评价里。选择后需评完五项，达到 5 位有效作者才展示部门均分。</Text>}
    {open && <Load id={id} kind="directory">{rows => rows.length ?
      <View style={[S.row, { justifyContent: "flex-start", flexWrap: "wrap" }]}>
        {rows.map(row => <Action key={row.id} label={row.name} active={row.id === selected?.id}
          accessibilityState={{ selected: row.id === selected?.id }}
          onPress={() => { onChange(row); setOpen(false) }} />)}
      </View> : <Text style={S.text}>这家公司还没有收录部门，可直接评价公司。</Text>}
    </Load>}
  </View>
}

function Bar({ label, value, max, note }: { label: string; value: number; max: number; note?: string }) {
  const s = styles()
  return <View style={s.barRow} accessible accessibilityLabel={[label, value + " 分，满分 " + max, note].filter(Boolean).join("，")}>
    <Text style={s.label}>{label}</Text>
    <View style={s.track}><View style={[s.fill, { width: `${value * 100 / max}%` }]} /></View>
    <Text style={s.value}>{value.toFixed(1)}</Text>
    {!!note && <Text style={s.note}>{note}</Text>}
  </View>
}

function DepartmentScores({ rows }: { rows: Signals["insights"] }) {
  const S = useDirectoryStyles()
  const [picked, setPicked] = useState(0)
  const row = rows[picked]
  return <>
    {row ? <>
      <View style={[S.row, { justifyContent: "flex-start", flexWrap: "wrap" }]}>
        {rows.map((item, index) => <Action key={item.id} label={item.name} active={index === picked}
          accessibilityState={{ selected: index === picked }} onPress={() => setPicked(index)} />)}
      </View>
      <Text style={S.meta} accessibilityLiveRegion="polite">{row.name} · {row.authors} 位有效作者 · 满分 5 分</Text>
      {metricKeys.map(key => <Bar key={key} label={metrics[key]} value={row.ratings[key]} max={5} />)}
    </> : <Text style={S.name}>还在收集部门评价</Text>}
    <Text style={S.meta}>同一部门满 5 位符合条件的作者才公开均分。每人只取最近一次审核通过的完整评分，单条评价不展示部门。</Text>
  </>
}

function Trend({ weeks, events }: Signals["sentiment"]) {
  const S = useDirectoryStyles()
  const [all, setAll] = useState(false)
  return <>
    {weeks.length > 0 ? <>
      <Text style={S.name}>每周情绪指数</Text>
      <Text style={S.meta}>近 90 天 · 周一起算 · 满分 100 分</Text>
      {weeks.slice(0, all ? undefined : 5).map(week => <Bar key={week.start} label={week.start.slice(5).replace("-", "/") + " 起"}
        max={100} value={week.score} note={week.sampleCount + " 条"} />)}
      <Text style={S.meta}>由完整评价的五项评分、评价量和「有用」数计算，按每日样本量加权。没有数据的周不展示。</Text>
    </> : <Text style={S.text}>近 90 天还没有可展示的情绪数据。</Text>}
    {events.length > 0 && <Text style={S.name}>同期公司动态</Text>}
    {events.slice(0, all ? undefined : 3).map((event, i) =>
      <Text key={i} style={S.text}><Text style={S.meta}>{event.date}　</Text>{event.title}</Text>)}
    {(weeks.length > 5 || events.length > 3) && <Action label={all ? "收起记录" : "查看全部记录"} onPress={() => setAll(!all)} />}
  </>
}

export function CompanySignals({ id }: { id: string }) {
  const [open, setOpen] = useState<"insights" | "sentiment">()
  const S = useDirectoryStyles()
  const s = styles()
  const colors = useColors()
  return <View style={s.panel}>
    <View style={S.row}>
      {(["insights", "sentiment"] as const).map(kind => {
        const selected = open === kind
        const Icon = kind === "insights" ? UsersRound : ChartNoAxesCombined
        const label = kind === "insights" ? "部门评价" : "情绪趋势"
        return <Pressable key={kind} accessibilityRole="button" accessibilityLabel={label}
          aria-expanded={selected} accessibilityState={{ expanded: selected }} onPress={() => setOpen(selected ? undefined : kind)}
          style={({ pressed }) => [s.toggle, (selected || pressed) && s.selected]}>
          <Icon size={17} color={colors.orbit} accessible={false} />
          <Text style={s.caption}>{label}</Text>
          <ChevronDown color={colors.muted} size={14} style={{ transform: [{ rotate: selected ? "180deg" : "0deg" }] }} />
        </Pressable>
      })}
    </View>
    {open && <View style={s.content}>
      {open === "insights" ? <Load key="insights" id={id} kind="insights">{rows => <>
        <DepartmentScores rows={rows} />
        <Action label="写匿名长评价" onPress={() => router.push({ pathname: "/submit", params: { companyId: id } })} />
      </>}</Load> : <Load key="sentiment" id={id} kind="sentiment">{data => <Trend {...data} />}</Load>}
    </View>}
  </View>
}

const styles = themed(c => StyleSheet.create({
  panel: { padding: 5, backgroundColor: c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.borderSoft, borderRadius: 18 },
  toggle: { minHeight: 46, flex: 1, flexDirection: "row", gap: 7, alignItems: "center", justifyContent: "center", borderRadius: 14, padding: 5 },
  caption: { color: c.ink, fontSize: 14, fontWeight: "600", flexShrink: 1 },
  selected: { backgroundColor: c.orbitSoft },
  content: { padding: 11, gap: 11 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { color: c.textSecondary, fontSize: 13, width: 80 },
  track: { height: 6, backgroundColor: c.surfaceMuted, flex: 1, borderRadius: 4 },
  fill: { height: 6, backgroundColor: c.orbit, borderRadius: 4 },
  value: { color: c.ink, fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  note: { color: c.muted, fontSize: 12, minWidth: 40, textAlign: "right" },
}))
