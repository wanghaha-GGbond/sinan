import { ForumError } from "../forum"

// Never store the source image on targets without a trusted image decoder.
export async function cleanPhoto(): Promise<never> {
  throw new ForumError(503, "图片上传暂不可用")
}
