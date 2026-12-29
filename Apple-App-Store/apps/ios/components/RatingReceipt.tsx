import { useEffect } from "react"
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from "react-native"
import { CircleCheck } from "lucide-react-native"
import { ratingComparison, ratingDimensionKeys, type CompanyRatingResult } from "@sinan/shared"
import { themed, useColors } from "./Appearance"
import { MyWorkStyle } from "./CompanyCulture"
import { Action, useDirectoryStyles } from "./DirectoryUI"

const labels = {
  pay_worth: "薪酬值得", growth: "成长空间", leader: "直属领导",
  overtime_truth: "加班真实度", promise_delivery: "承诺兑现",
}
export const ratingMetrics = ratingDimensionKeys.map(key => [key, labels[key]] as const)
const confirmation = "你的打分已计入"

export function RatingReceipt({ name, data, community, edit }: {
  name: string; data: CompanyRatingResult; community: () => void; edit: () => void
}) {
  const S = useDirectoryStyles()
  const R = useStyles()
  const colors = useColors()
  const { mine, summary } = data
  useEffect(() => {
    if (mine && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(confirmation)
  }, [mine])

  // saveCompanyRating checks the star ratings and every submitted work-style response.
  if (!mine) return null
  const single = summary.count < 2
  const items = ratingComparison(data)
  const rows = [
    { key: "overall", label: "总体评分", mine: mine.stars, average: single ? null : summary.stars, count: summary.count },
    ...items.map(item => ({ ...item, label: labels[item.key] })),
  ]

  return <View style={{ gap: 10 }}>
    <View style={{ gap: 4 }}>
      <View style={[S.row, { justifyContent: "flex-start" }]}>
        <CircleCheck size={21} color={colors.ink} accessible={false} />
        <Text role="status" accessibilityLiveRegion="polite" style={[S.name, { fontSize: 19, flexShrink: 1 }]}>{confirmation}</Text>
      </View>
      <Text accessibilityRole="header" style={S.text}>{name}</Text>
    </View>
    <View style={[S.row, { flexWrap: "wrap" }]}>
      <Action label="去公司社区" active wide onPress={community} />
      <Action label="修改打分" wide onPress={edit} />
    </View>
    <View style={{ gap: 6 }}>
      <View style={[S.row, { flexWrap: "wrap", rowGap: 2 }]}>
        <Text style={S.meta}>{summary.count} 份评分，含本人{process.env.EXPO_PUBLIC_DEMO_RATINGS === "true" && "（含示例）"}</Text>
        <Text style={S.meta}>满分 5 分</Text>
      </View>
      {single && <Text style={S.text}>目前只有你的打分，暂不展示均分。</Text>}
      <View role="table" accessibilityLabel="打分对比，满分 5 分" style={R.table}>
        <View role="row" style={R.header}>
          <Text role="columnheader" style={[S.meta, R.dimension]}>维度</Text>
          <Text role="columnheader" style={[S.meta, R.mine]}>我的打分</Text>
          <Text role="columnheader" style={[S.meta, R.company, { textAlign: "center" }]}>公司均分</Text>
        </View>
        {rows.map(row => {
          const average = row.average == null ? "暂无" : row.average.toFixed(1)
          const count = row.count == null ? "" : row.count + "\u00a0份"
          const spoken = row.label + "，我的打分 " + row.mine + " 分，公司均分" +
            (row.average == null ? "暂无" : average + " 分") + (count ? "，" + count + "评分" : "")
          return <View key={row.key} role="row" accessible={Platform.OS !== "web"}
            accessibilityLabel={Platform.OS === "web" ? undefined : spoken}
            style={[R.line, row.key === "overall" && { backgroundColor: colors.primarySoft }]}>
            <Text role="rowheader" style={[R.dimension, R.label, row.key === "overall" && S.emphasis]}>{row.label}</Text>
            <Text role="cell" style={[R.mine, R.number, { fontWeight: "700" }]}>{row.mine}</Text>
            <View role="cell" style={[R.company, R.value]}>
              <Text style={[row.average == null ? S.meta : R.number, R.average]}>{average}</Text>
              {!!count && <Text style={[S.meta, R.count]}>{count}</Text>}
            </View>
          </View>
        })}
      </View>
      {!single && items.some(item => item.average == null) &&
        <Text style={S.meta}>不足 2 份或缺少数据的分项暂无均分。</Text>}
    </View>
    {mine.workStyle && <MyWorkStyle value={mine.workStyle} />}
    <Text style={S.meta}>只公开汇总结果。打分和任职身份不会带入公司社区。</Text>
  </View>
}

const row = { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, columnGap: 6, paddingVertical: 5 } as const
const useStyles = themed(colors => StyleSheet.create({
  table: { backgroundColor: colors.card, borderRadius: 14, overflow: "hidden", borderColor: colors.borderSoft, borderWidth: 1 },
  header: { ...row, minHeight: 32 },
  line: { ...row, minHeight: 34, borderTopColor: colors.borderSoft, borderTopWidth: 1 },
  dimension: { flex: 1.1 },
  mine: { flex: 0.9, textAlign: "center" },
  company: { flex: 1.35 },
  label: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  value: { flexDirection: "row", alignItems: "center", columnGap: 4 },
  average: { width: "36%", textAlign: "center" },
  number: { fontSize: 16, lineHeight: 21, fontVariant: ["tabular-nums"], color: colors.ink },
  count: { flex: 1, fontSize: 12, textAlign: "right", fontVariant: ["tabular-nums"] },
}))
