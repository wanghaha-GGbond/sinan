"use client"

import Link from "next/link"
import { useState } from "react"
import { CompanyLogo } from "@/components/company/company-logo"
import { forumCategories, type ForumPost } from "@/lib/forum"
import "./forum-post.css"

const zone = { timeZone: "Asia/Shanghai" }
export function ForumTime({ value }: { value: string }) {
  // Forum rows are client-fetched. Keep the displayed age stable while editing.
  const [now] = useState(Date.now)
  const date = new Date(value)
  const minutes = Math.floor((now - date.getTime()) / 60_000)
  const label = minutes >= 0 && minutes < 14 * 1440
    ? minutes < 1 ? "刚刚" : minutes < 60 ? minutes + " 分钟前"
      : minutes < 1440 ? Math.floor(minutes / 60) + " 小时前" : Math.floor(minutes / 1440) + " 天前"
    : date.toLocaleDateString("zh-CN", zone)
  return <time dateTime={value} title={date.toLocaleString("zh-CN", zone)}>{label}</time>
}

export function ForumByline({ post, topicHref, embedded }: { post: ForumPost; topicHref: string; embedded?: boolean }) {
  const topic = forumCategories[post.category]
  const author = <span className="forum-author-meta">{post.isMine ? "我" : post.authorLabel} · <ForumTime value={post.createdAt} /></span>
  return <div className="forum-byline">
    {embedded ? author : <Link className="forum-author" prefetch={false} href={`/company/${post.companyId}/community`}
      title={`进入${post.companyName}论坛`}>
      <CompanyLogo decorative company={{ id: post.companyId, name: post.companyName }} className="forum-avatar" />
      <span className="min-w-0">
        <b className="block truncate">{post.companyName}<span className="sr-only">论坛</span></b>
        {author}
      </span>
    </Link>}
    <Link className="forum-category" href={topicHref} prefetch={false} aria-label={`浏览${topic}话题`}>
      <span aria-hidden>#</span>{topic}
    </Link>
  </div>
}

export function ForumTitle({ title }: { title: string }) {
  const prefix = "【示例】"
  return title.startsWith(prefix)
    ? <><span className="forum-sample">{prefix}</span>{title.slice(prefix.length)}</>
    : title
}
