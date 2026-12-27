import { z } from "zod"

const cursorSchema = z.object({ at: z.iso.datetime(), id: z.uuid() }).strict()
export type TimelineCursor = z.infer<typeof cursorSchema>

export function parseTimelineCursor(value: string): TimelineCursor | undefined {
  if (value.length > 240 || !/^[A-Za-z0-9_-]+$/.test(value)) return undefined
  try {
    const parsed = cursorSchema.safeParse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

export function timelineCursor(at: string, id: string) {
  return Buffer.from(JSON.stringify({ at, id })).toString("base64url")
}
