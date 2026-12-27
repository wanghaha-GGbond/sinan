// Offline validation is the default. Only --apply connects to PostgreSQL.
import { existsSync, readFileSync } from "node:fs"
import assert from "node:assert/strict"
import { directoryTerms, eligible, publicSize } from "../src/lib/server/directory/policy.mjs"

function load(file) {
  return JSON.parse(readFileSync(new URL("../src/lib/server/directory/" + file + ".json", import.meta.url), "utf8"))
}
const updates = load("existing")
const brands = load("brands").map(row => ({ ...row, ...updates[row.id], source: "platform_seed" }))
const entries = load("companies").map(row => ({
  ...row, source: "import", description: row.description ?? (row.district ? row.city + " · " + row.district : null),
}))
const all = [...brands, ...entries].map(row => {
  assert.ok(eligible(row), "Missing approved category or 100+ staff evidence: " + row.name)
  return { ...row, size: publicSize(row), aliases: directoryTerms(row) }
})
const logos = JSON.parse(readFileSync(new URL("../src/data/directory-logos.json", import.meta.url), "utf8"))
assert.deepEqual(logos, Object.fromEntries(entries.filter(row => row.logoUrl).map(row =>
  [row.id, { name: row.name, asset: row.logoUrl }]
)), "Check the bundled directory logo allowlist")
const key = s => s.normalize("NFKC").toLowerCase().replace(/[\s·•,.，。()_-]+/g, "")
const ids = new Set()
const names = new Set()
for (const row of all) {
  assert.match(row.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  assert.ok(row.name && row.city && row.industry && !ids.has(row.id), row.id)
  const identity = key(row.registeredName || row.name)
  assert.ok(identity && !names.has(identity), row.name)
  if (row.website) assert.ok(["http:", "https:"].includes(new URL(row.website).protocol))
  if (row.logoUrl) {
    assert.match(row.logoUrl, /^\/company-logos\/[a-z0-9-]+\.(png|ico|svg|jpg)$/)
    assert.ok(existsSync(new URL("../public" + row.logoUrl, import.meta.url)), row.logoUrl)
  }
  for (const value of [row.name, row.registeredName, row.englishName, row.description, ...(row.aliases ?? [])]) {
    if (value) assert.doesNotMatch(value, /[\p{Cc}\uFFFD]/u, row.name)
  }
  ids.add(row.id)
  names.add(identity)
}
console.log({ companies: all.length, imported: entries.length, brands: brands.length, regions: new Set(all.map(r => r.city)).size })

if (process.argv.includes("--apply")) {
  assert.ok(process.env.DATABASE_URL, "DATABASE_URL is required")
  const { Client } = await import("pg")
  const client = new Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query("BEGIN")
    await client.query("SET LOCAL lock_timeout = '5s'")
    await client.query("LOCK TABLE companies IN SHARE ROW EXCLUSIVE MODE")
    // Include rejected, pending and deleted identities when preventing duplicates.
    const saved = await client.query("SELECT id,name,registered_name,short_name,aliases,source,review_status,claimed_status,deleted_at FROM companies")
    // The two holding companies used to own their listed subsidiaries' short names.
    // Only release those particular aliases on a matching public, unclaimed import.
    const parents = new Map(entries.filter(r => ["中国铁路工程集团", "中国铁道建筑集团"].includes(r.name)).map(r => [r.id, r]))
    const reserved = new Set(saved.rows.flatMap(r => {
      const parent = parents.get(r.id)
      const released = parent && r.name === parent.name && r.registered_name === parent.registeredName &&
        r.source === "import" && r.review_status === "reviewable" && !r.deleted_at && r.claimed_status === "unclaimed"
        ? (r.name === "中国铁路工程集团" ? "中国中铁" : "中国铁建") : null
      return [r.name, r.registered_name, r.short_name, ...(r.aliases || []).filter(a => a !== released)]
    }).filter(Boolean).map(key))
    const occupied = new Set(saved.rows.map(row => row.id))
    const fresh = all.filter(row => !occupied.has(row.id) &&
      ![row.name, row.registeredName, ...(row.aliases ?? []).filter(a => /^\d{6}$/.test(a))]
        .some(s => s && reserved.has(key(s))))
    let added = 0
    for (let i = 0; i < fresh.length; i += 500) {
      const inserted = await client.query(`
        INSERT INTO companies (id,name,short_name,registered_name,english_name,aliases,city,industry,
          description,website,logo_url,size,source,review_status)
        SELECT id,name,name,"registeredName","englishName",aliases,city,industry,
          description,website,"logoUrl",size,source::company_source,'reviewable'
        FROM jsonb_to_recordset($1::jsonb) AS f(id uuid,name text,"registeredName" text,
          "englishName" text, aliases text[],city text,industry text,description text,website text,"logoUrl" text,size text,source text)
        ON CONFLICT DO NOTHING`, [JSON.stringify(fresh.slice(i,i+500))])
      added += inserted.rowCount
    }
    // Preserve manual fields, claimed accounts, moderation decisions and reviews.
    const savedAliases = new Map(saved.rows.map(r => [r.id, new Set(r.aliases ?? [])]))
    const changes = all.filter(r => occupied.has(r.id) && (r.size || r.description || r.website || r.logoUrl || r.englishName ||
      r.aliases?.some(term => !savedAliases.get(r.id)?.has(term))))
    let enriched = 0
    for (let i = 0; i < changes.length; i += 500) {
      const result = await client.query(`
        UPDATE companies AS c SET
          size = coalesce(c.size, f.size),
          english_name = coalesce(c.english_name, f."englishName"),
          description = coalesce(c.description, f.description),
          website = coalesce(c.website, f.website),
          logo_url = coalesce(c.logo_url, f."logoUrl"),
          aliases = coalesce(c.aliases, '{}'::text[]) ||
            ARRAY(SELECT a FROM unnest(f.aliases) AS a WHERE NOT (a = ANY(coalesce(c.aliases,'{}'::text[]))))
        FROM jsonb_to_recordset($1::jsonb) AS f(id uuid, name text, source text, aliases text[],
          "registeredName" text, "englishName" text, description text, website text, "logoUrl" text, size text)
        WHERE c.id = f.id AND c.name = f.name AND c.source::text = f.source
          AND (c.source = 'platform_seed' OR c.registered_name IS NOT DISTINCT FROM f."registeredName")
          AND c.review_status = 'reviewable' AND c.deleted_at IS NULL AND c.claimed_status = 'unclaimed'
          AND ((c.size IS NULL AND f.size IS NOT NULL)
            OR (c.english_name IS NULL AND f."englishName" IS NOT NULL)
            OR (c.description IS NULL AND f.description IS NOT NULL)
            OR (c.website IS NULL AND f.website IS NOT NULL)
            OR (c.logo_url IS NULL AND f."logoUrl" IS NOT NULL)
            OR NOT (coalesce(c.aliases,'{}'::text[]) @> coalesce(f.aliases,'{}'::text[])))`,
        [JSON.stringify(changes.slice(i, i+500))])
      enriched += result.rowCount
    }
    await client.query("COMMIT")
    console.log({ added, enriched, skipped: all.length - added - enriched })
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    await client.end()
  }
}
