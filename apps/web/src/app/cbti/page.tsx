import { Suspense } from "react"
import type { Metadata } from "next"
import { Atlas } from "./atlas"
import { CompanyAtlas } from "./company-atlas"
import "./atlas.css"

export const metadata: Metadata = { title: "16 种打工人 · CBTI", description: "12 道题，领一张你的工位人设卡，看看哪种工作方式适合你。" }

export default function Page() {
  // The questionnaire is public. Resolve only the company selection on the
  // client so every visitor can share the same pre-rendered HTML.
  return <Suspense fallback={<Atlas />}><CompanyAtlas /></Suspense>
}
