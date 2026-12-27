import { z } from "zod"

// Both registration and subsequent edits write these public fields.
const publicText = z.string().trim().max(40, "最多 40 个字符")
  .refine(value => !/[@＠]|(?:\d[ -]?){7}|[\p{Cc}\p{Cf}]/u.test(value), "公开资料请勿填写联系方式或隐形字符")

export const profileBasics = z.object({
  displayName: publicText.refine(value => Array.from(value).length >= 2, "昵称至少 2 个字符"),
  jobBand: publicText.nullable().transform(value => value || null),
  yearsOfExperience: z.number().int().min(0).max(60).nullable(),
})

export type ProfileInput = { displayName: string; jobBand: string; years: string }

export function parseProfileInput({ displayName, jobBand, years }: ProfileInput) {
  return profileBasics.safeParse({
    displayName, jobBand,
    yearsOfExperience: years === "" ? null : /^\d{1,2}$/.test(years) ? Number(years) : NaN,
  })
}
