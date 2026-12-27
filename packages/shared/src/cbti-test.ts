import { axes, isCode, type Code } from "./cbti-atlas"
import { isCBTIProfile, isCBTIProgress, workStyleQuestions } from "./work-style"

// axis, first choice votes for the left pole, situation, choices
export const questions = [
  [0, true, "周一领了个新活儿，周五交。你会？", "周二先甩个草稿，看看路子对不对", "一天搞一点，周五交个完整的"],
  [1, false, "同事明天休假，交接时你最爱听哪句？", "就要这个效果，剩下的你随意", "操作步骤我都截图了，按顺序来"],
  [2, true, "两份 offer，钱一样，离家一样近。你选？", "有一半我都没干过，想试试", "都是我的拿手活，还能再练精点"],
  [3, false, "洗头洗到一半，突然想到个好点子。然后呢？", "擦干手记下来，自己先捣鼓一下", "给搭子发语音：「我跟你讲！」"],
  [0, false, "这周的活儿能自己排。你喜欢哪种节奏？", "每天差不多忙，到点收工", "几件事接着来，一天能搞定好几件"],
  [1, true, "客户突然说「我有个小小的想法」。你希望？", "按说好的规矩来，该谁批谁批", "我跟他聊明白，当场就能定"],
  [2, false, "组里下个月换分工，你想接哪块？", "手头这块，再给我点时间能做得更好", "隔壁那块，看他们搞好久了，想上手"],
  [3, true, "同一个坑卡了俩小时。现在的你：", "「在吗？借我个脑子。」", "戴上耳机，我还想再试两招"],
  [0, true, "大家提了一堆修改意见，怎么改最顺手？", "来一条改一条，改完马上看效果", "先攒着，固定找个时间一口气改完"],
  [1, false, "怎么才算「这活儿可以交了」？", "让用的人试试，好用就交", "开头说好的那几条，逐个打勾"],
  [2, true, "年底了，哪句夸奖最让你暗爽？", "「这你也会了？！」", "「这事儿还得是你。」"],
  [3, false, "明天能自己挑工位，你坐哪儿？", "角落靠窗，能安安静静干自己的活", "搭子旁边，一转椅子就能商量事"],
] as const

export function measure(answers: readonly number[]) {
  if (answers.length !== questions.length) throw Error("请完成所有题目")
  const votes = [0, 0, 0, 0]
  questions.forEach(([axis, left], i) => {
    if (answers[i] !== 0 && answers[i] !== 1) throw Error("选择无效")
    if ((answers[i] === 0) === left) votes[axis]++
  })
  const code = axes.map((axis, i) => axis[votes[i] >= 2 ? 1 : 2]).join("")
  if (!isCode(code)) throw Error("结果无效")
  return { code, votes }
}

export function compareTypes(personal: Code, company: Code) {
  const same = axes.map((_, i) => personal[i] === company[i])
  return { same, count: same.filter(Boolean).length, ask: axes.filter((_, i) => !same[i]).map(axis => axis[5]) }
}

// Compare only a consistent, derived company profile with four published axes.
// Employee answers and personal quiz answers never share a scoring path.
export function comparableCompanyCode(profile: unknown, progress: unknown): Code | undefined {
  if (!isCBTIProgress(progress) || progress.tied || !workStyleQuestions.every(({ key }) => progress.ready[key])) return
  if (isCBTIProfile(profile) && profile.generatedBy === "derived" && isCode(profile.code)) return profile.code
}
