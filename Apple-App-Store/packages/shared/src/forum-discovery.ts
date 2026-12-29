// Editorial prompts are kept separate from member posts. Deep links carry
// only an index into this list and never carry user draft text.
export const conversationTopics = [
  ["experience", "入职第一周，最希望有人提前告诉你什么？", "从报到第一天的小事聊起。"],
  ["career", "如果重选一次，你会选好导师还是大项目？", "聊聊改变你职业方向的一次选择。"],
  ["interview", "面试最后五分钟，你会反问什么？", "哪一个问题帮你看清了团队的真实节奏？"],
  ["question", "一天里最不想被开会打断的是几点？", "你是怎么给自己留出专注时间的？"],
  ["experience", "第一次独立负责项目，是怎么开始的？", "想听听有人放手让你尝试的那一刻。"],
  ["career", "加薪和多五天年假，你更看重哪个？", "工作几年后，你对这个问题的答案变了吗？"],
  ["question", "跨部门合作，先约十分钟还是先写一页纸？", "说说你最常用的一招。"],
  ["interview", "作品集只留一个项目，你会怎么选？", "最能体现能力的细节可能藏在过程里。"],
  ["experience", "有哪条团队约定，让你下班更安心？", "可以从消息回复、交接或轮值聊起。"],
  ["career", "第一次带新人，才发现什么最难教？", "分享一个让新人快速上手的方法。"],
  ["question", "如果能删掉一项工作流程，你想删哪项？", "删掉之后，怎么让同事依然知道进度？"],
  ["interview", "遇到没做过的面试题，怎么说出思路？", "分享一个拆解陌生问题的方法。"],
  ["experience", "午休一小时，你会走出去还是安静待着？", "聊聊工作日给自己充电的习惯。"],
  ["career", "什么时候你第一次有了转岗的念头？", "一次新任务、一次谈话，还是别的契机？"],
  ["question", "每周只能开一次会，你会把它留给什么？", "做决定、同步信息，还是给彼此反馈？"],
  ["interview", "如何在面试里了解岗位的实际工作量？", "哪个追问让你得到了更具体的回答？"],
  ["experience", "做过最有效的一次复盘，后来改变了什么？", "聊聊第二天就开始执行的小改动。"],
  ["career", "技术深度和带团队，你想先练哪一项？", "从你喜欢的工作日常聊起。"],
  ["question", "临下班接到新任务，你会先确认什么？", "时间、优先级和范围，哪件事要先谈？"],
  ["interview", "面试前一晚，你最后会准备什么？", "有什么花时间却不太值得的准备？"],
  ["experience", "哪一个小工具，真的帮你省下了时间？", "聊具体用法，记得隐去内部信息。"],
  ["career", "换一座城市工作，你最先算哪笔账？", "通勤、生活成本和成长空间，你如何权衡？"],
  ["question", "远程办公时，怎样才算一次好的交接？", "分享你会放进交接清单的三件事。"],
  ["interview", "怎样向面试官讲好一次失败的经历？", "除了结果，还有哪些细节值得说？"],
  ["experience", "有哪句工作反馈，你到现在还记得？", "不提人名，只聊它给你的影响。"],
  ["career", "准备第一次谈晋升，哪些材料最有用？", "从别人能看懂的成果说起。"],
  ["question", "你会怎样告诉同事，这件事可能来不及？", "分享一个让彼此都能继续推进的说法。"],
  ["interview", "拿到两份相似的录用通知，怎么选？", "最后让你做决定的那个小细节是什么？"],
  ["experience", "如果可以重新设计工位，你会先改什么？", "灯光、噪声、座椅，还是合作方式？"],
  ["career", "你靠什么判断自己这一年有没有成长？", "除了职级，有没有一个更私人的标准？"],
  ["question", "碰到意见不一致，什么办法最能推进决定？", "先做小实验，还是约一次当面讨论？"],
  ["interview", "怎样在入职前了解未来的直属主管？", "你希望聊到哪些具体的工作场景？"],
] as const

export function conversationTopic(index: number) {
  const [category, title, cue] = conversationTopics[index % conversationTopics.length]
  return { category, title, cue }
}
export type DiscoveryCompany = { id: string; name: string; city: string; industry: string }
export type DiscoveryPage = { companies: DiscoveryCompany[]; nextCursor: string | null }
export function isDiscoveryPage(value: unknown): value is DiscoveryPage {
  const page = value as DiscoveryPage | null
  if (!page || !Array.isArray(page.companies)) return false
  return page.companies.every(c => c && typeof c.id === "string" && /^[\da-f-]{36}$/i.test(c.id)
    && typeof c.name === "string" && typeof c.city === "string" && typeof c.industry === "string")
    && (page.nextCursor === null || (!!page.companies.length && page.companies.at(-1)?.id === page.nextCursor))
}
