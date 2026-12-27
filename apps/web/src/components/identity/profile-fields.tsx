"use client"

import { Shuffle, UserRound } from "lucide-react"
import type { ProfileInput } from "@/lib/profile-basics"

export function profileDescription(jobBand?: string, years?: string | number) {
  const experience = years == null || years === "" ? "" : Number(years) === 0 ? "职场新人" : years + " 年经验"
  return [jobBand?.trim(), experience].filter(Boolean).join(" · ")
}

function ProfileLine({ displayName, jobBand, years }: ProfileInput) {
  const name = displayName.trim()
  return <div className="flex min-w-0 items-center gap-3" data-testid="profile-summary">
    <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-foreground text-xl font-semibold text-background">
      {Array.from(name)[0] || <UserRound size={24}/>}
    </span>
    <div className="min-w-0">
      <p className="truncate text-xl font-semibold tracking-tight">{name || "你的昵称"}</p>
      <p className="mt-1 truncate text-sm text-muted-foreground">
        {profileDescription(jobBand, years) || "在场成员"}
      </p>
    </div>
  </div>
}

export function ProfileFields({ value, onChange, registration = false, invalid }: {
  value: ProfileInput; onChange: (value: ProfileInput) => void; registration?: boolean; invalid?: string
}) {
  const field = "mt-2 block min-h-12 w-full min-w-0 rounded-xl border border-input bg-card px-3 text-base font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
  function fieldProps(name: keyof ProfileInput) {
    if (!registration) return {}
    return {
      id: "registration-" + name,
      "aria-invalid": invalid === name || undefined,
      "aria-describedby": invalid === name ? "registration-error" : undefined,
    }
  }
  function shuffle() {
    const names = ["周五见", "半杯冰美式", "等风下班", "路过茶水间", "小熊不加班", "今天不早八"]
    const suffix = String(Math.floor(100 + Math.random() * 900))
    onChange({ ...value, displayName: names[Math.floor(Math.random() * names.length)] + suffix })
  }
  return <div className="grid min-w-0 gap-4 text-sm font-medium sm:col-span-2">
    {registration && <div className="min-w-0 rounded-2xl bg-muted p-4"><ProfileLine {...value}/></div>}
    <div className="min-w-0">
      <label className="block">昵称
        <input {...fieldProps("displayName")} autoComplete="nickname" required={!registration} value={value.displayName} minLength={2} maxLength={40}
          placeholder={registration ? "可自动生成" : "大家怎么称呼你？"} className={field + " pr-24"}
          onChange={e => onChange({ ...value, displayName: e.target.value })}/>
      </label>
      <div className="pointer-events-none -mt-12 flex h-12 justify-end pr-3">
        <button type="button" className="pointer-events-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={shuffle}>
          <Shuffle size={14} aria-hidden/>随机取名
        </button>
      </div>
    </div>
    <div className="grid min-w-0 grid-cols-2 gap-3">
      <label className="min-w-0">职级 <span className="text-xs text-muted-foreground">选填</span>
        <input {...fieldProps("jobBand")} aria-label="职级" value={value.jobBand} maxLength={40} className={field} placeholder="如 初级、P6"
          onChange={e => onChange({ ...value, jobBand: e.target.value })}/>
      </label>
      <label className="min-w-0">工作年限 <span className="text-xs text-muted-foreground">选填</span>
        <input {...fieldProps("years")} aria-label="工作年限" value={value.years} inputMode="numeric" maxLength={2} className={field} placeholder="0–60 年"
          onChange={e => onChange({ ...value, years: e.target.value })}/>
      </label>
    </div>
    <p className="text-xs font-normal leading-5 text-muted-foreground">以上资料会在个人主页公开。匿名发帖和评价不显示你的昵称。</p>
  </div>
}
