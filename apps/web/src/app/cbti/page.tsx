import type { Metadata } from "next"
import { Atlas } from "./atlas"
import "./atlas.css"

export const metadata: Metadata = { title: "16 种打工人 · CBTI", description: "12 道题，领一张你的工位人设卡，看看哪种工作方式适合你。" }

export default async function Page({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams
  return <Atlas company={typeof company === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(company) ? company : undefined} />
}
