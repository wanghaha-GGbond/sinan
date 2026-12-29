import { Platform } from "react-native"
import centers from "./cityCenters.json"

// Approximate city centers (lat, lon rounded to 0.01°) for the company directory.
// Reference: https://github.com/qwd/LocationList, China City List 20250620.
// This is a nearby suggestion, never an administrative boundary or an address.
type Coordinates = { latitude: number; longitude: number; accuracy: number | null }
const points: Record<string, number[]> = centers

export function nearestCity({ latitude, longitude, accuracy }: Coordinates, choices: string[]) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
      accuracy == null || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 25_000) return
  const east = Math.cos(latitude * Math.PI / 180)
  let best = 45 // km. Outside the covered urban areas, offer manual selection.
  let candidate: string | undefined
  for (const label of choices) {
    const point = points[label] ?? points[label.replace(/市$/, "")]
    if (!Array.isArray(point)) continue
    const distance = 111 * Math.hypot(latitude - point[0], (longitude - point[1]) * east)
    if (distance < best) {
      candidate = label
      best = distance
    }
  }
  return candidate
}

export type Suggestion = { city: string } | { message: string }

const denied = { message: "未开启定位，你可以在下方手动选择地区。" }
const unavailable = { message: "暂时无法定位，请重试或手动选择地区。" }

async function lookup(choices: string[]): Promise<Suggestion> {
  let point: Coordinates
  if (Platform.OS === "web") {
    if (typeof navigator === "undefined" || !navigator.geolocation) return unavailable
    point = await new Promise<Coordinates>((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(result => resolve(result.coords), reject,
        { enableHighAccuracy: false, maximumAge: 120_000, timeout: 10_000 }))
  } else {
    const location = await import("expo-location")
    const permission = await location.requestForegroundPermissionsAsync()
    if (!permission.granted) return denied
    point = (await location.getCurrentPositionAsync({ accuracy: location.Accuracy.Lowest })).coords
  }
  const city = nearestCity(point, choices)
  return city ? { city } : { message: "附近没有匹配的城市，请手动选择地区。" }
}

export async function suggestCity(choices: string[]): Promise<Suggestion> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      lookup(choices),
      new Promise<Suggestion>(resolve => { timer = setTimeout(() => resolve(unavailable), 16_000) }),
    ])
  } catch (error) {
    return (error as { code?: number } | null)?.code === 1 ? denied : unavailable
  } finally {
    clearTimeout(timer)
  }
}
