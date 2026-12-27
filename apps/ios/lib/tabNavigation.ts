import { createContext, type RefObject } from "react"

// The custom tab bar navigates directly, without removing the previous screen.
// A focused editor may defer the requested navigation while it confirms exit.
export type TabGuard = (navigate: () => void) => void
export const TabNavigationGuard = createContext<RefObject<TabGuard | null> | null>(null)
