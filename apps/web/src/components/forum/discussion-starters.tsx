"use client"

import Link from "next/link"
import { useState } from "react"
import { ArrowUpRight, ChevronRight, MessagesSquare, RefreshCw, Star } from "lucide-react"
import { CompanyLogo } from "@/components/company/company-logo"
import { forumCategories, type ForumPost } from "@/lib/forum"
import type { ForumCompany } from "./use-forum-companies"
import type { DiscussionStarter } from "./post-composer"

type Category = ForumPost["category"]

// Editorial questions, not posts or claims about a particular employer.
const questions = {
  experience: [
    ["下班时间", "不赶项目的时候，大家几点走？"],
    ["休假", "想连休五天，年假好批吗？"],
    ["福利", "哪项福利是你每周都用得上的？"],
    ["工作节奏", "下班后，群里的消息要马上回吗？"],
    ["团队氛围", "跟主管意见不一样时，你会直说吗？"],
    ["入职", "刚入职的第一个月，有人带吗？"],
    ["调休", "周末加班后，调休好请吗？"],
    ["通勤", "早上能错开高峰再到公司吗？"],
  ],
  question: [
    ["薪酬", "谈薪时，有哪些细节值得问清楚？"],
    ["公积金", "公积金按什么基数缴？"],
    ["年终奖", "刚入职不满一年，年终奖怎么算？"],
    ["试用期", "转正前，哪些考核最重要？"],
    ["假期", "入职第一年有几天年假？"],
    ["出差", "出差路上占了周末，能补休吗？"],
  ],
  interview: [
    ["面试流程", "从第一轮到拿到结果，等了多久？"],
    ["面试准备", "哪道面试题让你印象最深？"],
    ["反问", "最后的反问环节，你问了什么？"],
    ["面试反馈", "面试结束后，多久会收到反馈？"],
    ["项目经历", "面试官对项目细节追问得深吗？"],
    ["团队匹配", "入职前能见到未来的直属主管吗？"],
  ],
  career: [
    ["晋升", "最近一次晋升，最看重什么？"],
    ["转岗", "内部转岗，第一步该找谁聊？"],
    ["成长", "在这里做了一年，最大的收获是什么？"],
    ["职业选择", "再选一次，你还会来这里吗？"],
    ["带团队", "从自己做事到带团队，最难的是什么？"],
    ["绩效", "平时能知道自己离下一级还差多远吗？"],
  ],
} as const satisfies Record<Category, readonly (readonly [string, string])[]>

const openers = new Map([
  ["字节跳动", "说真的，下班了群里还得回吗？"],
  ["腾讯", "连休五天，真能不看微信吗？"],
  ["阿里巴巴", "你们组开会，能当场拍板吗？"],
  ["美团", "新人头一个月，谁带你上手啊？"],
])

const mix: Category[] = ["experience", "question", "interview", "career"]

type Props = {
  companies: ForumCompany[]
  company?: ForumCompany
  category?: Category
  scoped: boolean
  busy: boolean
  onCompose: (starter?: DiscussionStarter) => void
}

function RatingLink({ company }: { company: ForumCompany }) {
  return <Link href={`/company/${encodeURIComponent(company.id)}/ratings`} prefetch={false}
    aria-label={`评价${company.shortName || company.name}`}
    className="starter-rating">
    <Star aria-hidden size={16} />评价
  </Link>
}

export function DiscussionStarters({ companies, company, category, scoped, busy, onCompose }: Props) {
  const [batch, setBatch] = useState(0)
  const name = company?.shortName || company?.name
  const count = company ? 4 : Math.min(4, companies.length)
  const cards = Array.from({ length: count }, (_, i) => {
    const target = company ?? companies[(batch * count + i) % companies.length]
    const kind = category ?? mix[i]
    const bank = questions[kind]
    const [label, title] = bank[(category ? batch * count + i : batch) % bank.length]
    const opener = batch === 0 && (!category || category === "experience") && (!company || i === 0)
      ? openers.get(target.shortName || target.name)
      : undefined
    return { target, label, title: opener ?? title, kind: opener ? "experience" as const : kind }
  })
  return <section className="starters" aria-label="话题灵感">
    <div className="starter-heading">
      <h2>{company && !scoped ? `聊聊${name}` : "在场发起"}</h2>
      <button type="button" className="starter-refresh" onClick={() => setBatch(n => n + 1)}>
        <RefreshCw aria-hidden size={15} />换一批
      </button>
    </div>
    {company && !scoped && <div className="starter-meta">
      <Link className="starter-company" prefetch={false} href={`/company/${company.id}/community`}>
        <CompanyLogo company={company} className="starter-logo" />
        <span>{name}论坛</span><ChevronRight aria-hidden size={15} />
      </Link>
      <RatingLink company={company} />
    </div>}
    <ul aria-live="polite">
      {cards.map(({ target, label, title, kind }) => {
        const shortName = target.shortName || target.name
        return <li key={target.id + title} className="starter-item">
          {company ? <span className="starter-label">{category ? label : forumCategories[kind]}</span> :
            <div className="starter-meta">
              <Link className="starter-company" prefetch={false} href={`/community?companyId=${encodeURIComponent(target.id)}`}>
                <CompanyLogo company={target} className="starter-logo" />
                <span>{shortName}</span><ChevronRight aria-hidden size={14} />
              </Link>
              {/* The App Router can resolve a hash against the loading shell before
                  the company panel streams in. Use native fragment navigation here. */}
              <a href={`/company/${encodeURIComponent(target.id)}#cbti`}
                aria-label={`${shortName}公司 MBTI`} className="starter-label inline-flex min-h-11 min-w-11 items-center justify-center rounded-full hover:underline">
                MBTI
              </a>
              <RatingLink company={target} />
            </div>}
          <button type="button" disabled={busy} className="starter-question" aria-controls="forum-composer"
            aria-label={`聊聊${shortName}：${title}`}
            onClick={() => onCompose({ companyId: target.id, category: kind, title })}>
            <span>{title}</span><span className="starter-chat" aria-hidden>聊聊<ArrowUpRight size={15} /></span>
          </button>
        </li>
      })}
    </ul>
    <button type="button" className="starter-write" disabled={busy} aria-controls="forum-composer"
      onClick={() => onCompose(company ? { companyId: company.id, category: category ?? "question", title: "" } : undefined)}>
      <MessagesSquare aria-hidden size={17} />发起讨论
    </button>
  </section>
}
