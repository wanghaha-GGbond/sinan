// Deterministic vector export, not a font-dependent text render.
import { brandMark } from "../packages/shared/src/brand-mark.ts"
import { copyFile, readFile, writeFile } from "node:fs/promises"
import sharp from "sharp"

const root = new URL("../", import.meta.url)
const glyph = color =>
  `<path fill="${color}" d="${brandMark.buildings}"/><path fill="${color}" d="${brandMark.person}"/>`
// Preserve the designer's outlined lettering. No system font substitutions.
for (const [source, file] of [
  ["Nav-Black", "brand-nav"], ["Nav-White", "brand-nav-white"],
  ["Mark-Black", "brand-orbit"], ["Mark-Black", "brand-z"], // legacy public URL
]) {
  await copyFile(new URL(`brand/logo/svg/${source}.svg`, root), new URL(`apps/web/public/${file}.svg`, root))
}
const webIcon = await readFile(new URL("brand/logo/svg/App-White.svg", root))
const nativeIcon = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 80 80">
  <defs>
    <radialGradient id="sky" cx="10%" cy="0%" r="100%">
      <stop stop-color="#24375D"/><stop offset=".67" stop-color="#0B121C"/><stop offset="1" stop-color="#080A0F"/>
    </radialGradient>
  </defs>
  <rect width="80" height="80" fill="url(#sky)"/>
  <g transform="translate(8 8)">${glyph("#F8FAFF")}</g>
</svg>`)
const outputs = [
  ["apps/web/src/app/icon.png", 512],
  ["apps/web/src/app/apple-icon.png", 180],
  ["apps/ios/assets/icon-v2.png", 1024],
  ["apps/ios/assets/icon.png", 1024],
]
for (const [file, size] of outputs) {
  const native = file.startsWith("apps/ios/")
  if (native && process.argv.includes("--web-only")) continue
  const png = await sharp(native ? nativeIcon : webIcon).resize(size, size).removeAlpha().png().toBuffer()
  await writeFile(new URL(file, root), png)
  const metadata = await sharp(png).metadata()
  if (metadata.width !== size || metadata.height !== size || metadata.hasAlpha) throw new Error(`Invalid icon: ${file}`)
}
// ICO's PNG payload must be RGBA even when every pixel is opaque.
const png = await sharp(webIcon).resize(32, 32).ensureAlpha().png().toBuffer()
const header = Buffer.alloc(22)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(1, 4)
header[6] = 32
header[7] = 32
header.writeUInt16LE(1, 10)
header.writeUInt16LE(32, 12)
header.writeUInt32LE(png.length, 14)
header.writeUInt32LE(22, 18)
await writeFile(new URL("apps/web/src/app/favicon.ico", root), Buffer.concat([header, png]))
console.log("Exported brand assets:", process.argv.includes("--web-only") ? "Web" : "Web + iOS")
