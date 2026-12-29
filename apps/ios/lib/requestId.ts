import { Platform } from "react-native"
import { uuid } from "expo-modules-core"

// Expo uses native UUIDs on iOS. A private LAN browser can expose
// getRandomValues without randomUUID. Keep one RFC 9562 v4 ID per draft
// there as well, so retrying a lost receipt cannot publish twice.
export function newRequestId() {
  if (Platform.OS !== "web" || typeof globalThis.crypto?.randomUUID === "function") return uuid.v4()
  if (!globalThis.crypto?.getRandomValues) throw new Error("当前浏览器无法安全提交，请使用 HTTPS 或在 App 中重试。")
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-")
}
