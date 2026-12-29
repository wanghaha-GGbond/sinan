import { sql } from "drizzle-orm"
import { directoryPageSize, type DirectoryPage, type DirectorySort } from "@/lib/company-directory"
import { directoryMultiplier, featuredEmployers } from "@/lib/featured-employers"
import { publicStylesForCompanies } from "./company-statistics"
import { independentCompanyRatingCondition } from "./review-visibility"

/** Count readable reviews separately from independent rating samples. Paginate
 * after all matching, including brand aliases and stock codes outside page 1. */
export async function getDirectoryPage(page: number, q: string, city: string, sort: DirectorySort, rated: boolean): Promise<DirectoryPage> {
  const { db } = await import("@/db/client")
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`
  const featured = sort === "featured"
  const metric = featured ? null : {
    reviews: sql`"reviewCount"`, score: sql`"employeeStars"`,
    recommendation: sql`case when "ratingSampleCount" > 0 then "recommendationRate" end`, recent: sql`"createdAt"`,
  }[sort]
  // Rank before LIMIT. Keep the identical order inside json_agg so the next
  // page continues exactly where the previous page ended.
  const order = featured
    ? sql`match_priority, ("reviewCount" + "ratingCount" + boost) desc, ("reviewCount" + "ratingCount") desc, tie_break, id`
    : sql`match_priority, ${metric} desc nulls last, "ratingCount" desc, id`
  const offset = (page - 1) * directoryPageSize
  const result = await db.execute(sql`
    with public_companies as (
      select id, name, short_name as "shortName", registered_name as "registeredName",
        english_name as "englishName", aliases, industry, city, size, description, created_at as "createdAt"
      from companies where review_status = 'reviewable' and deleted_at is null
    ), history as (
      select company_id, count(*)::int as n from reviews
      where status in ('visible','limited_visible') and deleted_at is null group by company_id
    ), ratings as (
      select company_id, count(*)::int as n, round(avg(direction_score)::numeric,1) as score,
        round(100.0 * count(*) filter (where recommend_to_join) / count(*))::int as recommendation
      from reviews where ${independentCompanyRatingCondition()} group by company_id
    ), employee_scores as (
      select company_id, count(*)::int as votes, round(avg(score),1)::float as stars
      from company_rating_samples group by company_id
    ), matched as (
      select c.*,
        ${featured ? sql`coalesce(f.boost, 0) as boost,
          (((('x' || left(c.id::text, 8))::bit(32) # ('x' || right(c.id::text, 8))::bit(32))::bigint
             * ${directoryMultiplier}::bigint) & 4294967295) as tie_break,` : sql``}
        e.stars as "employeeStars", coalesce(e.votes,0) as "ratingCount", coalesce(h.n,0) as "reviewCount", coalesce(r.n,0) as "ratingSampleCount",
        coalesce(r.score,0) as "directionScore", coalesce(r.recommendation,0) as "recommendationRate",
        ${q ? sql`case when exists(select 1 from unnest(array[c.name,c."shortName",c."registeredName",c."englishName"] || coalesce(c.aliases,'{}')) s where lower(s)=lower(${q})) then 0 else 1 end` : sql`0`} as match_priority
      from public_companies c left join history h on h.company_id=c.id left join ratings r on r.company_id=c.id left join employee_scores e on e.company_id=c.id
      ${featured ? sql`left join jsonb_to_recordset(${JSON.stringify(featuredEmployers)}::jsonb)
        as f(id uuid, name text, boost int) on f.id = c.id and f.name = c.name` : sql``}
      where true ${city && city !== "全部" ? sql`and c.city = ${city}` : sql``}
        ${rated ? sql`and (h.n > 0 or e.votes > 0)` : sql``}
        ${q ? sql`and exists(select 1 from unnest(array[c.name,c."shortName",c."registeredName",c."englishName",c.city,c.industry] || coalesce(c.aliases,'{}')) s where s ilike ${pattern})` : sql``}
    ), page_rows as (
      select * from matched order by ${order} limit ${directoryPageSize} offset ${offset}
    )
    select (select count(*)::int from matched) as total,
      (select count(*)::int from matched where "reviewCount" > 0 or "ratingCount" > 0) as rated_count,
      coalesce((select json_agg(city order by city) from (select distinct city from public_companies where city <> '') cities),'[]') as cities,
      coalesce((select json_agg(to_jsonb(page_rows) - array['match_priority', 'boost', 'tie_break'] order by ${order}) from page_rows),'[]') as companies
  `)
  const row = result.rows[0] as { total: number; rated_count: number; cities: string[]; companies: DirectoryPage["companies"] }
  const styles = await publicStylesForCompanies(row.companies.map(company => company.id))
  const companies = row.companies.map(company => ({ ...company, ...styles.get(company.id) }))
  return { companies, total: row.total, ratedCount: row.rated_count, cities: row.cities, nextPage: offset + directoryPageSize < row.total ? page + 1 : null }
}
