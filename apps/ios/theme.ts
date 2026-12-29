// Colors describe their role in the interface. Keep foreground pairs together
// so that selected controls and their labels invert as a unit.
export const lightPalette = {
  orbit: "#1149CB", orbitSoft: "#E2EDFF",
  primary: "#161618", onPrimary: "#FFFFFF",
  primaryDark: "#202024", primarySoft: "#EDEDF1", primaryForeground: "#19191D",
  ink: "#111114", inkSoft: "#25252A", textSecondary: "#43434C",
  muted: "#60616B", mutedLight: "#6E707B",
  bg: "#F7F7F9", surface: "#FFFFFF", surfaceMuted: "#F4F4F6", surfaceHover: "#EBEBEF",
  border: "#DADAE0", borderSoft: "#E9E9ED",
  risk: "#975009", riskForeground: "#854200", riskSoft: "#FFF1D6",
  danger: "#B91C1C", dangerSoft: "#FFF1F2", gold: "#906014",
  dark: "#17171A", card: "#FFFFFF", darkSecondary: "#3E3E44", primaryLight: "#F0F0F4",
}

export type Palette = typeof lightPalette

export const darkPalette: Palette = {
  orbit: "#91C8FF", orbitSoft: "#162E51",
  primary: "#F6F6F6", onPrimary: "#0E0E0E",
  primaryDark: "#EEEDF1", primarySoft: "#29292F", primaryForeground: "#F7F7FA",
  ink: "#F4F6FA", inkSoft: "#EAEAF0", textSecondary: "#C4C5CE",
  muted: "#ADB4BF", mutedLight: "#9697A3",
  bg: "#0A0A0A", surface: "#11141B", surfaceMuted: "#191D24", surfaceHover: "#212731",
  border: "#303745", borderSoft: "#282E36",
  risk: "#FFCA79", riskForeground: "#FFDB97", riskSoft: "#362613",
  danger: "#FF9C9C", dangerSoft: "#39191D", gold: "#F2C376",
  dark: "#0A0A0C", card: "#141820", darkSecondary: "#C8C9CE", primaryLight: "#26262A",
}

export const RADIUS = {
  sm: 8, md: 12, lg: 16, xl: 18, "2xl": 20, "3xl": 22,
} as const

export const PRODUCT = {
  scoreName: "方向分",
  valueName: "方向值",
  streakName: "连续点灯",
  levelName: "指路等级",
  badgeName: "在场徽章",
  reviewerName: "过来人",
  newcomerName: "后来者",
} as const

export const SHADOWS = {
  card: { shadowColor: "#000000", shadowOpacity: 0.06, shadowOffset: { width: 0, height: 3 }, shadowRadius: 12, elevation: 1 },
  cardSubtle: { shadowColor: "#000000", shadowOpacity: 0.03, shadowOffset: { width: 0, height: 2 }, shadowRadius: 8, elevation: 1 },
} as const
