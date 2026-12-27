import sharp from "sharp"
import { maxPhotoBytes } from "@sinan/shared"
import { ForumError } from "@/lib/forum"

// Never store the source file, filename, GPS location, EXIF or animated frames.
// The decoder detects the format independently of the supplied media type.
export async function cleanPhoto(input: string) {
  const bad = () => new ForumError(400, "图片无法读取，请使用 4 MB 以内的 JPG、PNG 或 WebP 静态图片")
  const match = /^data:image\/(jpeg|png|webp);base64,/.exec(input)
  if (!match) throw bad()
  const encoded = input.slice(match[0].length)
  const bytes = Buffer.from(encoded, "base64")
  if (!bytes.length || bytes.length > maxPhotoBytes || bytes.toString("base64") !== encoded) throw bad()
  try {
    const source = sharp(bytes, { failOn: "warning", limitInputPixels: 24_000_000 })
    const meta = await source.metadata()
    if (meta.format !== match[1] || (meta.pages ?? 1) > 1) throw bad()
    const image = await source.rotate().resize(1440, 1440, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "white" }).jpeg({ quality: 82 }).toBuffer()
    if (image.length > 1_500_000) throw bad()
    return "data:image/jpeg;base64," + image.toString("base64")
  } catch { throw bad() }
}
