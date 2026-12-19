import { getCompanyLeaderboard } from "@/lib/server/company-leaders"

export async function GET() {
  return Response.json(await getCompanyLeaderboard(), { headers: { "Cache-Control": "no-store" } })
}
