// These describe observed working practices. They are separate from personal
// preferences, star scores and verification status.
export type WorkStyle = {
  pace: "R" | "S"
  management: "P" | "F"
  growth: "G" | "B"
  collaboration: "C" | "I"
}

export type CBTIProgress = {
  minimum: number
  ready: Record<keyof WorkStyle, boolean>
  tied: boolean
}

export type CBTIProfile = {
  code: string
  title: string
  summary: string
  axes: WorkStyle
  confidence: number
  generatedBy: "mock" | "ai" | "derived"
  updatedAt: string
}

type StyleQuestion = {
  [K in keyof WorkStyle]: {
    key: K
    axis: string
    prompt: string
    choices: readonly { value: WorkStyle[K]; label: string; description: string }[]
  }
}[keyof WorkStyle]

export const workStyleQuestions = [
  {
    key: "pace", axis: "节奏", prompt: "周一刚排好计划，临时来了个新需求。大家通常会？",
    choices: [
      { value: "R", label: "马上调整", description: "当天就动手，边做边看反馈" },
      { value: "S", label: "先排优先级", description: "按约定的节奏安排下一轮" },
    ],
  },
  {
    key: "management", axis: "管理", prompt: "项目要换个做法，谁来拍板？",
    choices: [
      { value: "P", label: "按流程确认", description: "对齐标准，经过评审再行动" },
      { value: "F", label: "一线自己定", description: "目标明确，具体做法由负责人选" },
    ],
  },
  {
    key: "growth", axis: "成长", prompt: "回想过去半年，你的进步更多来自哪里？",
    choices: [
      { value: "G", label: "接手新挑战", description: "经常尝试没做过的工作" },
      { value: "B", label: "把专长做深", description: "反复打磨熟悉领域的技能" },
    ],
  },
  {
    key: "collaboration", axis: "协作", prompt: "遇到棘手的问题，同事们通常怎么解决？",
    choices: [
      { value: "C", label: "一起找办法", description: "拉上相关同事，当面或在线讨论" },
      { value: "I", label: "各自攻关", description: "独立研究方案，再集中交流结果" },
    ],
  },
] as const satisfies readonly StyleQuestion[]

export function isWorkStyle(value: unknown): value is WorkStyle {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 4) return false
  const answers = value as Record<string, unknown>
  return workStyleQuestions.every(({ key, choices }) =>
    Object.prototype.hasOwnProperty.call(answers, key) && choices.some(({ value }) => answers[key] === value))
}

export function describeWorkStyle({ pace, management, growth, collaboration }: WorkStyle) {
  const code = pace + management + growth + collaboration
  const title = (pace === "R" ? "快节奏" : "稳定节奏") + (management === "P" ? "流程型" : "弹性型")
  const summary = (growth === "G" ? "通过新任务拓宽能力" : "在熟悉领域深耕") +
    (collaboration === "C" ? "，遇到难题一起解决。" : "，习惯先独立探索再交流。")
  return { code, title, summary }
}

export function isCBTIProfile(value: unknown): value is CBTIProfile {
  if (!value || typeof value !== "object") return false
  const v = value as Partial<CBTIProfile>
  return isWorkStyle(v.axes) && v.code === describeWorkStyle(v.axes).code &&
    typeof v.title === "string" && typeof v.summary === "string" &&
    typeof v.confidence === "number" && v.confidence >= 0 && v.confidence <= 1 &&
    (v.generatedBy === "derived" || v.generatedBy === "mock" || v.generatedBy === "ai") && typeof v.updatedAt === "string"
}

export function isCBTIProgress(value: unknown): value is CBTIProgress {
  if (!value || typeof value !== "object") return false
  const v = value as Partial<CBTIProgress>
  return typeof v.minimum === "number" && Number.isSafeInteger(v.minimum) && v.minimum >= 5 && typeof v.tied === "boolean" &&
    workStyleQuestions.every(({ key }) => typeof v.ready?.[key] === "boolean")
}
