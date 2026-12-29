// Only public prompts cross the forum boundary. Never pass a result, friend or answers.
export const topics = [
  { id: "pace", label: "节奏", query: "下班", title: "下班前十分钟来了个新活，你会现在做还是明早做？" },
  { id: "management", label: "管理", query: "需求", title: "一句「你自己看着办」，到底是信任还是没想好需求？" },
  { id: "growth", label: "成长", query: "转岗", title: "同样的工资，你会转岗学新东西，还是留在熟悉的组？" },
  { id: "collaboration", label: "协作", query: "开会", title: "一句话能讲清楚的事，为什么还要开会？" },
] as const

export function topicTitle(params: URLSearchParams) {
  const ids = params.getAll("cbtiTopic")
  if (params.getAll("compose").length !== 1 || params.get("compose") !== "1" || ids.length !== 1 || params.has("ask")) return ""
  return topics.find(t => t.id === ids[0])?.title ?? ""
}
